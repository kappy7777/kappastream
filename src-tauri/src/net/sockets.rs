//! Websockets: how one is opened, and the table of those that are open.
//!
//! A connection belongs to the window that asked for it, under a number the
//! window made up. It ends with the window, with a reload of its page, or when
//! the page closes it. Reconnecting is the page's decision.

use std::collections::HashMap;
use std::future::Future;
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::Duration;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::webview::{PageLoadEvent, PageLoadPayload};
use tokio_tungstenite::tungstenite::handshake::{client::generate_key, derive_accept_key};
use tokio_tungstenite::tungstenite::protocol::{Role, WebSocketConfig};
use tokio_tungstenite::WebSocketStream;

use super::client;

pub(super) const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_MESSAGE_BYTES: usize = 1024 * 1024;

pub(super) type Socket = WebSocketStream<reqwest::Upgraded>;

/// What a page hears of its connection.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Frame {
    /// Connected. `refused` names the topics the server turned down (Kick).
    Open { refused: Vec<String> },
    /// One event; `data` is its JSON text (Kick).
    Event {
        topic: String,
        name: String,
        data: String,
    },
    /// One or more lines of chat (Twitch).
    Lines { text: String },
    /// The connection ended and will not come back by itself.
    Closed { error: String },
}

/// Open a websocket. `address` is its `wss:` address, spelled `https:`.
pub(super) async fn open(address: url::Url) -> Result<Socket, String> {
    let key = generate_key();
    let response = client::sockets()
        .get(address)
        .header("connection", "Upgrade")
        .header("upgrade", "websocket")
        .header("sec-websocket-version", "13")
        .header("sec-websocket-key", &key)
        .send()
        .await
        .map_err(|error| error.without_url().to_string())?;
    if response.status() != reqwest::StatusCode::SWITCHING_PROTOCOLS {
        return Err(format!("HTTP {}", response.status().as_u16()));
    }
    let accepted = response
        .headers()
        .get("sec-websocket-accept")
        .is_some_and(|value| value.as_bytes() == derive_accept_key(key.as_bytes()).as_bytes());
    if !accepted {
        return Err("not a websocket".to_string());
    }
    let upgraded = response
        .upgrade()
        .await
        .map_err(|error| error.without_url().to_string())?;
    let config = WebSocketConfig::default()
        .max_message_size(Some(MAX_MESSAGE_BYTES))
        .max_frame_size(Some(MAX_MESSAGE_BYTES));
    Ok(WebSocketStream::from_raw_socket(upgraded, Role::Client, Some(config)).await)
}

/// Keyed by webview label and the page's own number for the connection.
type Sessions = HashMap<(String, u32), tauri::async_runtime::JoinHandle<()>>;

fn sessions() -> MutexGuard<'static, Sessions> {
    static SESSIONS: OnceLock<Mutex<Sessions>> = OnceLock::new();
    SESSIONS
        .get_or_init(Mutex::default)
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
}

/// More than the favorites, the grid, the merged chats and a reconnect overlap
/// can need.
const MAX_SESSIONS: usize = 32;

/// Keep a connection that runs until it yields the reason it ended. Everything
/// that happens to it arrives on `on_frame`; one that could not be opened ends
/// with `closed` too.
pub(super) fn keep<F, R>(
    webview: &tauri::Webview,
    session: u32,
    on_frame: Channel<Frame>,
    run: F,
) -> Result<(), String>
where
    F: FnOnce(Channel<Frame>) -> R + Send + 'static,
    R: Future<Output = String> + Send,
{
    let key = (webview.label().to_string(), session);
    let mut sessions = sessions();
    sessions.retain(|_, task| !task.inner().is_finished());
    if let Some(previous) = sessions.remove(&key) {
        previous.abort();
    }
    if sessions.len() >= MAX_SESSIONS {
        return Err("too many connections".to_string());
    }
    let task = tauri::async_runtime::spawn(async move {
        let error = run(on_frame.clone()).await;
        let _ = on_frame.send(Frame::Closed { error });
    });
    sessions.insert(key, task);
    Ok(())
}

#[tauri::command]
pub fn socket_close(webview: tauri::Webview, session: u32) {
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

pub(super) fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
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
