//! Connections to Kick's realtime server: one per open chat, and one for every
//! 128 favorites that reports when they go live or offline.
//!
//! The server refuses a websocket whose `Origin` is not Kick's own site, and a
//! page cannot leave that header out, so the socket lives here. It speaks the
//! Centrifugo JSON protocol: one JSON object per line, `{}` as the ping in both
//! directions.
//!
//! This side only transports: the page gets every event as it arrived and owns
//! parsing and the reconnect policy, the way it does for Twitch.

use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use tauri::ipc::Channel;
use tokio::time::{timeout, Instant};
use tokio_tungstenite::tungstenite::Message;

use super::kick::{guest_token, realtime_grant};
use super::sockets::{self, Frame, Socket, CONNECT_TIMEOUT};

/// The server pings every 25 s. Two missed pings mean the connection died
/// without a close frame (suspend, a dropped NAT entry).
const SILENCE_LIMIT: Duration = Duration::from_secs(60);
/// The guest token lasts 45 minutes; a new one goes in before that.
const REFRESH_MARGIN: Duration = Duration::from_secs(120);

/// What to listen to on one connection.
struct Plan {
    topics: Vec<String>,
    /// How many of the topics, counted from the first, the connection is
    /// pointless without.
    required: usize,
    /// The events the page has a use for. The server also sends leaderboards
    /// and goal progress many times a minute.
    events: &'static [&'static str],
}

const CHAT_EVENTS: &[&str] = &[
    "ChatMessageEvent",
    "MessageDeletedEvent",
    "UserBannedEvent",
    "ChatroomClearEvent",
    "ChatroomUpdatedEvent",
    "SubscriptionEvent",
    "GiftedSubscriptionsEvent",
    "StreamHostEvent",
    "KicksGifted",
];

const LIVE_EVENTS: &[&str] = &["StreamerIsLive", "StopStreamBroadcast", "LivestreamUpdated"];

/// The server's limit of subscriptions per connection.
const MAX_TOPICS: usize = 128;

impl Plan {
    /// The chatroom itself comes first: without it there is no chat, while the
    /// others only add gifted subscriptions and Kicks.
    fn chat(channel_id: u64, chatroom_id: u64) -> Self {
        Self {
            topics: vec![
                format!("chatrooms.{chatroom_id}.v2"),
                format!("chatroom_{chatroom_id}"),
                format!("channel.{channel_id}"),
                format!("channel_{channel_id}"),
            ],
            required: 1,
            events: CHAT_EVENTS,
        }
    }

    /// `None` for more channels than one connection takes, or none at all.
    fn live(channel_ids: &[u64]) -> Option<Self> {
        (1..=MAX_TOPICS).contains(&channel_ids.len()).then(|| Self {
            topics: channel_ids
                .iter()
                .map(|id| format!("channel.{id}"))
                .collect(),
            required: 0,
            events: LIVE_EVENTS,
        })
    }
}

// ---------------------------------------------------------------------------
// Protocol
// ---------------------------------------------------------------------------

#[derive(Debug, PartialEq)]
enum Incoming {
    Ping,
    /// The answer to one of our commands.
    Reply {
        id: u64,
        error: Option<String>,
        /// Seconds the token stays valid, on connect and refresh replies.
        ttl: Option<u64>,
    },
    Event {
        topic: String,
        name: String,
        data: String,
    },
}

/// Read one websocket message. Lines of no interest are dropped.
fn parse_message(text: &str) -> Vec<Incoming> {
    text.lines().filter_map(parse_line).collect()
}

fn parse_line(line: &str) -> Option<Incoming> {
    let line = line.trim();
    if line.is_empty() {
        return None;
    }
    let value: serde_json::Value = serde_json::from_str(line).ok()?;
    let object = value.as_object()?;
    if object.is_empty() {
        return Some(Incoming::Ping);
    }
    if let Some(id) = value["id"].as_u64() {
        let error = value["error"].as_object().map(|error| {
            error
                .get("message")
                .and_then(|m| m.as_str())
                .unwrap_or("refused")
                .to_string()
        });
        let ttl = value["connect"]["ttl"]
            .as_u64()
            .or_else(|| value["refresh"]["ttl"].as_u64());
        return Some(Incoming::Reply { id, error, ttl });
    }
    let event = &value["push"]["pub"]["data"];
    Some(Incoming::Event {
        topic: value["push"]["channel"].as_str()?.to_string(),
        // Laravel class names: `App\Events\ChatMessageEvent`.
        name: event["event"].as_str()?.rsplit('\\').next()?.to_string(),
        data: match &event["data"] {
            serde_json::Value::String(text) => text.clone(),
            other => other.to_string(),
        },
    })
}

const CONNECT_ID: u64 = 1;
/// The first subscription; the others follow in order.
const FIRST_TOPIC_ID: u64 = 2;
const FIRST_REFRESH_ID: u64 = 1_000;

/// Collects the answers to the subscriptions.
struct Subscriptions {
    waiting: usize,
    refused: Vec<String>,
}

impl Subscriptions {
    fn new(plan: &Plan) -> Self {
        Self {
            waiting: plan.topics.len(),
            refused: Vec::new(),
        }
    }

    /// Note one answer. Yields the refused topics once the last one is in, and
    /// an error when nothing useful is left to listen to.
    fn answer(
        &mut self,
        plan: &Plan,
        id: u64,
        error: Option<String>,
    ) -> Result<Option<Vec<String>>, String> {
        let Some(index) = id
            .checked_sub(FIRST_TOPIC_ID)
            .and_then(|i| usize::try_from(i).ok())
            .filter(|&i| i < plan.topics.len())
        else {
            return Ok(None);
        };
        self.waiting = self.waiting.saturating_sub(1);
        if let Some(error) = error {
            self.refused.push(plan.topics[index].clone());
            if index < plan.required || self.refused.len() == plan.topics.len() {
                return Err(error);
            }
        }
        Ok((self.waiting == 0).then(|| std::mem::take(&mut self.refused)))
    }
}

async fn send(socket: &mut Socket, value: serde_json::Value) -> Result<(), String> {
    socket
        .send(Message::text(value.to_string()))
        .await
        .map_err(|error| format!("kick realtime: {error}"))
}

/// The next protocol messages, or an error once the connection is unusable.
async fn receive(socket: &mut Socket) -> Result<Vec<Incoming>, String> {
    loop {
        let message = timeout(SILENCE_LIMIT, socket.next())
            .await
            .map_err(|_| "kick realtime: no answer from the server".to_string())?
            .ok_or_else(|| "kick realtime: connection closed".to_string())?
            .map_err(|error| format!("kick realtime: {error}"))?;
        match message {
            Message::Text(text) => return Ok(parse_message(&text)),
            Message::Close(_) => return Err("kick realtime: connection closed".to_string()),
            _ => {}
        }
    }
}

/// Run one connection until it ends. Only ever returns the reason it ended.
async fn run(plan: Plan, client_id: &str, emit: impl Fn(Frame) -> bool) -> String {
    match run_inner(plan, client_id, emit).await {
        Ok(()) => "kick realtime: the page is gone".to_string(),
        Err(error) => error,
    }
}

async fn run_inner(
    plan: Plan,
    client_id: &str,
    emit: impl Fn(Frame) -> bool,
) -> Result<(), String> {
    let mut socket = timeout(CONNECT_TIMEOUT, async {
        let grant = realtime_grant(client_id).await?;
        let mut socket = sockets::open(grant.endpoint)
            .await
            .map_err(|error| format!("kick realtime: {error}"))?;
        send(
            &mut socket,
            serde_json::json!({ "id": CONNECT_ID, "connect": { "token": grant.token, "name": "js" } }),
        )
        .await?;
        for (id, topic) in (FIRST_TOPIC_ID..).zip(&plan.topics) {
            send(
                &mut socket,
                serde_json::json!({ "id": id, "subscribe": { "channel": topic } }),
            )
            .await?;
        }
        Ok::<_, String>(socket)
    })
    .await
    .map_err(|_| "kick realtime: connecting took too long".to_string())??;

    let mut subscriptions = Subscriptions::new(&plan);
    let mut refresh_id = FIRST_REFRESH_ID;
    let mut refresh_at: Option<Instant> = None;
    let answers_due = Instant::now() + CONNECT_TIMEOUT;
    loop {
        if subscriptions.waiting > 0 && Instant::now() >= answers_due {
            return Err("kick realtime: subscribing took too long".to_string());
        }
        // Checked between messages: the server's pings make that at least
        // every 25 s, well inside the margin.
        if refresh_at.is_some_and(|at| Instant::now() >= at) {
            refresh_at = None;
            let token = guest_token(client_id).await?;
            refresh_id += 1;
            send(
                &mut socket,
                serde_json::json!({ "id": refresh_id, "refresh": { "token": token } }),
            )
            .await?;
        }
        for incoming in receive(&mut socket).await? {
            let frame = match incoming {
                Incoming::Ping => {
                    send(&mut socket, serde_json::json!({})).await?;
                    continue;
                }
                Incoming::Reply { id, error, ttl } => {
                    if let Some(ttl) = ttl {
                        let ttl = Duration::from_secs(ttl);
                        refresh_at = Some(Instant::now() + ttl.saturating_sub(REFRESH_MARGIN));
                    }
                    if let (CONNECT_ID, Some(error)) = (id, &error) {
                        return Err(format!("kick realtime: {error}"));
                    }
                    match subscriptions.answer(&plan, id, error) {
                        Ok(Some(refused)) => Frame::Open { refused },
                        Ok(None) => continue,
                        Err(error) => return Err(format!("kick realtime: {error}")),
                    }
                }
                Incoming::Event { topic, name, data } => {
                    if !plan.events.contains(&name.as_str()) {
                        continue;
                    }
                    Frame::Event { topic, name, data }
                }
            };
            if !emit(frame) {
                return Ok(());
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/// Kick wants every client to name itself. A lasting name would tie the visits
/// together, so each connection makes one up (a random UUID).
fn client_id() -> String {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).expect("random bytes from the system");
    bytes[6] = bytes[6] & 0x0f | 0x40;
    bytes[8] = bytes[8] & 0x3f | 0x80;
    let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    format!(
        "{}-{}-{}-{}-{}",
        &hex[..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..]
    )
}

fn open(
    webview: &tauri::Webview,
    session: u32,
    plan: Plan,
    on_frame: Channel<Frame>,
) -> Result<(), String> {
    sockets::keep(webview, session, on_frame, |frames| async move {
        run(plan, &client_id(), |frame| frames.send(frame).is_ok()).await
    })
}

/// Listen to one channel's chat.
#[tauri::command]
pub async fn kick_chat_open(
    webview: tauri::Webview,
    session: u32,
    channel_id: u64,
    chatroom_id: u64,
    on_frame: Channel<Frame>,
) -> Result<(), String> {
    let plan = Plan::chat(channel_id, chatroom_id);
    open(&webview, session, plan, on_frame)
}

/// Listen for up to 128 channels going live or offline.
#[tauri::command]
pub async fn kick_live_open(
    webview: tauri::Webview,
    session: u32,
    channel_ids: Vec<u64>,
    on_frame: Channel<Frame>,
) -> Result<(), String> {
    let plan = Plan::live(&channel_ids).ok_or("invalid number of channels")?;
    open(&webview, session, plan, on_frame)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_connection_has_a_name_of_its_own() {
        let (a, b) = (client_id(), client_id());
        assert!(crate::net::kick::is_uuid(&a) && a.as_bytes()[14] == b'4');
        assert_ne!(a, b);
    }

    #[test]
    fn an_empty_object_is_a_ping() {
        assert_eq!(parse_message("{}"), vec![Incoming::Ping]);
    }

    #[test]
    fn one_message_can_carry_several_lines() {
        let text = concat!(
            r#"{"id":1,"connect":{"client":"c","expires":true,"ttl":2700,"ping":25,"pong":true}}"#,
            "\n",
            r#"{"id":2,"subscribe":{}}"#,
            "\n\n",
            r#"{"push":{"channel":"chatrooms.7.v2","pub":{"data":{"event":"App\\Events\\ChatMessageEvent","data":"{\"id\":\"m1\"}"}}}}"#,
        );
        assert_eq!(
            parse_message(text),
            vec![
                Incoming::Reply {
                    id: 1,
                    error: None,
                    ttl: Some(2700)
                },
                Incoming::Reply {
                    id: 2,
                    error: None,
                    ttl: None
                },
                Incoming::Event {
                    topic: "chatrooms.7.v2".to_string(),
                    name: "ChatMessageEvent".to_string(),
                    data: r#"{"id":"m1"}"#.to_string()
                },
            ]
        );
    }

    #[test]
    fn errors_are_kept() {
        assert_eq!(
            parse_message(r#"{"id":2,"error":{"code":103,"message":"permission denied"}}"#),
            vec![Incoming::Reply {
                id: 2,
                error: Some("permission denied".to_string()),
                ttl: None
            }]
        );
    }

    #[test]
    fn event_names_without_a_class_path_work() {
        assert_eq!(
            parse_message(
                r#"{"push":{"channel":"channel_7","pub":{"data":{"event":"KicksGifted","data":{"a":1}}}}}"#
            ),
            vec![Incoming::Event {
                topic: "channel_7".to_string(),
                name: "KicksGifted".to_string(),
                data: r#"{"a":1}"#.to_string()
            }]
        );
    }

    #[test]
    fn garbage_is_ignored() {
        for text in ["", "\n", "not json", "[]", "3", r#"{"push":{}}"#] {
            assert_eq!(parse_message(text), vec![], "{text}");
        }
    }

    #[test]
    fn a_live_plan_takes_what_one_connection_holds() {
        assert!(Plan::live(&[]).is_none());
        assert!(Plan::live(&[1; MAX_TOPICS + 1]).is_none());
        assert_eq!(Plan::live(&[5, 7]).unwrap().topics[1], "channel.7");
    }

    fn refused() -> Option<String> {
        Some("limit exceeded".to_string())
    }

    #[test]
    fn chat_opens_without_the_extra_topics_but_not_without_the_chatroom() {
        let plan = Plan::chat(5, 7);
        assert_eq!(plan.topics[0], "chatrooms.7.v2");
        let mut answers = Subscriptions::new(&plan);
        assert_eq!(answers.answer(&plan, 2, None), Ok(None));
        assert_eq!(answers.answer(&plan, 3, refused()), Ok(None));
        assert_eq!(answers.answer(&plan, 4, None), Ok(None));
        assert_eq!(
            answers.answer(&plan, 5, None),
            Ok(Some(vec!["chatroom_7".to_string()]))
        );
        assert!(Subscriptions::new(&plan)
            .answer(&plan, 2, refused())
            .is_err());
    }

    #[test]
    fn live_opens_with_whatever_was_accepted() {
        let plan = Plan::live(&[5, 7]).unwrap();
        let mut answers = Subscriptions::new(&plan);
        assert_eq!(answers.answer(&plan, 2, refused()), Ok(None));
        // The answer to a token refresh is none of its business.
        assert_eq!(answers.answer(&plan, FIRST_REFRESH_ID + 1, None), Ok(None));
        assert_eq!(
            answers.answer(&plan, 3, None),
            Ok(Some(vec!["channel.5".to_string()]))
        );
        let mut none = Subscriptions::new(&plan);
        assert_eq!(none.answer(&plan, 2, refused()), Ok(None));
        assert!(none.answer(&plan, 3, refused()).is_err());
    }
}
