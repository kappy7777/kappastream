//! Kick chat connections.
//!
//! Kick's chat server refuses a websocket whose `Origin` is not its own site,
//! and a page cannot leave that header out, so the socket lives here. It
//! speaks the Centrifugo JSON protocol: one JSON object per line, `{}` as the
//! ping in both directions.
//!
//! This side only transports: the page gets every chat event as it arrived
//! and owns parsing and the reconnect policy, the way it does for Twitch.

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::webview::{PageLoadEvent, PageLoadPayload};
use tokio::time::{timeout, Instant};
use tokio_tungstenite::tungstenite::handshake::{client::generate_key, derive_accept_key};
use tokio_tungstenite::tungstenite::protocol::{Role, WebSocketConfig};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::WebSocketStream;

use crate::kick::{chat_grant, guest_token, is_uuid, KickClient};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// The server pings every 25 s. Two missed pings mean the connection died
/// without a close frame (suspend, a dropped NAT entry).
const SILENCE_LIMIT: Duration = Duration::from_secs(60);
/// The guest token lasts 45 minutes; a new one goes in before that.
const REFRESH_MARGIN: Duration = Duration::from_secs(120);
const MAX_MESSAGE_BYTES: usize = 1024 * 1024;

/// The events the page has a use for. The server also sends leaderboards and
/// goal progress many times a minute.
const EVENTS: &[&str] = &[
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

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ChatFrame {
    /// Connected and subscribed to the chatroom.
    Open,
    /// One chat event; `data` is its JSON text.
    Event { name: String, data: String },
    /// The connection ended and will not come back by itself.
    Closed { error: String },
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
    // Laravel class names: `App\Events\ChatMessageEvent`.
    let name = event["event"].as_str()?.rsplit('\\').next()?;
    if !EVENTS.contains(&name) {
        return None;
    }
    Some(Incoming::Event {
        name: name.to_string(),
        data: match &event["data"] {
            serde_json::Value::String(text) => text.clone(),
            other => other.to_string(),
        },
    })
}

/// The chatroom itself comes first: without it there is no chat, while the
/// others only add gifted subscriptions and Kicks.
fn topics(channel_id: u64, chatroom_id: u64) -> [String; 4] {
    [
        format!("chatrooms.{chatroom_id}.v2"),
        format!("chatroom_{chatroom_id}"),
        format!("channel.{channel_id}"),
        format!("channel_{channel_id}"),
    ]
}

const CONNECT_ID: u64 = 1;
const CHATROOM_ID: u64 = 2;

type Socket = WebSocketStream<reqwest::Upgraded>;

async fn open_socket(client: &reqwest::Client, endpoint: url::Url) -> Result<Socket, String> {
    let key = generate_key();
    let response = client
        .get(endpoint)
        .header("connection", "Upgrade")
        .header("upgrade", "websocket")
        .header("sec-websocket-version", "13")
        .header("sec-websocket-key", &key)
        .send()
        .await
        .map_err(|error| format!("chat: {}", error.without_url()))?;
    if response.status() != reqwest::StatusCode::SWITCHING_PROTOCOLS {
        return Err(format!("chat: HTTP {}", response.status().as_u16()));
    }
    let accepted = response
        .headers()
        .get("sec-websocket-accept")
        .is_some_and(|value| value.as_bytes() == derive_accept_key(key.as_bytes()).as_bytes());
    if !accepted {
        return Err("chat: not a websocket".to_string());
    }
    let upgraded = response
        .upgrade()
        .await
        .map_err(|error| format!("chat: {}", error.without_url()))?;
    let config = WebSocketConfig::default()
        .max_message_size(Some(MAX_MESSAGE_BYTES))
        .max_frame_size(Some(MAX_MESSAGE_BYTES));
    Ok(WebSocketStream::from_raw_socket(upgraded, Role::Client, Some(config)).await)
}

async fn send(socket: &mut Socket, value: serde_json::Value) -> Result<(), String> {
    socket
        .send(Message::text(value.to_string()))
        .await
        .map_err(|error| format!("chat: {error}"))
}

/// The next protocol messages, or an error once the connection is unusable.
async fn receive(socket: &mut Socket) -> Result<Vec<Incoming>, String> {
    loop {
        let message = timeout(SILENCE_LIMIT, socket.next())
            .await
            .map_err(|_| "chat: no answer from the server".to_string())?
            .ok_or_else(|| "chat: connection closed".to_string())?
            .map_err(|error| format!("chat: {error}"))?;
        match message {
            Message::Text(text) => return Ok(parse_message(&text)),
            Message::Close(_) => return Err("chat: connection closed".to_string()),
            _ => {}
        }
    }
}

/// Run one connection until it ends. Only ever returns the reason it ended.
async fn run(
    client: &KickClient,
    channel_id: u64,
    chatroom_id: u64,
    client_id: &str,
    emit: impl Fn(ChatFrame) -> bool,
) -> String {
    match run_inner(client, channel_id, chatroom_id, client_id, emit).await {
        Ok(()) => "chat: the page is gone".to_string(),
        Err(error) => error,
    }
}

async fn run_inner(
    client: &KickClient,
    channel_id: u64,
    chatroom_id: u64,
    client_id: &str,
    emit: impl Fn(ChatFrame) -> bool,
) -> Result<(), String> {
    let mut socket = timeout(CONNECT_TIMEOUT, async {
        let grant = chat_grant(&client.api, channel_id, client_id).await?;
        let mut socket = open_socket(&client.socket, grant.endpoint).await?;
        send(
            &mut socket,
            serde_json::json!({ "id": CONNECT_ID, "connect": { "token": grant.token, "name": "js" } }),
        )
        .await?;
        for (id, topic) in (CHATROOM_ID..).zip(topics(channel_id, chatroom_id)) {
            send(
                &mut socket,
                serde_json::json!({ "id": id, "subscribe": { "channel": topic } }),
            )
            .await?;
        }
        Ok::<_, String>(socket)
    })
    .await
    .map_err(|_| "chat: connecting took too long".to_string())??;

    let mut next_id = 100;
    let mut refresh_at: Option<Instant> = None;
    loop {
        // Checked between messages: the server's pings make that at least
        // every 25 s, well inside the margin.
        if refresh_at.is_some_and(|at| Instant::now() >= at) {
            refresh_at = None;
            let token = guest_token(&client.api, client_id).await?;
            next_id += 1;
            send(
                &mut socket,
                serde_json::json!({ "id": next_id, "refresh": { "token": token } }),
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
                    match (id, error) {
                        (CONNECT_ID | CHATROOM_ID, Some(error)) => {
                            return Err(format!("chat: {error}"));
                        }
                        (CHATROOM_ID, None) => ChatFrame::Open,
                        _ => continue,
                    }
                }
                Incoming::Event { name, data } => ChatFrame::Event { name, data },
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

/// Keyed by webview label and the page's own number for the connection.
type Sessions = HashMap<(String, u32), tauri::async_runtime::JoinHandle<()>>;

fn sessions() -> MutexGuard<'static, Sessions> {
    static SESSIONS: OnceLock<Mutex<Sessions>> = OnceLock::new();
    SESSIONS
        .get_or_init(Mutex::default)
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
}

/// More than the grid, the merged chats and a reconnect overlap can need.
const MAX_SESSIONS: usize = 16;

/// Open a chat connection. Everything that happens to it arrives on
/// `on_frame`; a connection that could not be opened ends with `closed` too.
#[tauri::command]
pub async fn kick_chat_open(
    webview: tauri::Webview,
    client: tauri::State<'_, KickClient>,
    session: u32,
    client_id: String,
    channel_id: u64,
    chatroom_id: u64,
    on_frame: Channel<ChatFrame>,
) -> Result<(), String> {
    if !is_uuid(&client_id) {
        return Err("invalid client id".to_string());
    }
    let key = (webview.label().to_string(), session);
    let client = client.inner().clone();
    let mut sessions = sessions();
    sessions.retain(|_, task| !task.inner().is_finished());
    if let Some(previous) = sessions.remove(&key) {
        previous.abort();
    }
    if sessions.len() >= MAX_SESSIONS {
        return Err("too many chat connections".to_string());
    }
    let task = tauri::async_runtime::spawn(async move {
        let emit = |frame| on_frame.send(frame).is_ok();
        let error = run(&client, channel_id, chatroom_id, &client_id, emit).await;
        let _ = on_frame.send(ChatFrame::Closed { error });
    });
    sessions.insert(key, task);
    Ok(())
}

#[tauri::command]
pub fn kick_chat_close(webview: tauri::Webview, session: u32) {
    if let Some(task) = sessions().remove(&(webview.label().to_string(), session)) {
        task.abort();
    }
}

/// A reloaded page cannot close the connections of the one before it.
pub fn on_page_load(webview: &tauri::Webview, payload: &PageLoadPayload) {
    if payload.event() == PageLoadEvent::Started {
        close_all(webview.label());
    }
}

pub fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if matches!(event, tauri::WindowEvent::Destroyed) {
        close_all(window.label());
    }
}

fn close_all(label: &str) {
    sessions().retain(|(owner, _), task| {
        if owner == label {
            task.abort();
        }
        owner != label
    });
}

#[cfg(test)]
mod tests {
    use super::*;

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
    fn event_names_without_a_class_path_work_and_unused_ones_are_dropped() {
        let event = |name: &str| {
            format!(
                r#"{{"push":{{"channel":"channel_7","pub":{{"data":{{"event":"{name}","data":{{"a":1}}}}}}}}}}"#
            )
        };
        assert_eq!(
            parse_message(&event("KicksGifted")),
            vec![Incoming::Event {
                name: "KicksGifted".to_string(),
                data: r#"{"a":1}"#.to_string()
            }]
        );
        assert_eq!(parse_message(&event("KicksLeaderboardUpdated")), vec![]);
    }

    #[test]
    fn garbage_is_ignored() {
        for text in ["", "\n", "not json", "[]", "3", r#"{"push":{}}"#] {
            assert_eq!(parse_message(text), vec![], "{text}");
        }
    }

    #[test]
    fn the_chatroom_is_the_first_topic() {
        assert_eq!(topics(5, 7)[0], "chatrooms.7.v2");
    }
}
