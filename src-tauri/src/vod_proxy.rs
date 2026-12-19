use futures_util::StreamExt;
use std::borrow::Cow;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

// VOD/clip media on Twitch is served from CloudFront (e.g.
// d2nvs31859zcd8.cloudfront.net) which does NOT send CORS headers.  In the
// Tauri WebView hls.js uses XHR/fetch which is CORS-blocked, so VOD playback
// fails with a networkError.  The live CDN (ttvnw.net) DOES send
// Access-Control-Allow-Origin: *, so live rides the proxy only on Windows
// (WebView2 CORS-blocks it from the tauri.localhost origin and the frontend
// rewrites live URLs through ksvod there); Linux and macOS fetch live
// manifests directly — hence ttvnw hosts in the allowlist below.
//
// Solution: register a custom URI scheme `ksvod` that proxies HLS requests
// through Rust (reqwest — no browser CORS involved) and adds the missing CORS
// header to the response.  The frontend rewrites the VOD URL from
//   https://d2nvs31859zcd8.cloudfront.net/abc/index-dvr.m3u8
// to
//   ksvod://localhost/d2nvs31859zcd8.cloudfront.net/abc/index-dvr.m3u8
// hls.js loads the manifest via XHR to the ksvod scheme; relative segment URLs
// in the manifest (e.g. "0.mp4") are resolved against the ksvod base URL and
// also go through the proxy automatically.

const PROXY_TIMEOUT: Duration = Duration::from_secs(30);
// Bound only the connect (TCP + TLS handshake) phase, independently of the
// overall request timeout. A hung connection (e.g. a blackholed CDN edge) then
// fails fast instead of holding the handler for the full PROXY_TIMEOUT. The
// overall `.timeout()` still bounds headers + body; with Range support the body
// is a small byte-range segment, so 30 s overall is ample for a progressing
// download. (`.timeout()` alone covers the whole request, connect phase
// included.)
const PROXY_CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

// Upper bound on a single proxied response (manifest or segment). hls.js fetches
// one resource per request; a multi-hour VOD `index-dvr.m3u8` can run to a few
// MB and a full un-ranged .ts resource backing many byte-range segments can be
// tens of MB, so 64 MB is generous for any legitimate payload while still
// bounding memory against a hostile or broken upstream. Mirrors the streaming
// cap in gql.rs (far smaller there because GQL payloads are kilobytes).
const MAX_RESPONSE_BYTES: usize = 64 * 1024 * 1024;

static PROXY_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

// --- Superseded-download aborting ------------------------------------------
//
// The webview cancels nothing on its side: a timed-out hls.js retry or a
// seek simply issues NEW requests while the abandoned proxy fetch keeps
// downloading to its cap, competing for the same bandwidth as its
// replacement (and every retry starts from byte zero, so they stack).
// In-flight fetches are tracked by target URL (+ Range): a repeat request
// for the same key aborts its predecessor outright, and a small
// concurrency cap evicts the OLDEST entry when exceeded — a seek abandons
// whole URLs that are never re-requested, so only the cap reclaims those.
// Every entry removes itself when its task finishes (or is aborted).

/// Headroom over the realistic concurrent set (a playlist and a segment per
/// player, at most four tiles + the main window): past it, the oldest fetch
/// is treated as abandoned.
const MAX_INFLIGHT_PROXY_FETCHES: usize = 12;

struct InflightFetch {
    id: u64,
    key: String,
    handle: tauri::async_runtime::JoinHandle<()>,
}

static INFLIGHT: Mutex<Vec<InflightFetch>> = Mutex::new(Vec::new());
static NEXT_INFLIGHT_ID: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

fn lock_inflight() -> std::sync::MutexGuard<'static, Vec<InflightFetch>> {
    INFLIGHT
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Abort every in-flight fetch for `key` (a same-URL retry supersedes its
/// predecessor), enforce the concurrency cap by evicting the oldest entry,
/// then register the new fetch under `id`.
fn register_inflight(id: u64, key: String, handle: tauri::async_runtime::JoinHandle<()>) {
    let mut inflight = lock_inflight();
    inflight.retain(|f| {
        if f.key == key {
            f.handle.abort();
            false
        } else {
            true
        }
    });
    while inflight.len() >= MAX_INFLIGHT_PROXY_FETCHES {
        if let Some(oldest) = inflight.first() {
            oldest.handle.abort();
        }
        inflight.remove(0);
    }
    inflight.push(InflightFetch { id, key, handle });
}

/// Removes the task's own entry on completion OR abort (Drop runs either
/// way), identified by its unique id so a same-key successor's entry is
/// never touched.
struct InflightGuard {
    id: u64,
}

impl Drop for InflightGuard {
    fn drop(&mut self) {
        lock_inflight().retain(|f| f.id != self.id);
    }
}

fn proxy_client() -> &'static reqwest::Client {
    PROXY_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            // Redirects are disabled on purpose: `reconstruct_https_url`
            // validates only the *initial* URL against the shared VOD allowlist,
            // so following a 302 would let an allowlisted host bounce the fetch
            // to an arbitrary destination and relay the body back to the WebView
            // (with CORS *). A redirect surfaces as its 3xx status instead; if a
            // path genuinely needs one, re-validate each hop via `Policy::custom`
            // rather than re-enabling the default (10-hop) follower.
            .redirect(reqwest::redirect::Policy::none())
            // The same shared browser UA every other Rust transport sends,
            // instead of no UA at all — the CDN sees a plain browser-shaped
            // client either way.
            .user_agent(crate::gql::USER_AGENT)
            .http1_only()
            .connect_timeout(PROXY_CONNECT_TIMEOUT)
            .timeout(PROXY_TIMEOUT)
            .build()
            .expect("failed to build VOD proxy HTTP client")
    })
}

/// The headers EVERY proxy reply carries: the CORS header hls.js needs,
/// plus the two that make the relayed bytes inert as a document.
fn hardened(builder: tauri::http::response::Builder) -> tauri::http::response::Builder {
    inert(builder.header("access-control-allow-origin", "*"))
}

/// The proxies hand third-party CDN bodies to the webview — served with a
/// sandbox CSP and `nosniff`, those bytes can only ever be read as data
/// (which is all hls.js, the storyboard `fetch()` and an `<img>` ever do),
/// never executed or navigated to as an active page.
pub(crate) fn inert(builder: tauri::http::response::Builder) -> tauri::http::response::Builder {
    builder
        .header("content-security-policy", "sandbox; default-src 'none'")
        .header("x-content-type-options", "nosniff")
}

/// Media types the proxy never passes through: anything that could be
/// rendered as an active document (HTML, XML, SVG — including the
/// `*+xml` family) is served as `application/octet-stream` instead.
/// Everything else — HLS playlists, media segments, JSON — keeps its
/// real content type, parameters included.
fn safe_content_type(upstream: &str) -> String {
    let base = upstream
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let active = matches!(
        base.as_str(),
        "text/html" | "application/xhtml+xml" | "image/svg+xml" | "text/xml" | "application/xml"
    ) || base.ends_with("+xml")
        || base.contains("html");
    if active {
        "application/octet-stream".to_string()
    } else {
        upstream.to_string()
    }
}

/// Parse the custom-scheme URI and reconstruct the original HTTPS URL
/// (`https://host/path?q=1`). Returns `None` unless the reconstructed
/// target passes the ONE shared media-URL validator
/// (`resolve::parse_media_url` over `resolve::is_proxied_host`):
/// https, no userinfo, default port, allowlisted host, single line — a
/// crafted proxy URI cannot smuggle credentials or an off-port host into
/// the fetch, and the fetched URL is always the parsed serialization,
/// never the raw reconstruction.
///
/// Tauri v2 fronts a registered URI scheme differently per webview engine: on
/// Linux/macOS (WebKit) it is `ksvod://localhost/host/path?q=1`, on Windows
/// (WebView2) it is `http://ksvod.localhost/host/path?q=1`. Both forms are
/// accepted here so the proxy is robust regardless of which engine fronts it
/// (a frontend form mismatch surfaces a 403 instead of silently 404-ing). The
/// shared validator still gates the extracted host, so accepting the Windows
/// http prefix does not widen what can be fetched.
fn reconstruct_https_url(raw_uri: &str) -> Option<String> {
    // The path component after the prefix encodes the original
    // "host/path?query". Strip whichever prefix form arrived, prepend
    // "https://", and validate.
    let rest = raw_uri
        .strip_prefix("ksvod://localhost/")
        // Windows (WebView2): http://ksvod.localhost/host/path
        .or_else(|| raw_uri.strip_prefix("http://ksvod.localhost/"))
        // Bare ksvod:// without the localhost authority (defensive).
        .or_else(|| raw_uri.strip_prefix("ksvod://"))?;
    // Guard against double slashes or empty host.
    if rest.is_empty() || rest.starts_with('/') {
        return None;
    }
    let target = format!("https://{rest}");
    crate::resolve::parse_media_url(&target, crate::resolve::is_proxied_host)
        .map(|parsed| parsed.as_str().to_string())
}

/// Register the `ksvod` URI scheme protocol on the Tauri builder. Each request
/// is fetched via reqwest (bypassing browser CORS) and returned with
/// `Access-Control-Allow-Origin: *` so hls.js's XHR sees a CORS-permitted
/// response.
pub fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.register_asynchronous_uri_scheme_protocol("ksvod", |_ctx, request, responder| {
        let raw_uri = request.uri().to_string();
        let target = match reconstruct_https_url(&raw_uri) {
            Some(t) => t,
            None => {
                responder.respond(
                    hardened(tauri::http::Response::builder().status(403u16))
                        .body(Cow::from(b"host not allowed".to_vec()))
                        .unwrap(),
                );
                return;
            }
        };
        // Forward the Range header so hls.js can fetch byte-range segments from
        // VOD playlists that use #EXT-X-BYTERANGE (Twitch VODs do): without it
        // each byte-range segment would pull the whole backing resource. Clips
        // bypass the proxy entirely (native <video src=https> hits CloudFront
        // directly), so this only matters for the HLS path.
        let range_header = request
            .headers()
            .get("range")
            .and_then(|v| v.to_str().ok())
            .map(|v| v.to_string());
        // In-flight key: same target AND same Range — a retry re-requests
        // exactly this pair, while a seek moves to different URLs entirely.
        let inflight_key = format!(
            "{target}{}",
            range_header
                .as_deref()
                .map(|r| format!("\n{r}"))
                .unwrap_or_default()
        );
        let inflight_id = NEXT_INFLIGHT_ID.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let handle = tauri::async_runtime::spawn(async move {
            let _inflight = InflightGuard { id: inflight_id };
            let client = proxy_client();
            let mut upstream = client.get(&target);
            if let Some(range) = range_header.as_deref() {
                upstream = upstream.header("range", range);
            }
            let result = upstream.send().await;
            match result {
                Ok(resp) => {
                    let status = resp.status();
                    let content_type = safe_content_type(
                        resp.headers()
                            .get("content-type")
                            .and_then(|v| v.to_str().ok())
                            .unwrap_or("application/octet-stream"),
                    );
                    // Forward the ranged-response headers so hls.js sees the
                    // slice bounds (206 + content-range) and knows the resource
                    // is rangeable (accept-ranges).
                    let content_range = resp
                        .headers()
                        .get("content-range")
                        .and_then(|v| v.to_str().ok())
                        .map(String::from);
                    let accept_ranges = resp
                        .headers()
                        .get("accept-ranges")
                        .and_then(|v| v.to_str().ok())
                        .map(String::from);

                    if resp
                        .content_length()
                        .is_some_and(|len| len > MAX_RESPONSE_BYTES as u64)
                    {
                        responder.respond(
                            hardened(tauri::http::Response::builder().status(413u16))
                                .body(Cow::from(b"response too large".to_vec()))
                                .unwrap(),
                        );
                        return;
                    }

                    // Stream the body with a running cap (saturating_add guards
                    // against overflow) instead of `bytes().await` so neither a
                    // lying Content-Length nor a chunked, unbounded body can grow
                    // memory past MAX_RESPONSE_BYTES.
                    let mut buf = Vec::new();
                    let mut stream = resp.bytes_stream();
                    let mut oversize = false;
                    while let Some(chunk) = stream.next().await {
                        let chunk = match chunk {
                            Ok(c) => c,
                            Err(_) => {
                                // Mid-transfer read failure: surface as 502, not
                                // a 200 with an empty body (which hls.js would
                                // read as a truncated-but-valid segment).
                                responder.respond(
                                    hardened(tauri::http::Response::builder().status(502u16))
                                        .body(Cow::from(b"proxy read failed".to_vec()))
                                        .unwrap(),
                                );
                                return;
                            }
                        };
                        if buf.len().saturating_add(chunk.len()) > MAX_RESPONSE_BYTES {
                            oversize = true;
                            break;
                        }
                        buf.extend_from_slice(&chunk);
                    }
                    if oversize {
                        responder.respond(
                            hardened(tauri::http::Response::builder().status(413u16))
                                .body(Cow::from(b"response too large".to_vec()))
                                .unwrap(),
                        );
                        return;
                    }

                    let mut builder =
                        hardened(tauri::http::Response::builder().status(status.as_u16()))
                            .header("content-type", content_type);
                    if let Some(cr) = content_range {
                        builder = builder.header("content-range", cr);
                    }
                    if let Some(ar) = accept_ranges {
                        builder = builder.header("accept-ranges", ar);
                    }
                    responder.respond(builder.body(Cow::from(buf)).unwrap());
                }
                Err(_) => {
                    responder.respond(
                        hardened(tauri::http::Response::builder().status(502u16))
                            .body(Cow::from(b"proxy fetch failed".to_vec()))
                            .unwrap(),
                    );
                }
            }
        });
        register_inflight(inflight_id, inflight_key, handle);
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_content_type_passthrough_and_neutralization() {
        // Media and data types pass through verbatim, parameters included.
        for keep in [
            "application/vnd.apple.mpegurl",
            "video/mp2t",
            "video/mp4",
            "application/json",
            "binary/octet-stream",
            "text/plain; charset=utf-8",
            "APPLICATION/JSON; charset=utf-8",
        ] {
            assert_eq!(safe_content_type(keep), keep, "rewrote {keep}");
        }
        // Anything that could render as an active document is neutralized.
        for neutralize in [
            "text/html",
            "text/html; charset=utf-8",
            "Text/HTML",
            "application/xhtml+xml",
            "image/svg+xml",
            "text/xml",
            "application/xml; charset=utf-8",
            "application/atom+xml",
            "APPLICATION/XHTML+XML",
            "text/x-html-thing",
        ] {
            assert_eq!(
                safe_content_type(neutralize),
                "application/octet-stream",
                "passed through {neutralize}"
            );
        }
        // An empty type passes through untouched — the octet-stream
        // default for a missing header is the capture site's job.
        assert_eq!(safe_content_type(""), "");
    }

    #[test]
    fn every_response_kind_carries_the_hardening_headers() {
        for status in [200u16, 403, 413, 502] {
            let resp = hardened(tauri::http::Response::builder().status(status))
                .body(Cow::<'static, [u8]>::from(Vec::new()))
                .unwrap();
            assert_eq!(
                resp.headers().get("access-control-allow-origin"),
                Some(&tauri::http::HeaderValue::from_static("*")),
                "status {status}"
            );
            assert_eq!(
                resp.headers().get("content-security-policy"),
                Some(&tauri::http::HeaderValue::from_static(
                    "sandbox; default-src 'none'"
                )),
                "status {status}"
            );
            assert_eq!(
                resp.headers().get("x-content-type-options"),
                Some(&tauri::http::HeaderValue::from_static("nosniff")),
                "status {status}"
            );
        }
    }

    #[test]
    fn reconstruct_cloudfront_manifest() {
        let url = reconstruct_https_url(
            "ksvod://localhost/d2nvs31859zcd8.cloudfront.net/abc/index-dvr.m3u8",
        );
        assert_eq!(
            url.as_deref(),
            Some("https://d2nvs31859zcd8.cloudfront.net/abc/index-dvr.m3u8")
        );
    }

    #[test]
    fn reconstruct_with_query() {
        let url = reconstruct_https_url(
            "ksvod://localhost/d1ndex63qxojbr.cloudfront.net/v/foo.mp4?token=abc&sig=def",
        );
        assert_eq!(
            url.as_deref(),
            Some("https://d1ndex63qxojbr.cloudfront.net/v/foo.mp4?token=abc&sig=def")
        );
    }

    #[test]
    fn reconstruct_ttvnw_host() {
        let url = reconstruct_https_url(
            "ksvod://localhost/euc13.playlist.ttvnw.net/v1/playlist/abc.m3u8",
        );
        assert!(url.is_some());
    }

    // Tauri v2 fronts a custom URI scheme as http://<scheme>.localhost on
    // Windows (WebView2) rather than <scheme>://localhost. reconstruct must
    // accept BOTH forms so VOD/clip playback works cross-platform.
    #[test]
    fn reconstruct_windows_http_prefix() {
        // Same CloudFront manifest as above, via the Windows form.
        let url = reconstruct_https_url(
            "http://ksvod.localhost/d2nvs31859zcd8.cloudfront.net/abc/index-dvr.m3u8",
        );
        assert_eq!(
            url.as_deref(),
            Some("https://d2nvs31859zcd8.cloudfront.net/abc/index-dvr.m3u8")
        );
    }

    #[test]
    fn reconstruct_windows_http_prefix_with_query() {
        let url = reconstruct_https_url(
            "http://ksvod.localhost/d1ndex63qxojbr.cloudfront.net/v/foo.mp4?token=abc&sig=def",
        );
        assert_eq!(
            url.as_deref(),
            Some("https://d1ndex63qxojbr.cloudfront.net/v/foo.mp4?token=abc&sig=def")
        );
    }

    #[test]
    fn reconstruct_windows_prefix_still_validates_host() {
        // The Windows http form does NOT bypass the allowlist.
        assert_eq!(
            reconstruct_https_url("http://ksvod.localhost/evil.example.net/steal"),
            None
        );
        assert_eq!(
            reconstruct_https_url("http://ksvod.localhost/notcloudfront.net/x"),
            None
        );
        // Empty / malformed under the Windows prefix.
        assert_eq!(reconstruct_https_url("http://ksvod.localhost/"), None);
        assert_eq!(
            reconstruct_https_url("http://ksvod.localhost//double"),
            None
        );
    }

    #[test]
    fn reconstruct_rejects_non_allowlisted_host() {
        assert_eq!(
            reconstruct_https_url("ksvod://localhost/evil.example.net/steal"),
            None
        );
        // "notcloudfront.net" is a suffix-match trap — must be rejected.
        assert_eq!(
            reconstruct_https_url("ksvod://localhost/notcloudfront.net/x"),
            None
        );
    }

    #[test]
    fn reconstruct_rejects_userinfo_port_and_bare_apex() {
        // Credentials smuggled through the proxy URI.
        assert_eq!(
            reconstruct_https_url("ksvod://localhost/user:pw@d2nvs31859zcd8.cloudfront.net/x"),
            None
        );
        // A non-default port must never reach the fetch.
        assert_eq!(
            reconstruct_https_url("ksvod://localhost/d2nvs31859zcd8.cloudfront.net:8443/x"),
            None
        );
        // The bare cloudfront.net apex is not a Twitch media distribution.
        assert_eq!(
            reconstruct_https_url("ksvod://localhost/cloudfront.net/x"),
            None
        );
    }

    #[test]
    fn reconstruct_rejects_non_distribution_cloudfront_labels() {
        // The single-label d<a-z0-9>{13} shape is a distribution HOSTNAME;
        // what the check can actually tell apart is the apex and
        // multi-label hosts, which it rejects. Whatever else passes is
        // served back as inert data (the hardened responses).
        assert_eq!(
            reconstruct_https_url("ksvod://localhost/a.b.cloudfront.net/x"),
            None
        );
        assert_eq!(
            reconstruct_https_url("ksvod://localhost/evil.cloudfront.net/x"),
            None
        );
    }

    #[test]
    fn reconstruct_rejects_empty_and_malformed() {
        assert_eq!(reconstruct_https_url("ksvod://localhost/"), None);
        assert_eq!(reconstruct_https_url("ksvod://localhost//double"), None);
        assert_eq!(reconstruct_https_url("not-even-ksvod"), None);
    }
}
