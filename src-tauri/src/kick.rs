//! Kick data transport: a fixed set of read-only, anonymous requests to the
//! JSON API behind kick.com.
//!
//! The webview names a route and its parameters, never a URL. Every parameter
//! is validated here and every URL is assembled here, so the page cannot turn
//! these commands into a general-purpose fetcher. No cookie, login or API key
//! is involved.

use std::time::Duration;

use futures_util::StreamExt;
use serde::Deserialize;

use crate::resolve::parse_media_url;

const MIN_TIMEOUT_MS: u64 = 1_000;
const MAX_TIMEOUT_MS: u64 = 15_000;
/// The search route answers with every matching category next to the channels
/// and reaches ~400 KB; everything else stays far below that.
const MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;

/// Marks a channel, video or clip id as Kick's. Twitch logins, video ids and
/// clip slugs cannot contain a colon, so the two id spaces never meet.
const KEY_PREFIX: &str = "kick:";

#[derive(Clone)]
pub struct KickClient {
    /// Everything but the realtime socket. Kick answers 403 to a browser
    /// User-Agent on HTTP/1.1, so this one negotiates HTTP/2.
    pub(crate) api: reqwest::Client,
    /// The websocket upgrade only exists in HTTP/1.1.
    pub(crate) socket: reqwest::Client,
}

impl KickClient {
    pub fn new() -> Result<Self, reqwest::Error> {
        // The same browser identity as the Twitch transport, for the same
        // reason (see gql::USER_AGENT). Neither client keeps cookies.
        let builder = || {
            reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .user_agent(crate::gql::USER_AGENT)
                .connect_timeout(Duration::from_secs(10))
        };
        Ok(Self {
            // All requests share one connection, so a dead one (suspend, a
            // dropped NAT entry) has to be noticed before they pile up on it.
            api: builder()
                .http2_keep_alive_interval(Duration::from_secs(20))
                .http2_keep_alive_timeout(Duration::from_secs(5))
                .build()?,
            socket: builder().http1_only().build()?,
        })
    }
}

// ---------------------------------------------------------------------------
// Ids
// ---------------------------------------------------------------------------

/// A channel slug: kick.com lowercases the username and writes `-` for `_`,
/// though older channels keep the underscore.
pub(crate) fn is_slug_valid(slug: &str) -> bool {
    (1..=40).contains(&slug.len())
        && slug
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'-')
}

pub(crate) fn is_uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, b)| match i {
            8 | 13 | 18 | 23 => b == b'-',
            _ => b.is_ascii_hexdigit(),
        })
}

fn is_clip_id_valid(id: &str) -> bool {
    id.strip_prefix("clip_").is_some_and(|rest| {
        (1..=40).contains(&rest.len()) && rest.bytes().all(|b| b.is_ascii_alphanumeric())
    })
}

/// `kick:<slug>` → the slug. `None` for a Twitch name or a malformed key.
pub(crate) fn channel_slug(key: &str) -> Option<&str> {
    key.strip_prefix(KEY_PREFIX).filter(|s| is_slug_valid(s))
}

/// Whether an id claims to be Kick's, well-formed or not. Callers branch on
/// this first so a malformed Kick id is refused instead of being read as a
/// Twitch one.
pub(crate) fn is_kick_key(key: &str) -> bool {
    key.starts_with(KEY_PREFIX)
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct VideoRef<'a> {
    pub channel_id: u64,
    pub uuid: &'a str,
}

/// `kick:<channel id>/<uuid>` → its parts.
pub(crate) fn video_ref(key: &str) -> Option<VideoRef<'_>> {
    let (channel, uuid) = key.strip_prefix(KEY_PREFIX)?.split_once('/')?;
    if !is_uuid(uuid) || !channel.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let channel_id = channel.parse().ok().filter(|&id| id > 0)?;
    Some(VideoRef { channel_id, uuid })
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct ClipRef<'a> {
    pub slug: &'a str,
    pub id: &'a str,
}

/// `kick:<slug>/<clip id>` → its parts.
pub(crate) fn clip_ref(key: &str) -> Option<ClipRef<'_>> {
    let (slug, id) = key.strip_prefix(KEY_PREFIX)?.split_once('/')?;
    (is_slug_valid(slug) && is_clip_id_valid(id)).then_some(ClipRef { slug, id })
}

// ---------------------------------------------------------------------------
// Hosts
// ---------------------------------------------------------------------------

/// Kick broadcasts through Amazon IVS. As with CloudFront for Twitch, the
/// domain names the service and not its customer; the point of the check is
/// to keep everything outside it out.
pub(crate) fn is_live_media_host(host: &str) -> bool {
    host.ends_with(".live-video.net")
}

pub(crate) fn is_stored_media_host(host: &str) -> bool {
    host == "stream.kick.com" || host == "clips.kick.com"
}

/// Where profile pictures live.
#[cfg(mpv_engine)]
pub(crate) fn is_avatar_host(host: &str) -> bool {
    host == "files.kick.com"
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ClipSort {
    View,
    Date,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ClipPeriod {
    All,
    Week,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "route",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum KickRequest {
    /// Channel, owner, chatroom and the running broadcast, if any.
    Channel {
        slug: String,
    },
    /// Chat modes and the pinned message.
    Chatroom {
        slug: String,
    },
    /// Emotes of the channel plus Kick's global sets.
    Emotes {
        slug: String,
    },
    /// Past broadcasts, newest first; the running one leads the list.
    Videos {
        channel_id: u64,
    },
    /// One past broadcast, including its playlist address.
    Video {
        channel_id: u64,
        uuid: String,
    },
    Clips {
        slug: String,
        sort: ClipSort,
        period: ClipPeriod,
        cursor: Option<String>,
    },
    Clip {
        id: String,
    },
    /// Live channels by viewers, optionally of one category. `after` is the
    /// cursor the previous page ended with.
    Livestreams {
        limit: u8,
        category_id: Option<u64>,
        after: Option<String>,
    },
    /// Categories by viewers, 32 a page.
    Categories {
        page: u8,
    },
    Search {
        query: String,
    },
    /// Chat of a past moment: the five seconds from `start_time` on.
    Messages {
        channel_id: u64,
        /// Unix seconds.
        start_time: i64,
    },
    /// Viewer counts of running broadcasts, ten at a time.
    Viewers {
        livestream_ids: Vec<u64>,
    },
}

const SITE: &str = "https://kick.com";
const WEB: &str = "https://web.kick.com";

fn url_with(base: String, query: &[(&str, &str)]) -> Option<url::Url> {
    let mut url = url::Url::parse(&base).ok()?;
    if !query.is_empty() {
        url.query_pairs_mut().extend_pairs(query);
    }
    Some(url)
}

impl KickRequest {
    /// The request URL, or `None` when a parameter is malformed.
    fn url(&self) -> Option<url::Url> {
        let slug_ok = |slug: &str| is_slug_valid(slug).then_some(());
        match self {
            Self::Channel { slug } => {
                slug_ok(slug)?;
                url_with(format!("{SITE}/api/v2/channels/{slug}"), &[])
            }
            Self::Chatroom { slug } => {
                slug_ok(slug)?;
                url_with(format!("{SITE}/api/v2/channels/{slug}/chatroom"), &[])
            }
            Self::Emotes { slug } => {
                slug_ok(slug)?;
                url_with(format!("{SITE}/emotes/{slug}"), &[])
            }
            Self::Videos { channel_id } => {
                url_with(format!("{WEB}/api/v1/channels/{channel_id}/videos"), &[])
            }
            Self::Video { channel_id, uuid } => {
                is_uuid(uuid).then_some(())?;
                url_with(
                    format!("{WEB}/api/v1/channels/{channel_id}/videos/{uuid}"),
                    &[],
                )
            }
            Self::Clips {
                slug,
                sort,
                period,
                cursor,
            } => {
                slug_ok(slug)?;
                let mut query = vec![
                    (
                        "sort",
                        match sort {
                            ClipSort::View => "view",
                            ClipSort::Date => "date",
                        },
                    ),
                    (
                        "time",
                        match period {
                            ClipPeriod::All => "all",
                            ClipPeriod::Week => "week",
                        },
                    ),
                ];
                if let Some(cursor) = cursor {
                    (cursor.len() <= 300).then_some(())?;
                    query.push(("cursor", cursor));
                }
                url_with(format!("{SITE}/api/v2/channels/{slug}/clips"), &query)
            }
            Self::Clip { id } => {
                is_clip_id_valid(id).then_some(())?;
                url_with(format!("{SITE}/api/v2/clips/{id}"), &[])
            }
            Self::Livestreams {
                limit,
                category_id,
                after,
            } => {
                let limit = (*limit).clamp(1, 100).to_string();
                let category = category_id.map(|id| id.to_string());
                let mut query = vec![("limit", limit.as_str()), ("sort", "viewer_count_desc")];
                if let Some(category) = &category {
                    query.push(("category_id", category));
                }
                if let Some(after) = after {
                    (after.len() <= 300).then_some(())?;
                    query.push(("after", after));
                }
                url_with(format!("{WEB}/api/v1/livestreams"), &query)
            }
            Self::Categories { page } => {
                let page = (*page).clamp(1, 10).to_string();
                url_with(
                    format!("{SITE}/api/v1/subcategories"),
                    &[("limit", "32"), ("page", &page)],
                )
            }
            Self::Search { query } => {
                let query = query.trim();
                (!query.is_empty() && query.chars().count() <= 100).then_some(())?;
                url_with(format!("{SITE}/api/search"), &[("searched_word", query)])
            }
            Self::Messages {
                channel_id,
                start_time,
            } => {
                let stamp = iso_utc(*start_time)?;
                url_with(
                    format!("{SITE}/api/v2/channels/{channel_id}/messages"),
                    &[("start_time", &stamp)],
                )
            }
            Self::Viewers { livestream_ids } => {
                (1..=10).contains(&livestream_ids.len()).then_some(())?;
                let ids: Vec<String> = livestream_ids.iter().map(u64::to_string).collect();
                let query: Vec<_> = ids.iter().map(|id| ("ids[]", id.as_str())).collect();
                url_with(format!("{SITE}/current-viewers"), &query)
            }
        }
    }
}

/// Unix seconds → `YYYY-MM-DDTHH:MM:SS.000Z`, the only form the chat history
/// route reads.
fn iso_utc(secs: i64) -> Option<String> {
    // 2020 to 2100: Kick did not exist before, and the bound keeps the year at
    // four digits.
    if !(1_577_836_800..4_102_444_800).contains(&secs) {
        return None;
    }
    let days = secs / 86_400;
    let rest = secs % 86_400;
    // Days since 1970-01-01 to a civil date, on a calendar whose years start
    // in March so that the leap day comes last.
    let z = days + 719_468;
    let era = z / 146_097;
    let day_of_era = z % 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let shifted_month = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * shifted_month + 2) / 5 + 1;
    let month = if shifted_month < 10 {
        shifted_month + 3
    } else {
        shifted_month - 9
    };
    let year = year_of_era + era * 400 + i64::from(month <= 2);
    Some(format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.000Z",
        rest / 3_600,
        rest % 3_600 / 60,
        rest % 60
    ))
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

/// Read a body without trusting its announced length.
pub(crate) async fn read_capped(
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
        let chunk = chunk.map_err(|error| format!("body: {error}"))?;
        if buf.len().saturating_add(chunk.len()) > limit {
            return Err("response too large".to_string());
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf)
}

async fn read_text(response: reqwest::Response) -> Result<String, String> {
    let body = read_capped(response, MAX_RESPONSE_BYTES).await?;
    String::from_utf8(body).map_err(|_| "response was not UTF-8".to_string())
}

async fn get(
    client: &reqwest::Client,
    request: &KickRequest,
    timeout: Duration,
) -> Result<String, String> {
    let url = request.url().ok_or_else(|| "invalid request".to_string())?;
    let response = client
        .get(url)
        .timeout(timeout)
        .header("accept", "application/json")
        .send()
        .await
        .map_err(|error| format!("request: {}", error.without_url()))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("HTTP {}", status.as_u16()));
    }
    read_text(response).await
}

/// One read-only request to Kick, answered with the raw JSON text.
#[tauri::command]
pub async fn kick_fetch(
    client: tauri::State<'_, KickClient>,
    request: KickRequest,
    timeout_ms: u64,
) -> Result<String, String> {
    let timeout = Duration::from_millis(timeout_ms.clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS));
    get(&client.api, &request, timeout).await
}

const LOOKUP_TIMEOUT: Duration = Duration::from_secs(12);

async fn lookup(
    client: &reqwest::Client,
    request: KickRequest,
) -> Result<serde_json::Value, String> {
    let text = get(client, &request, LOOKUP_TIMEOUT).await?;
    serde_json::from_str(&text).map_err(|_| "unexpected response".to_string())
}

/// A past broadcast's master playlist.
pub(crate) async fn video_master(
    client: &reqwest::Client,
    video: &VideoRef<'_>,
) -> Result<url::Url, String> {
    let body = lookup(
        client,
        KickRequest::Video {
            channel_id: video.channel_id,
            uuid: video.uuid.to_string(),
        },
    )
    .await?;
    body["data"]["recording_url"]
        .as_str()
        .and_then(|raw| parse_media_url(raw, is_stored_media_host))
        .ok_or_else(|| "This video is no longer available.".to_string())
}

/// A clip's media address (a playlist, or an MP4 for the oldest ones).
pub(crate) async fn clip_media(client: &reqwest::Client, id: &str) -> Result<url::Url, String> {
    let body = lookup(client, KickRequest::Clip { id: id.to_string() }).await?;
    body["clip"]["clip_url"]
        .as_str()
        .and_then(|raw| parse_media_url(raw, is_stored_media_host))
        .ok_or_else(|| "This clip is no longer available.".to_string())
}

// ---------------------------------------------------------------------------
// Realtime handshake
// ---------------------------------------------------------------------------

/// What a realtime connection needs: where to connect and a guest token.
pub(crate) struct RealtimeGrant {
    pub endpoint: url::Url,
    pub token: String,
}

/// The realtime socket is on Kick's own platform domain. The scheme is turned
/// into https for the upgrade request.
fn realtime_endpoint(raw: &str) -> Option<url::Url> {
    let https = format!("https://{}", raw.strip_prefix("wss://")?);
    parse_media_url(&https, |host| host.ends_with(".kick.com"))
}

async fn post(
    client: &reqwest::Client,
    url: String,
    body: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let response = client
        .post(url)
        .timeout(LOOKUP_TIMEOUT)
        .header("accept", "application/json")
        .header("content-type", "application/json")
        .body(body.to_string())
        .send()
        .await
        .map_err(|error| format!("request: {}", error.without_url()))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("HTTP {}", status.as_u16()));
    }
    let text = read_text(response).await?;
    serde_json::from_str(&text).map_err(|_| "unexpected response".to_string())
}

pub(crate) async fn guest_token(
    client: &reqwest::Client,
    client_id: &str,
) -> Result<String, String> {
    let body = post(
        client,
        format!("{WEB}/api/v1/realtime/auth/connection"),
        serde_json::json!({ "client_id": client_id }),
    )
    .await?;
    body["data"]["token"]
        .as_str()
        .or_else(|| body["token"].as_str())
        .map(str::to_string)
        .ok_or_else(|| "Kick returned no realtime token".to_string())
}

pub(crate) async fn realtime_grant(
    client: &reqwest::Client,
    client_id: &str,
) -> Result<RealtimeGrant, String> {
    let body = post(
        client,
        format!("{WEB}/api/v1/realtime/connection"),
        serde_json::json!({
            "client": { "id": client_id, "type": "web" },
            "capabilities": { "accepted_providers": [{ "provider": "centrifugo" }] },
        }),
    )
    .await?;
    let endpoint = body["data"]["connections"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|c| c["provider"] == "centrifugo")
        .find_map(|c| realtime_endpoint(c["credentials"]["url"].as_str()?))
        .ok_or_else(|| "Kick returned no realtime server".to_string())?;
    let token = guest_token(client, client_id).await?;
    Ok(RealtimeGrant { endpoint, token })
}

#[cfg(test)]
mod tests {
    use super::*;

    const UUID: &str = "01a28a1d-9fd8-79a0-a72c-17f505eb1dba";

    #[test]
    fn channel_keys_need_the_prefix_and_a_valid_slug() {
        assert_eq!(channel_slug("kick:some-channel"), Some("some-channel"));
        assert_eq!(channel_slug("kick:some_channel1"), Some("some_channel1"));
        for bad in [
            "somechannel",
            "kick:",
            "kick:Some",
            "kick:a/b",
            "kick:a b",
            "kick:../x",
            "kick:a?b",
        ] {
            assert_eq!(channel_slug(bad), None, "{bad}");
        }
        assert_eq!(channel_slug(&format!("kick:{}", "a".repeat(41))), None);
    }

    #[test]
    fn a_malformed_kick_id_still_counts_as_kick() {
        assert!(is_kick_key("kick:%%"));
        assert!(!is_kick_key("somechannel"));
    }

    #[test]
    fn video_keys_split_into_channel_id_and_uuid() {
        let key = format!("kick:62924790/{UUID}");
        let video = video_ref(&key).unwrap();
        assert_eq!((video.channel_id, video.uuid), (62_924_790, UUID));
        for bad in [
            "2612345678".to_string(),
            format!("kick:/{UUID}"),
            format!("kick:0/{UUID}"),
            format!("kick:+1/{UUID}"),
            format!("kick:1/{UUID}/x"),
            "kick:1/not-a-uuid".to_string(),
        ] {
            assert_eq!(video_ref(&bad), None, "{bad}");
        }
    }

    #[test]
    fn clip_keys_split_into_slug_and_id() {
        assert_eq!(
            clip_ref("kick:some-channel/clip_01M9V7V85D01FEMX7DFZ76JQV3"),
            Some(ClipRef {
                slug: "some-channel",
                id: "clip_01M9V7V85D01FEMX7DFZ76JQV3",
            })
        );
        for bad in [
            "QuietBraveLlama-pT4vXR2bWHn7fKqz",
            "kick:some-channel/01M9V7V85D",
            "kick:some-channel/clip_",
            "kick:some-channel/clip_a/../b",
            "kick:/clip_abc",
        ] {
            assert_eq!(clip_ref(bad), None, "{bad}");
        }
    }

    #[test]
    fn media_hosts_are_kicks_only() {
        assert!(is_live_media_host("abc.euc11.playlist.live-video.net"));
        assert!(!is_live_media_host("live-video.net"));
        assert!(!is_live_media_host("evillive-video.net"));
        assert!(is_stored_media_host("stream.kick.com"));
        assert!(is_stored_media_host("clips.kick.com"));
        assert!(!is_stored_media_host("kick.com"));
        assert!(!is_stored_media_host("x.stream.kick.com"));
    }

    fn url_of(request: &str) -> Option<String> {
        serde_json::from_str::<KickRequest>(request)
            .unwrap()
            .url()
            .map(String::from)
    }

    #[test]
    fn routes_build_their_urls() {
        for (request, url) in [
            (
                r#"{"route":"channel","slug":"some-channel"}"#,
                "https://kick.com/api/v2/channels/some-channel",
            ),
            (
                r#"{"route":"clips","slug":"a","sort":"view","period":"week"}"#,
                "https://kick.com/api/v2/channels/a/clips?sort=view&time=week",
            ),
            (
                r#"{"route":"livestreams","limit":200,"categoryId":15}"#,
                "https://web.kick.com/api/v1/livestreams?limit=100&sort=viewer_count_desc&category_id=15",
            ),
            (
                r#"{"route":"livestreams","limit":100,"after":"eyJvIjoxMDB9="}"#,
                "https://web.kick.com/api/v1/livestreams?limit=100&sort=viewer_count_desc&after=eyJvIjoxMDB9%3D",
            ),
            (
                r#"{"route":"search","query":" a&b=c "}"#,
                "https://kick.com/api/search?searched_word=a%26b%3Dc",
            ),
            (
                r#"{"route":"messages","channelId":7,"startTime":1797616889}"#,
                "https://kick.com/api/v2/channels/7/messages?start_time=2026-12-18T18%3A01%3A29.000Z",
            ),
            (
                r#"{"route":"viewers","livestreamIds":[7,8]}"#,
                "https://kick.com/current-viewers?ids%5B%5D=7&ids%5B%5D=8",
            ),
        ] {
            assert_eq!(url_of(request).as_deref(), Some(url));
        }
    }

    #[test]
    fn routes_refuse_malformed_parameters() {
        for request in [
            r#"{"route":"channel","slug":"../../x"}"#,
            r#"{"route":"emotes","slug":"A"}"#,
            r#"{"route":"video","channelId":1,"uuid":"x"}"#,
            r#"{"route":"clip","id":"clip_a/b"}"#,
            r#"{"route":"search","query":"   "}"#,
            r#"{"route":"messages","channelId":1,"startTime":0}"#,
            r#"{"route":"viewers","livestreamIds":[]}"#,
            r#"{"route":"viewers","livestreamIds":[1,2,3,4,5,6,7,8,9,10,11]}"#,
        ] {
            assert_eq!(url_of(request), None, "{request}");
        }
        assert!(serde_json::from_str::<KickRequest>(
            r#"{"route":"fetch","url":"https://example.com"}"#
        )
        .is_err());
    }

    #[test]
    fn iso_dates_cover_leap_days_and_year_ends() {
        for (secs, text) in [
            (1_582_934_400, "2020-02-29T00:00:00.000Z"),
            (1_582_977_600 + 43_200, "2020-03-01T00:00:00.000Z"),
            (1_798_761_599, "2026-12-31T23:59:59.000Z"),
            (1_798_761_600, "2027-01-01T00:00:00.000Z"),
        ] {
            assert_eq!(iso_utc(secs).as_deref(), Some(text));
        }
        assert_eq!(iso_utc(0), None);
    }

    #[test]
    fn the_realtime_server_must_be_kicks() {
        assert_eq!(
            realtime_endpoint("wss://realtime.us-east-1.platform.kick.com/connection/websocket")
                .map(String::from)
                .as_deref(),
            Some("https://realtime.us-east-1.platform.kick.com/connection/websocket")
        );
        for bad in [
            "ws://realtime.platform.kick.com/x",
            "wss://kick.com.example/x",
            "wss://evilkick.com/x",
            "wss://realtime.platform.kick.com:8443/x",
            "https://realtime.platform.kick.com/x",
        ] {
            assert_eq!(realtime_endpoint(bad), None, "{bad}");
        }
    }
}
