//! HLS playlists for a player that must not leave the gateway: every address in
//! one is turned into a gateway address. This is what lets a playlist play, not
//! what holds the player back: an address written so that only the player sees
//! it is refused by `gateway::mpv_options`.

use url::{Position, Url};

pub(super) const TYPE: &str = "application/vnd.apple.mpegurl";

pub(super) fn is_type(content_type: &[u8]) -> bool {
    content_type.to_ascii_lowercase().ends_with(b"mpegurl")
        || content_type
            .to_ascii_lowercase()
            .windows(8)
            .any(|part| part == b"mpegurl;")
}

/// `source` is where the playlist came from, `prefix` what goes before a host.
pub(super) fn reroute(playlist: &str, source: &Url, prefix: &str) -> String {
    let mut out = String::with_capacity(playlist.len() + playlist.len() / 4);
    // FFmpeg ends a line at each of these.
    for line in playlist.split(['\n', '\r', '\0']).map(str::trim) {
        if line.is_empty() {
            continue;
        }
        if line.starts_with('#') {
            reroute_tag(line, source, prefix, &mut out);
        } else {
            out.push_str(&reroute_address(line, source, prefix));
        }
        out.push('\n');
    }
    out
}

/// Tags name addresses in `URI` attributes (keys, init segments, renditions).
fn reroute_tag(line: &str, source: &Url, prefix: &str, out: &mut String) {
    const ATTRIBUTE: &str = "URI=";
    let mut rest = line;
    while let Some(at) = rest.find(ATTRIBUTE) {
        let (before, value) = rest.split_at(at + ATTRIBUTE.len());
        out.push_str(before);
        let quoted = value.strip_prefix('"');
        let value = quoted.unwrap_or(value);
        let end = value
            .find(if quoted.is_some() { '"' } else { ',' })
            .unwrap_or(value.len());
        if quoted.is_some() {
            out.push('"');
        }
        out.push_str(&reroute_address(&value[..end], source, prefix));
        rest = &value[end..];
    }
    out.push_str(rest);
}

/// An address relative to the playlist stays as it is: the player resolves it
/// against the gateway address it loaded the playlist from. Everything else
/// becomes a gateway address, where the host is checked like any other.
fn reroute_address(address: &str, source: &Url, prefix: &str) -> String {
    let has_scheme = address
        .split_once(':')
        .is_some_and(|(scheme, _)| !scheme.contains(['/', '?', '#']));
    if !has_scheme && !address.starts_with('/') {
        return address.to_string();
    }
    match source.join(address) {
        Ok(url) if url.has_host() => format!("{prefix}{}", &url[Position::BeforeHost..]),
        // `data:`, `file:` and the like lead nowhere.
        _ => prefix.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PREFIX: &str = "http://127.0.0.1:1/s/";

    fn rerouted(playlist: &str) -> String {
        let source = Url::parse("https://a.ttvnw.net/v1/x/index.m3u8?t=1").unwrap();
        reroute(playlist, &source, PREFIX)
    }

    #[test]
    fn segments_on_other_hosts_come_back_to_the_gateway() {
        assert_eq!(
            rerouted("#EXTM3U\r\n#EXTINF:2.0,live\r\nhttps://b.ttvnw.net/s/1.ts?sig=a:b\r\n"),
            "#EXTM3U\n#EXTINF:2.0,live\nhttp://127.0.0.1:1/s/b.ttvnw.net/s/1.ts?sig=a:b\n"
        );
    }

    #[test]
    fn lines_end_where_the_player_ends_them() {
        for end in ["\n", "\r", "\r\n", "\0", "\n\n "] {
            assert_eq!(
                rerouted(&format!("#x{end}https://b.ttvnw.net/1.ts")),
                "#x\nhttp://127.0.0.1:1/s/b.ttvnw.net/1.ts\n",
                "{end:?}"
            );
        }
        assert_eq!(
            rerouted(r#" #EXT-X-KEY:URI="https://b.ttvnw.net/k""#),
            "#EXT-X-KEY:URI=\"http://127.0.0.1:1/s/b.ttvnw.net/k\"\n"
        );
    }

    #[test]
    fn neighbours_of_the_playlist_stay_relative() {
        for line in ["1.ts", "sub/2.mp4?a=https://x", "../3.ts", "4.ts?t=1:2", ""] {
            assert_eq!(rerouted(line).trim_end(), line, "{line}");
        }
    }

    #[test]
    fn root_and_host_relative_addresses_find_their_host() {
        assert_eq!(
            rerouted("/v2/1.ts").trim_end(),
            "http://127.0.0.1:1/s/a.ttvnw.net/v2/1.ts"
        );
        assert_eq!(
            rerouted("//b.ttvnw.net/1.ts").trim_end(),
            "http://127.0.0.1:1/s/b.ttvnw.net/1.ts"
        );
    }

    #[test]
    fn attributes_are_rerouted_too() {
        assert_eq!(
            rerouted(r#"#EXT-X-MAP:URI="https://b.ttvnw.net/i.mp4",BYTERANGE="1@0""#).trim_end(),
            r#"#EXT-X-MAP:URI="http://127.0.0.1:1/s/b.ttvnw.net/i.mp4",BYTERANGE="1@0""#
        );
        assert_eq!(
            rerouted("#EXT-X-KEY:METHOD=AES-128,URI=https://evil.example/k,IV=0x1").trim_end(),
            "#EXT-X-KEY:METHOD=AES-128,URI=http://127.0.0.1:1/s/evil.example/k,IV=0x1"
        );
        assert_eq!(
            rerouted(r#"#EXT-X-MAP:URI="init.mp4""#).trim_end(),
            r#"#EXT-X-MAP:URI="init.mp4""#
        );
    }

    #[test]
    fn no_address_escapes() {
        for line in [
            "http://evil.example/1.ts",
            "HTTPS://evil.example/1.ts",
            "//evil.example/1.ts",
            "file:///etc/passwd",
            "data:video/mp4;base64,AAAA",
            "tcp://evil.example:1",
            "/\\evil.example/1.ts",
            "\\\\evil.example/1.ts",
        ] {
            let out = rerouted(line);
            assert!(
                out.starts_with(PREFIX) || !out.contains(':'),
                "{line} -> {out}"
            );
        }
    }

    #[test]
    fn the_type_is_recognised() {
        for kind in [
            "application/vnd.apple.mpegurl",
            "application/x-mpegURL",
            "audio/mpegurl; charset=utf-8",
        ] {
            assert!(is_type(kind.as_bytes()), "{kind}");
        }
        assert!(!is_type(b"video/mp2t"));
    }
}
