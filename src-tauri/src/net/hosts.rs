//! Which hosts may be reached, and the check every address from outside passes.

use url::Url;

/// Check an address that came from the page, from streamlink or from a
/// server's answer: https, no userinfo, the default port, an expected host, a
/// single line, and no raw byte the WHATWG parser would rewrite before
/// validating. Callers use the returned `Url` and never the text they were
/// handed.
pub(crate) fn checked_url(raw: &str, host_ok: fn(&str) -> bool) -> Option<Url> {
    if raw.lines().count() != 1 {
        return None;
    }
    // The WHATWG parser silently rewrites some raw bytes ('\' becomes '/',
    // tabs and newlines are deleted, leading/trailing spaces and controls are
    // trimmed) while a consumer further down may read the bytes verbatim:
    // FFmpeg parses `https://host\@evil:8443/x` as userinfo and connects to
    // `evil`, though the parser validated the host as `host`. They are
    // rejected outright so the serialization means the same to every parser.
    if raw
        .as_bytes()
        .iter()
        .any(|&b| b == b'\\' || b == b' ' || b.is_ascii_control())
    {
        return None;
    }
    let parsed = Url::parse(raw).ok()?;
    if parsed.scheme() != "https"
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port_or_known_default() != Some(443)
        || !parsed.host_str().is_some_and(host_ok)
    {
        return None;
    }
    Some(parsed)
}

/// `domain` itself or anything below it.
fn within(host: &str, domain: &str) -> bool {
    host.strip_suffix(domain)
        .is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
}

// ---------------------------------------------------------------------------
// Video
// ---------------------------------------------------------------------------

/// Twitch's live video: the site itself (rare redirects), the video CDN
/// (usher / video-edge hosts) and the clip CDN.
pub(crate) fn is_twitch_live(host: &str) -> bool {
    ["twitch.tv", "ttvnw.net", "ttv-clips.net"]
        .iter()
        .any(|domain| within(host, domain))
}

/// Twitch's past broadcasts and clips, which are on CloudFront.
pub(crate) fn is_twitch_stored(host: &str) -> bool {
    is_twitch_live(host) || is_cloudfront_distribution(host)
}

/// Twitch's CloudFront distributions all have the single-label shape
/// `d[a-z0-9]{13}.cloudfront.net` — and so does every other AWS customer's:
/// the shape identifies a distribution, not its owner. What the check keeps
/// out is the bare apex and multi-label hosts; whatever it lets through is
/// served back as inert data (see media.rs and images.rs).
fn is_cloudfront_distribution(host: &str) -> bool {
    host.strip_suffix(".cloudfront.net").is_some_and(|label| {
        label.len() == 14
            && label.starts_with('d')
            && label[1..]
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    })
}

/// Kick broadcasts through Amazon IVS. As with CloudFront, the domain names
/// the service and not its customer.
pub(crate) fn is_kick_live(host: &str) -> bool {
    host.ends_with(".live-video.net")
}

pub(crate) fn is_kick_stored(host: &str) -> bool {
    host == "stream.kick.com" || host == "clips.kick.com"
}

/// Everything a player may load.
pub(crate) fn is_media(host: &str) -> bool {
    is_twitch_stored(host) || is_kick_live(host) || is_kick_stored(host)
}

/// Check an address before it goes to mpv. The page is the caller, so this is
/// a trust boundary: handed an attacker-chosen string, mpv opens `file://`,
/// `edl://`, `memory://`, `smb://` and local playlists just as readily.
#[cfg(mpv_engine)]
pub(crate) fn checked_media(url: &str, kind: &str) -> Result<Url, String> {
    let host_ok: fn(&str) -> bool = match kind {
        "live" => |host| is_twitch_live(host) || is_kick_live(host),
        "vod" | "clip" => |host| is_twitch_stored(host) || is_kick_stored(host),
        other => return Err(format!("unknown media kind: {other}")),
    };
    checked_url(url, host_ok).ok_or_else(|| "invalid media url".to_string())
}

// ---------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------

/// Avatars come from one host per platform.
#[cfg(all(mpv_engine, target_os = "linux"))]
pub(super) fn is_avatar(host: &str) -> bool {
    host == "static-cdn.jtvnw.net" || host == "files.kick.com"
}

/// Plain file hosts. Pictures that need more than a host name are named by
/// route in images.rs.
pub(super) fn is_picture(host: &str) -> bool {
    matches!(
        host,
        "static-cdn.jtvnw.net"
            | "cdn.7tv.app"
            | "cdn.betterttv.net"
            | "cdn.frankerfacez.com"
            | "files.kick.com"
            | "clips.kick.com"
    ) || is_cloudfront_distribution(host)
}

// ---------------------------------------------------------------------------
// Everything else
// ---------------------------------------------------------------------------

/// What streamlink needs to turn a channel, video or clip into an address.
pub(super) fn is_streamlink(host: &str) -> bool {
    is_media(host) || host == "kick.com" || host == "web.kick.com"
}

/// Where releases and their manifest are.
pub(super) fn is_release(host: &str) -> bool {
    host == "github.com" || host.ends_with(".githubusercontent.com")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_checked_url_is_one_line_of_plain_https() {
        let ok = "https://d2nvs31859zcd8.cloudfront.net/v/playlist.m3u8?sig=abc&token=def";
        assert_eq!(checked_url(ok, is_twitch_stored).unwrap().as_str(), ok);
        for bad in [
            "http://d2nvs31859zcd8.cloudfront.net/x",
            "https://user@d2nvs31859zcd8.cloudfront.net/x",
            "https://user:pw@d2nvs31859zcd8.cloudfront.net/x",
            "https://d2nvs31859zcd8.cloudfront.net:8443/x",
            // Multi-line output is never a URL, no matter what line 1 says.
            "https://d2nvs31859zcd8.cloudfront.net/x\nhttps://evil.example/y",
            "https://evil.example/x",
            "",
        ] {
            assert_eq!(checked_url(bad, is_twitch_stored), None, "{bad}");
        }
    }

    #[test]
    fn bytes_the_parser_would_rewrite_are_refused() {
        // Url::parse reads '\' as a path separator and accepts this with host
        // usher.ttvnw.net, but FFmpeg reads the same bytes as userinfo and
        // connects to 127.0.0.1:8443.
        let smuggled = "https://usher.ttvnw.net\\@127.0.0.1:8443/x.m3u8";
        assert_eq!(
            Url::parse(smuggled).unwrap().host_str(),
            Some("usher.ttvnw.net")
        );
        for bad in [
            smuggled,
            "https://usher.ttvnw.net/a\tb.m3u8",
            " https://usher.ttvnw.net/x.m3u8",
            "https://usher.ttvnw.net/x.m3u8 ",
            "https://usher.ttvnw.net/x.m3u8\u{7f}",
        ] {
            assert_eq!(checked_url(bad, is_twitch_live), None, "{bad:?}");
        }
    }

    #[test]
    fn cloudfront_means_one_distribution_label() {
        for host in [
            "d2nvs31859zcd8.cloudfront.net",
            "d1ndex63qxojbr.cloudfront.net",
        ] {
            assert!(is_twitch_stored(host) && is_picture(host), "{host}");
            assert!(!is_twitch_live(host), "{host}");
        }
        for host in [
            "notcloudfront.net",
            "cloudfront.net.evil.com",
            "cloudfront.net",
            "evil.cloudfront.net",
            "a.b.cloudfront.net",
        ] {
            assert!(!is_twitch_stored(host) && !is_picture(host), "{host}");
        }
    }

    #[test]
    fn a_domain_ends_at_a_label() {
        assert!(is_twitch_live("twitch.tv") && is_twitch_live("eun12.playlist.ttvnw.net"));
        assert!(!is_twitch_live("eviltwitch.tv") && !is_twitch_live("twitch.tv.evil.com"));
        assert!(is_kick_live("abc.euc11.playlist.live-video.net"));
        assert!(!is_kick_live("live-video.net") && !is_kick_live("evillive-video.net"));
        assert!(is_kick_stored("stream.kick.com") && is_kick_stored("clips.kick.com"));
        assert!(!is_kick_stored("kick.com") && !is_kick_stored("x.stream.kick.com"));
        assert!(is_release("release-assets.githubusercontent.com"));
        assert!(!is_release("evilgithub.com") && !is_release("gist.github.com"));
    }

    #[test]
    fn nobody_reaches_more_than_it_needs() {
        for host in ["example.com", "localhost", "127.0.0.1", "192.168.0.1", ""] {
            assert!(!is_media(host), "{host}");
            assert!(!is_picture(host), "{host}");
            assert!(!is_streamlink(host), "{host}");
            assert!(!is_release(host), "{host}");
        }
        assert!(!is_media("kick.com") && !is_media("web.kick.com") && !is_media("github.com"));
        assert!(!is_picture("web.kick.com") && !is_picture("ttvnw.net"));
        assert!(!is_streamlink("github.com") && !is_streamlink("cdn.7tv.app"));
        assert!(!is_release("gql.twitch.tv"));
    }

    #[test]
    #[cfg(mpv_engine)]
    fn mpv_gets_video_of_the_right_kind_or_nothing() {
        for url in [
            "file:///etc/passwd",
            "edl://media",
            "memory://1024",
            "lavf://whatever",
            "smb://nas/share/video",
            "http://video-edge-cdn.ttvnw.net/live.m3u8",
            "https://user:pass@video-edge-cdn.ttvnw.net/live.m3u8",
            "https://video-edge-cdn.ttvnw.net:8443/live.m3u8",
            "https://evil.example.net/live.m3u8",
            "https://d2nvs31859zcd8.cloudfront.net.evil.com/v/playlist.m3u8",
        ] {
            for kind in ["live", "vod", "clip"] {
                assert!(checked_media(url, kind).is_err(), "{url} ({kind})");
            }
        }
        let vod = "https://d2nvs31859zcd8.cloudfront.net/abc/playlist.m3u8?sig=abc&token=def";
        assert!(checked_media(vod, "live").is_err());
        assert!(checked_media(vod, "weird").is_err());
        for (url, kind) in [
            (vod, "vod"),
            (
                "https://usher.ttvnw.net/api/channel/hls/somechannel.m3u8?sig=abc&token=def",
                "live",
            ),
            (
                "https://d2nvs31859zcd8.cloudfront.net/AT-cm%7Cclip.mp4?sig=abc&token=def",
                "clip",
            ),
        ] {
            assert_eq!(checked_media(url, kind).unwrap().as_str(), url);
        }
    }
}
