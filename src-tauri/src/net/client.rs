//! The HTTP clients. This is the only place that builds one, so the rules
//! below hold for every request:
//!
//! - https only, with the certificate checked against the system's trust store
//! - no redirect is followed, because the address behind it was never checked
//!   (the release check has a list of its own for GitHub's)
//! - no cookies, no referrer, and one ordinary browser identity
//! - connecting is bounded, so a dead route fails instead of hanging
//! - a proxy is used where one is set, see [`super::proxy`]

use std::sync::OnceLock;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::{Client, ClientBuilder};

use super::{hosts, proxy};

// An app-identifying User-Agent such as "Kappastream/<ver>" is a single-rule
// block target: gql.twitch.tv is Twitch's unofficial internal endpoint, and one
// server-side filter on that string would disable every install at once. A
// generic Chrome-on-Linux one is unremarkable among the millions of identical
// requests.
//
// The ".0.0.0" minor is deliberate: real Chrome has reported a zeroed minor
// version since UA-client-hint reduction, so this does not go stale the way a
// full version would. The major version is worth bumping occasionally when it
// falls far behind.
//
// Do NOT add Sec-CH-UA / sec-ch-ua-* client-hint headers. A Chrome UA with no
// client hints is unremarkable; hints that disagree with the UA string are a
// worse fingerprint than none.
const USER_AGENT: &str = "Mozilla/5.0 (X11; Linux x86_64) \
    AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36";

pub(super) const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

fn rules(builder: ClientBuilder) -> ClientBuilder {
    proxy::follow(builder)
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .referer(false)
        .user_agent(USER_AGENT)
        .connect_timeout(CONNECT_TIMEOUT)
        .no_gzip()
}

/// One HTTP/2 connection carries all requests to a host, so a dead one
/// (suspend, a dropped NAT entry) has to be noticed before they pile up on it.
fn multiplexed(builder: ClientBuilder) -> ClientBuilder {
    builder
        .http2_keep_alive_interval(Duration::from_secs(20))
        .http2_keep_alive_timeout(Duration::from_secs(5))
}

fn shared(
    client: &'static OnceLock<Client>,
    configure: fn(ClientBuilder) -> ClientBuilder,
) -> &'static Client {
    client.get_or_init(|| {
        configure(rules(Client::builder()))
            .build()
            .expect("HTTP client")
    })
}

/// Twitch's data endpoint.
pub(super) fn twitch() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    shared(&CLIENT, multiplexed)
}

/// Kick answers 403 to a browser User-Agent on HTTP/1.1, so this one
/// negotiates HTTP/2.
pub(super) fn kick() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    shared(&CLIENT, multiplexed)
}

/// Pictures.
pub(super) fn images() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    shared(&CLIENT, multiplexed)
}

/// Emote lists and Kick's website code: megabytes of text that shrink to a
/// fraction.
pub(super) fn lists() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    shared(&CLIENT, |builder| multiplexed(builder).gzip(true))
}

/// Video. Segments of one stream follow each other on a kept connection.
pub(super) fn media() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    shared(&CLIENT, ClientBuilder::http1_only)
}

/// Websocket handshakes, which only exist in HTTP/1.1.
pub(super) fn sockets() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    shared(&CLIENT, ClientBuilder::http1_only)
}

/// The release manifest, for builds that only tell about a new version.
pub(super) fn releases() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    shared(&CLIENT, for_releases)
}

/// The rules for GitHub, which serves releases through redirects. The updater
/// plugin builds its own clients and takes them from here.
pub(super) fn for_releases(builder: ClientBuilder) -> ClientBuilder {
    const MAX_REDIRECTS: usize = 5;
    rules(builder)
        .http1_only()
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            // previous() includes the first address.
            if attempt.previous().len() > MAX_REDIRECTS {
                return attempt.error("too many redirects");
            }
            if is_release_url(attempt.url()) {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
}

fn is_release_url(url: &url::Url) -> bool {
    hosts::checked_url(url.as_str(), hosts::is_release).is_some()
}

/// Send a request and read the answer as text. Anything but a 2xx is an error.
pub(super) async fn fetch_text(
    request: reqwest::RequestBuilder,
    limit: usize,
) -> Result<String, String> {
    let response = request
        .send()
        .await
        .map_err(|error| format!("request: {}", error.without_url()))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("HTTP {}", status.as_u16()));
    }
    let body = read_capped(response, limit).await?;
    String::from_utf8(body).map_err(|_| "response was not UTF-8".to_string())
}

/// Read a body without trusting its announced length.
pub(super) async fn read_capped(
    response: reqwest::Response,
    limit: usize,
) -> Result<Vec<u8>, String> {
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return Err("response too large".to_string());
    }
    let mut buf = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| format!("body: {}", error.without_url()))?;
        if buf.len().saturating_add(chunk.len()) > limit {
            return Err("response too large".to_string());
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_user_agent_does_not_identify_the_app() {
        assert!(!USER_AGENT.to_lowercase().contains("kappastream"));
        assert!(USER_AGENT.starts_with("Mozilla/5.0"));
        // The line continuation in the constant must not eat the space.
        assert!(USER_AGENT.contains("Linux x86_64) AppleWebKit/537.36"));
    }

    #[test]
    fn no_client_speaks_plain_http() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        for client in [
            twitch(),
            kick(),
            images(),
            lists(),
            media(),
            sockets(),
            releases(),
        ] {
            let request = client.get("http://127.0.0.1:9/").send();
            let error = runtime.block_on(request).unwrap_err();
            assert!(error.is_builder(), "{error:?}");
        }
    }

    #[test]
    fn redirects_follow_only_github_hosts() {
        let follows = |url: &str| is_release_url(&url.parse().unwrap());
        for ok in [
            "https://github.com/kappy7777/kappastream/releases/download/v1.0.9/latest.json",
            "https://release-assets.githubusercontent.com/a/b/c",
            "https://objects.githubusercontent.com/gh_ABC/X",
        ] {
            assert!(follows(ok), "{ok}");
        }
        for bad in [
            "http://github.com/x",
            "https://github.com.evil.example/x",
            "https://githubusercontent.com.evil.example/x",
            "https://githubusercontent.com/x",
            "https://user@github.com/x",
            "https://user:pw@github.com/x",
            "https://github.com:8443/x",
            "ftp://github.com/x",
        ] {
            assert!(!follows(bad), "{bad}");
        }
    }
}
