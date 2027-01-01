//! Every picture from outside: profile pictures, emotes, badges, previews.
//!
//! The page asks this program for them, so the servers behind them see one
//! client without cookies, never the page. Served under the `ksimg` scheme:
//!
//!   ksimg://localhost/<host>/<path>           plain file hosts, see hosts.rs
//!   ksimg://localhost/kick/thumbnail/<channel id>
//!   ksimg://localhost/kick/video/<uuid>/<frame ms>/<access token>
//!   ksimg://localhost/kick/badge/<file name>
//!   ksimg://localhost/kick/public-badge/<file name>

use std::borrow::Cow;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use tauri::http::{Response, StatusCode};
use tokio::sync::Semaphore;
use url::Url;

use super::{client, hosts, media};

const TIMEOUT: Duration = Duration::from_secs(15);
/// Animated emotes reach a few megabytes.
const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;
/// A browse page asks for up to a hundred pictures at once. Kick counts its
/// previews as requests to its site, the others are file servers.
static KICK_SLOTS: Semaphore = Semaphore::const_new(8);
static FILE_SLOTS: Semaphore = Semaphore::const_new(24);

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

#[derive(Debug, PartialEq, Eq)]
enum Picture {
    File(Url),
    Thumbnail(u64),
    /// A past broadcast's preview; the token is part of its address.
    Video {
        id: String,
        frame: u64,
        token: String,
    },
    Badge(String),
    PublicBadge(String),
}

impl Picture {
    /// Read the request. Windows (WebView2) sends `http://ksimg.localhost/…`.
    fn parse(uri: &str) -> Option<Self> {
        let path = uri
            .strip_prefix("ksimg://localhost/")
            .or_else(|| uri.strip_prefix("http://ksimg.localhost/"))?;
        match path.strip_prefix("kick/") {
            Some(route) => Self::parse_kick(route),
            None => {
                hosts::checked_url(&format!("https://{path}"), hosts::is_picture).map(Self::File)
            }
        }
    }

    /// A query string only serves to get past the page's image cache.
    fn parse_kick(route: &str) -> Option<Self> {
        let (kind, name) = route.split('?').next()?.split_once('/')?;
        match kind {
            "thumbnail" if name.bytes().all(|b| b.is_ascii_digit()) => {
                name.parse().ok().map(Self::Thumbnail)
            }
            "video" => {
                let mut parts = name.split('/');
                let (id, frame, token) = (parts.next()?, parts.next()?, parts.next()?);
                let valid = parts.next().is_none()
                    && super::kick::is_uuid(id)
                    && frame.bytes().all(|b| b.is_ascii_digit())
                    && is_token(token);
                valid.then_some(())?;
                Some(Self::Video {
                    id: id.to_string(),
                    frame: frame.parse().ok()?,
                    token: token.to_string(),
                })
            }
            "badge" if is_badge_file(name) => Some(Self::Badge(name.to_string())),
            "public-badge" if is_badge_file(name) => Some(Self::PublicBadge(name.to_string())),
            _ => None,
        }
    }

    fn address(&self) -> String {
        match self {
            Self::File(url) => url.to_string(),
            Self::Thumbnail(id) => {
                format!("https://web.kick.com/api/v1/channels/{id}/thumbnail.jpeg?height=360")
            }
            Self::Video { id, frame, token } => format!(
                "https://web.kick.com/api/v1/videos/{id}/thumbnails/{frame}.jpeg?cwt={token}"
            ),
            Self::Badge(file) => format!("https://ext.cdn.kick.com/chat/badges/{file}"),
            Self::PublicBadge(file) => {
                format!("https://content.kick.com/public/chat/badges/{file}")
            }
        }
    }

    fn slots(&self) -> &'static Semaphore {
        match self {
            Self::File(_) => &FILE_SLOTS,
            _ => &KICK_SLOTS,
        }
    }

    /// How long the picture may be reused, given what the server says.
    fn lifetime(&self, cache_control: Option<&str>) -> Duration {
        const HOUR: Duration = Duration::from_secs(3_600);
        const DAY: Duration = Duration::from_secs(86_400);
        match self {
            // Who says nothing has a new address for every new picture.
            Self::File(_) => cache_control.map_or(HOUR, max_age).min(DAY),
            Self::Thumbnail(_) => Duration::from_secs(60),
            Self::Video { .. } | Self::Badge(_) | Self::PublicBadge(_) => DAY,
        }
    }
}

/// Unpadded URL-safe base64.
fn is_token(token: &str) -> bool {
    (1..=1_000).contains(&token.len())
        && token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn is_badge_file(name: &str) -> bool {
    let Some((stem, extension)) = name.split_once('.') else {
        return false;
    };
    (1..=80).contains(&stem.len())
        && stem
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        && matches!(extension, "png" | "webp" | "gif")
}

fn max_age(cache_control: &str) -> Duration {
    let mut age = Duration::ZERO;
    for directive in cache_control.split(',').map(str::trim) {
        if directive.eq_ignore_ascii_case("no-store") || directive.eq_ignore_ascii_case("no-cache")
        {
            return Duration::ZERO;
        }
        if let Some(seconds) = directive.strip_prefix("max-age=") {
            age = Duration::from_secs(seconds.parse().unwrap_or(0));
        }
    }
    age
}

/// Tell a bitmap by its first bytes. What the server calls it does not matter,
/// and an SVG is a document, not a bitmap.
fn bitmap_type(bytes: &[u8]) -> Option<&'static str> {
    Some(match bytes {
        [0x89, b'P', b'N', b'G', ..] => "image/png",
        [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
        [b'G', b'I', b'F', b'8', ..] => "image/gif",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => "image/webp",
        [_, _, _, _, b'f', b't', b'y', b'p', b'a', b'v', b'i', b'f' | b's', ..] => "image/avif",
        _ => return None,
    })
}

// ---------------------------------------------------------------------------
// Memory
// ---------------------------------------------------------------------------

#[derive(Clone)]
struct Bitmap {
    kind: &'static str,
    bytes: Arc<[u8]>,
    until: Instant,
}

/// The pictures used last. A webview forgets one as soon as it scrolls out of
/// view, and chat brings the same emotes back all the time. Nothing is written
/// to disk.
#[derive(Default)]
struct Memory {
    /// Least recently used first.
    entries: VecDeque<(String, Bitmap)>,
    size: usize,
}

const MEMORY_BYTES: usize = 48 * 1024 * 1024;

impl Memory {
    const fn new() -> Self {
        Self {
            entries: VecDeque::new(),
            size: 0,
        }
    }

    fn take(&mut self, address: &str) -> Option<Bitmap> {
        let at = self.entries.iter().position(|(a, _)| a == address)?;
        let (_, bitmap) = self.entries.remove(at)?;
        self.size -= bitmap.bytes.len();
        Some(bitmap)
    }

    fn get(&mut self, address: &str) -> Option<Bitmap> {
        let bitmap = self.take(address).filter(|b| b.until > Instant::now())?;
        self.put(address.to_string(), bitmap.clone());
        Some(bitmap)
    }

    fn put(&mut self, address: String, bitmap: Bitmap) {
        self.take(&address);
        self.size += bitmap.bytes.len();
        self.entries.push_back((address, bitmap));
        while self.size > MEMORY_BYTES {
            let Some((_, oldest)) = self.entries.pop_front() else {
                break;
            };
            self.size -= oldest.bytes.len();
        }
    }
}

fn memory() -> MutexGuard<'static, Memory> {
    static MEMORY: Mutex<Memory> = Mutex::new(Memory::new());
    MEMORY.lock().unwrap_or_else(PoisonError::into_inner)
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

async fn fetch(picture: &Picture) -> Option<Bitmap> {
    let address = picture.address();
    if let Some(bitmap) = memory().get(&address) {
        return Some(bitmap);
    }
    let _slot = picture.slots().acquire().await.ok()?;
    // The one before in the queue may have been the same.
    if let Some(bitmap) = memory().get(&address) {
        return Some(bitmap);
    }
    let response = client::images()
        .get(&address)
        .timeout(TIMEOUT)
        .header("accept", "image/avif,image/webp,image/*,*/*;q=0.8")
        .send()
        .await
        .ok()?;
    if response.status() != reqwest::StatusCode::OK {
        return None;
    }
    let cache_control = response
        .headers()
        .get("cache-control")
        .and_then(|value| value.to_str().ok());
    let until = Instant::now() + picture.lifetime(cache_control);
    let bytes = client::read_capped(response, MAX_IMAGE_BYTES).await.ok()?;
    let bitmap = Bitmap {
        kind: bitmap_type(&bytes)?,
        bytes: bytes.into(),
        until,
    };
    if until > Instant::now() {
        memory().put(address, bitmap.clone());
    }
    Some(bitmap)
}

/// A profile picture for the desktop's media controls.
#[cfg(all(mpv_engine, target_os = "linux"))]
pub(crate) async fn avatar(url: &Url) -> Option<(&'static str, Arc<[u8]>)> {
    let bitmap = fetch(&Picture::File(avatar_url(url.as_str())?)).await?;
    Some((bitmap.kind.strip_prefix("image/")?, bitmap.bytes))
}

/// The address of a profile picture, `None` for anything else.
#[cfg(all(mpv_engine, target_os = "linux"))]
pub(crate) fn avatar_url(raw: &str) -> Option<Url> {
    hosts::checked_url(raw, hosts::is_avatar)
}

/// WebKit keeps a picture from a scheme like ours while the app runs, whatever
/// `Cache-Control` says; only `Vary: *` has it ask again. A preview that
/// changes under its address needs that. The memory above answers for it for as
/// long as it is fresh.
fn changes_soon(rest: Duration) -> bool {
    rest < Duration::from_secs(600)
}

fn respond(status: StatusCode, bitmap: Option<Bitmap>) -> Response<Cow<'static, [u8]>> {
    let mut builder =
        media::inert(Response::builder().status(status)).header("access-control-allow-origin", "*");
    let body = match bitmap {
        Some(bitmap) => {
            let rest = bitmap.until.saturating_duration_since(Instant::now());
            builder = builder
                .header("content-type", bitmap.kind)
                .header("cache-control", format!("max-age={}", rest.as_secs()));
            if changes_soon(rest) {
                builder = builder.header("vary", "*");
            }
            bitmap.bytes.to_vec()
        }
        None => Vec::new(),
    };
    builder.body(Cow::from(body)).expect("static headers")
}

/// While the page still loaded pictures itself, WebKit kept them on disk, the
/// names of watched channels in their addresses. It adds none any more, so
/// nothing would ever push the old ones out.
#[cfg(target_os = "linux")]
fn old_cache_cleanup() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::Manager;
    tauri::plugin::Builder::new("old-picture-cache")
        .setup(|app, _api| {
            if let Ok(profile) = app.path().app_local_data_dir() {
                let _ = std::fs::remove_dir_all(profile.join("WebKitCache"));
            }
            Ok(())
        })
        .build()
}

pub(super) fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    #[cfg(target_os = "linux")]
    let builder = builder.plugin(old_cache_cleanup());
    builder.register_asynchronous_uri_scheme_protocol("ksimg", |_, request, responder| {
        let Some(picture) = Picture::parse(&request.uri().to_string()) else {
            responder.respond(respond(StatusCode::FORBIDDEN, None));
            return;
        };
        tauri::async_runtime::spawn(async move {
            responder.respond(match fetch(&picture).await {
                Some(bitmap) => respond(StatusCode::OK, Some(bitmap)),
                None => respond(StatusCode::BAD_GATEWAY, None),
            });
        });
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn address(uri: &str) -> Option<String> {
        Picture::parse(uri).map(|picture| picture.address())
    }

    #[test]
    fn both_scheme_forms_name_the_same_picture() {
        for uri in [
            "ksimg://localhost/kick/thumbnail/57035257",
            "http://ksimg.localhost/kick/thumbnail/57035257?t=12",
        ] {
            assert_eq!(
                address(uri).as_deref(),
                Some("https://web.kick.com/api/v1/channels/57035257/thumbnail.jpeg?height=360")
            );
        }
        for uri in [
            "ksimg://localhost/cdn.7tv.app/emote/01F/2x.webp?a=b",
            "http://ksimg.localhost/cdn.7tv.app/emote/01F/2x.webp?a=b",
        ] {
            assert_eq!(
                address(uri).as_deref(),
                Some("https://cdn.7tv.app/emote/01F/2x.webp?a=b")
            );
        }
        assert_eq!(
            address("ksimg://localhost/kick/badge/34_019f35ce-472b.png").as_deref(),
            Some("https://ext.cdn.kick.com/chat/badges/34_019f35ce-472b.png")
        );
        assert_eq!(
            address("ksimg://localhost/kick/public-badge/01a19acd-2f26.png").as_deref(),
            Some("https://content.kick.com/public/chat/badges/01a19acd-2f26.png")
        );
    }

    #[test]
    fn a_video_preview_keeps_its_token() {
        let id = "01a28a35-7568-7db0-93c8-944913ed3198";
        assert_eq!(
            address(&format!(
                "ksimg://localhost/kick/video/{id}/11805000/0oRD-_x"
            )),
            Some(format!(
                "https://web.kick.com/api/v1/videos/{id}/thumbnails/11805000.jpeg?cwt=0oRD-_x"
            ))
        );
        for rest in ["", "/1", "/1/", "/1/a&b", "/1/a/b", "/x/a", "//a"] {
            let uri = format!("ksimg://localhost/kick/video/{id}{rest}");
            assert_eq!(address(&uri), None, "{uri}");
        }
    }

    #[test]
    fn nothing_else_is_fetched() {
        for uri in [
            "ksimg://localhost/",
            "ksimg://localhost/kick/",
            "ksimg://localhost/kick/thumbnail/",
            "ksimg://localhost/kick/thumbnail/1/../2",
            "ksimg://localhost/kick/thumbnail/99999999999999999999999",
            "ksimg://localhost/kick/badge/../x.png",
            "ksimg://localhost/kick/badge/a.svg",
            "ksimg://localhost/kick/public-badge/../x.png",
            "ksimg://localhost/kick/badge/a.png.html",
            "ksimg://localhost/kick/badge/a%2Fb.png",
            "ksimg://localhost/example.com/a.png",
            "ksimg://localhost/user@cdn.7tv.app/a.png",
            "ksimg://localhost/cdn.7tv.app:8443/a.png",
            "ksimg://localhost/cdn.7tv.app.example.com/a.png",
            "ksimg://localhost/web.kick.com/api/v1/channels/1/thumbnail.jpeg",
            "ksimg://other/kick/thumbnail/1",
            "https://ksimg.localhost/kick/thumbnail/1",
        ] {
            assert_eq!(address(uri), None, "{uri}");
        }
    }

    #[test]
    fn only_bitmaps_pass() {
        assert_eq!(bitmap_type(b"\x89PNG\r\n\x1a\n"), Some("image/png"));
        assert_eq!(bitmap_type(b"\xff\xd8\xff\xe0"), Some("image/jpeg"));
        assert_eq!(bitmap_type(b"GIF89a"), Some("image/gif"));
        assert_eq!(bitmap_type(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
        assert_eq!(bitmap_type(b"\0\0\0\x1cftypavif"), Some("image/avif"));
        for refused in [
            &b"<svg xmlns="[..],
            b"<!doctype html>",
            b"RIFF\0\0\0\0WAVE",
            b"{}",
            b"",
        ] {
            assert_eq!(bitmap_type(refused), None, "{refused:?}");
        }
    }

    #[test]
    fn a_server_decides_how_long_its_file_lasts() {
        let file = Picture::parse("ksimg://localhost/cdn.7tv.app/a.webp").unwrap();
        let seconds = |header| file.lifetime(header).as_secs();
        assert_eq!(seconds(Some("public, max-age=600")), 600);
        assert_eq!(seconds(Some("public, max-age=31536000, immutable")), 86_400);
        assert_eq!(seconds(Some("no-store, max-age=600")), 0);
        assert_eq!(seconds(Some("max-age=soon")), 0);
        assert_eq!(seconds(None), 3_600);
    }

    #[test]
    fn the_page_asks_again_for_what_changes() {
        let varies = |seconds| {
            let bitmap = Bitmap {
                kind: "image/jpeg",
                bytes: Arc::from(&b"x"[..]),
                until: Instant::now() + Duration::from_secs(seconds),
            };
            let response = respond(StatusCode::OK, Some(bitmap));
            response.headers().get("vary").is_some_and(|v| v == "*")
        };
        assert!(varies(0) && varies(60) && varies(300));
        assert!(!varies(3_600) && !varies(14_400));
    }

    fn bitmap(size: usize, seconds: u64) -> Bitmap {
        Bitmap {
            kind: "image/png",
            bytes: vec![0; size].into(),
            until: Instant::now() + Duration::from_secs(seconds),
        }
    }

    #[test]
    fn memory_keeps_what_was_used_last() {
        let mut memory = Memory::default();
        let third = MEMORY_BYTES / 3;
        for name in ["a", "b", "c"] {
            memory.put(name.to_string(), bitmap(third, 60));
        }
        assert!(memory.get("a").is_some());
        memory.put("d".to_string(), bitmap(third, 60));
        assert!(memory.get("b").is_none());
        for name in ["a", "c", "d"] {
            assert!(memory.get(name).is_some(), "{name}");
        }
        // The same picture again replaces itself.
        memory.put("d".to_string(), bitmap(10, 60));
        assert_eq!(memory.size, 2 * third + 10);
    }

    #[test]
    fn memory_does_not_outlive_the_server_limit() {
        let mut memory = Memory::default();
        memory.put("a".to_string(), bitmap(10, 0));
        assert!(memory.get("a").is_none());
        assert_eq!((memory.size, memory.entries.len()), (0, 0));
    }
}
