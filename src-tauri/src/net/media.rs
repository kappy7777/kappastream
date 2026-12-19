//! Video for the page, served under the `ksvod` scheme.
//!
//! hls.js and `<video>` ask this program for playlists, segments and clips:
//!
//!   ksvod://localhost/<host>/<path>        for hls.js
//!   ksvod://localhost/clip/<host>/<path>   for a `<video>`, in pieces
//!
//! Relative addresses in a playlist resolve against the scheme and come here on
//! their own; the page rewrites absolute ones. Besides checking the host this
//! is what makes playback possible at all: the CDNs allow no other website to
//! read past broadcasts, and WebView2 would not let the app read live ones.

use std::borrow::Cow;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use tauri::http::header::{self, HeaderMap};
use tauri::http::response::Builder;
use tauri::http::{Response, StatusCode};
use url::Url;

use super::{client, hosts};

/// For headers and body; a segment is small enough for any line that can play
/// the video.
const TIMEOUT: Duration = Duration::from_secs(30);

/// A multi-hour playlist runs to a few megabytes, the file behind byte-range
/// segments to tens.
pub(super) const MAX_BODY_BYTES: usize = 64 * 1024 * 1024;

/// What a `<video>` gets per request. It asks for "the rest of the file" and
/// would wait for all of it, as a scheme answers in one go.
const CLIP_PIECE_BYTES: u64 = 4 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Abandoned downloads
// ---------------------------------------------------------------------------

// The webview cancels nothing on its side: a timed-out retry or a seek issues
// new requests while the abandoned download keeps competing with them for
// bandwidth. So a repeated request replaces its predecessor, and beyond a
// number no set of players needs at once the oldest is given up.

/// A playlist and a segment or two for each of four tiles, the main window and
/// the picture-in-picture.
const MAX_INFLIGHT: usize = 16;

struct Inflight {
    id: u64,
    /// Window, address and range.
    key: String,
    handle: tauri::async_runtime::JoinHandle<()>,
}

fn inflight() -> MutexGuard<'static, Vec<Inflight>> {
    static INFLIGHT: Mutex<Vec<Inflight>> = Mutex::new(Vec::new());
    INFLIGHT.lock().unwrap_or_else(PoisonError::into_inner)
}

fn note_inflight(new: Inflight) {
    let mut inflight = inflight();
    inflight.retain(|old| {
        if old.key == new.key {
            old.handle.abort();
        }
        old.key != new.key
    });
    while inflight.len() >= MAX_INFLIGHT {
        inflight.remove(0).handle.abort();
    }
    inflight.push(new);
}

/// Removes a download from the list when it finishes or is aborted.
struct Finished(u64);

impl Drop for Finished {
    fn drop(&mut self) {
        inflight().retain(|entry| entry.id != self.0);
    }
}

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

/// With these two headers the bytes of a foreign server can be read as data,
/// but never run or be opened as a page.
pub(super) fn inert(builder: Builder) -> Builder {
    builder
        .header(
            header::CONTENT_SECURITY_POLICY,
            "sandbox; default-src 'none'",
        )
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
}

/// The server's content type, unless it names a document (HTML, XML, SVG).
pub(super) fn safe_content_type(headers: &HeaderMap) -> String {
    const UNKNOWN: &str = "application/octet-stream";
    let given = headers
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or(UNKNOWN);
    let base = given.split(';').next().unwrap_or("").trim();
    let base = base.to_ascii_lowercase();
    if base.contains("html") || base.contains("xml") {
        UNKNOWN.to_string()
    } else {
        given.to_string()
    }
}

/// WebKit never asks twice for an address of a scheme like ours: without
/// `no-store` it answers from memory, and a live playlist stays as it was the
/// first time.
fn answer(status: StatusCode) -> Builder {
    inert(Response::builder().status(status))
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, "no-store")
}

/// An address without its `https://`, checked.
pub(super) fn target(rest: &str) -> Option<Url> {
    hosts::checked_url(&format!("https://{rest}"), hosts::is_media)
}

#[derive(Debug, PartialEq, Eq)]
struct Wanted {
    target: Url,
    in_pieces: bool,
}

/// Read a request. Windows (WebView2) sends `http://ksvod.localhost/…`.
fn wanted(uri: &str) -> Option<Wanted> {
    let path = uri
        .strip_prefix("ksvod://localhost/")
        .or_else(|| uri.strip_prefix("http://ksvod.localhost/"))?;
    let clip = path.strip_prefix("clip/");
    Some(Wanted {
        target: target(clip.unwrap_or(path))?,
        in_pieces: clip.is_some(),
    })
}

/// Shorten a range to one piece. The answer names the full size, so the player
/// comes back for the rest.
fn piece(range: &str) -> Option<String> {
    let (start, end) = range.strip_prefix("bytes=")?.split_once('-')?;
    let start: u64 = start.parse().ok()?;
    let last = start.checked_add(CLIP_PIECE_BYTES - 1)?;
    let end = end.parse().map_or(last, |end: u64| end.min(last));
    Some(format!("bytes={start}-{end}"))
}

async fn fetch(target: &Url, range: Option<&str>) -> Response<Cow<'static, [u8]>> {
    let mut request = client::media().get(target.clone()).timeout(TIMEOUT);
    if let Some(range) = range {
        request = request.header(header::RANGE, range);
    }
    let failed = || {
        answer(StatusCode::BAD_GATEWAY)
            .body(Cow::from(&b"not available"[..]))
            .expect("static headers")
    };
    let Ok(response) = request.send().await else {
        return failed();
    };
    let mut builder = answer(response.status())
        .header(header::CONTENT_TYPE, safe_content_type(response.headers()));
    for name in [header::CONTENT_RANGE, header::ACCEPT_RANGES] {
        if let Some(value) = response.headers().get(&name) {
            builder = builder.header(name, value);
        }
    }
    // A body cut short must not pass for a complete one.
    match client::read_capped(response, MAX_BODY_BYTES).await {
        Ok(body) => builder.body(Cow::from(body)).unwrap_or_else(|_| failed()),
        Err(_) => failed(),
    }
}

pub(super) fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.register_asynchronous_uri_scheme_protocol("ksvod", |ctx, request, responder| {
        let Some(Wanted { target, in_pieces }) = wanted(&request.uri().to_string()) else {
            let refused = answer(StatusCode::FORBIDDEN).body(Cow::from(&b"not allowed"[..]));
            responder.respond(refused.expect("static headers"));
            return;
        };
        let range = request
            .headers()
            .get(header::RANGE)
            .and_then(|value| value.to_str().ok())
            .map(|range| {
                in_pieces
                    .then(|| piece(range))
                    .flatten()
                    .unwrap_or_else(|| range.to_string())
            });
        let key = format!("{}\n{target}\n{range:?}", ctx.webview_label());
        static NEXT_ID: AtomicU64 = AtomicU64::new(0);
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let handle = tauri::async_runtime::spawn(async move {
            let _finished = Finished(id);
            responder.respond(fetch(&target, range.as_deref()).await);
        });
        note_inflight(Inflight { id, key, handle });
    })
}

/// Where a `<video>` on the page finds a clip. WebKitGTK plays nothing from a
/// scheme of our own, so there it comes from the gateway.
#[tauri::command]
pub fn video_source(url: String) -> Result<String, String> {
    let url = hosts::checked_url(&url, hosts::is_media).ok_or("invalid media url")?;
    #[cfg(target_os = "linux")]
    return Ok(super::gateway::video_url(&url));
    #[cfg(not(target_os = "linux"))]
    {
        let base = if cfg!(target_os = "windows") {
            "http://ksvod.localhost"
        } else {
            "ksvod://localhost"
        };
        Ok(format!("{base}/clip/{}", &url[url::Position::BeforeHost..]))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn typed(content_type: &str) -> String {
        let mut headers = HeaderMap::new();
        headers.insert(header::CONTENT_TYPE, content_type.parse().unwrap());
        safe_content_type(&headers)
    }

    #[test]
    fn a_document_is_served_as_plain_bytes() {
        for keep in [
            "application/vnd.apple.mpegurl",
            "video/mp2t",
            "video/mp4",
            "binary/octet-stream",
            "APPLICATION/JSON; charset=utf-8",
        ] {
            assert_eq!(typed(keep), keep);
        }
        for document in [
            "text/html",
            "Text/HTML; charset=utf-8",
            "application/xhtml+xml",
            "image/svg+xml",
            "text/xml",
            "application/xml; charset=utf-8",
            "application/atom+xml",
        ] {
            assert_eq!(typed(document), "application/octet-stream", "{document}");
        }
        assert_eq!(
            safe_content_type(&HeaderMap::new()),
            "application/octet-stream"
        );
    }

    #[test]
    fn every_answer_is_inert_and_read_afresh_by_the_page() {
        for status in [
            StatusCode::OK,
            StatusCode::FORBIDDEN,
            StatusCode::BAD_GATEWAY,
        ] {
            let response = answer(status).body(()).unwrap();
            let header = |name: &str| response.headers()[name].to_str().unwrap().to_string();
            assert_eq!(header("access-control-allow-origin"), "*");
            assert_eq!(header("cache-control"), "no-store");
            assert_eq!(
                header("content-security-policy"),
                "sandbox; default-src 'none'"
            );
            assert_eq!(header("x-content-type-options"), "nosniff");
        }
    }

    const FILE: &str = "d2nvs31859zcd8.cloudfront.net/abc/index-dvr.m3u8?token=abc&sig=def";

    #[test]
    fn both_scheme_forms_name_the_same_file() {
        for base in ["ksvod://localhost/", "http://ksvod.localhost/"] {
            let file = wanted(&format!("{base}{FILE}")).unwrap();
            assert_eq!(file.target.as_str(), format!("https://{FILE}"));
            assert!(!file.in_pieces);
            let clip = wanted(&format!("{base}clip/{FILE}")).unwrap();
            assert!(clip.target == file.target && clip.in_pieces);
        }
    }

    #[test]
    fn nothing_else_is_fetched() {
        for path in [
            "",
            "/double",
            "clip/",
            "evil.example.net/steal",
            "clip/evil.example.net/steal",
            "notcloudfront.net/x",
            "cloudfront.net/x",
            "a.b.cloudfront.net/x",
            "evil.cloudfront.net/x",
            "user:pw@d2nvs31859zcd8.cloudfront.net/x",
            "d2nvs31859zcd8.cloudfront.net:8443/x",
        ] {
            for base in ["ksvod://localhost/", "http://ksvod.localhost/"] {
                assert_eq!(wanted(&format!("{base}{path}")), None, "{base}{path}");
            }
        }
        assert_eq!(wanted(&format!("ksvod://{FILE}")), None);
        assert_eq!(wanted("not-even-ksvod"), None);
    }

    #[test]
    fn a_clip_comes_in_pieces() {
        assert_eq!(piece("bytes=0-").as_deref(), Some("bytes=0-4194303"));
        assert_eq!(piece("bytes=0-1").as_deref(), Some("bytes=0-1"));
        assert_eq!(
            piece("bytes=100-99999999").as_deref(),
            Some("bytes=100-4194403")
        );
        for odd in ["bytes=-500", "items=0-1", "bytes=a-b", ""] {
            assert_eq!(piece(odd), None, "{odd}");
        }
    }
}
