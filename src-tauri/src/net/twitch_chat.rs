//! One channel's chat on Twitch, read anonymously.
//!
//! The page names the channel and gets the lines as they arrive. What is sent
//! is decided here: there is no way to write into a chat or to log in.

use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use tauri::ipc::Channel;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::Message;

use super::sockets::{self, Frame, Socket, CONNECT_TIMEOUT};

const SERVER: &str = "https://irc-ws.chat.twitch.tv/";
/// Twitch pings about every five minutes, so a quiet connection may just as
/// well have died without a close frame (suspend, a dropped NAT entry). After
/// this long it is asked.
const SILENCE_LIMIT: Duration = Duration::from_secs(60);
const ANSWER_LIMIT: Duration = Duration::from_secs(10);

/// What an anonymous reader introduces itself as.
fn guest_name() -> String {
    let mut bytes = [0u8; 4];
    getrandom::fill(&mut bytes).expect("random bytes from the system");
    format!("justinfan{:06}", u32::from_le_bytes(bytes) % 1_000_000)
}

async fn say(socket: &mut Socket, line: String) -> Result<(), String> {
    socket
        .send(Message::text(line))
        .await
        .map_err(|error| error.to_string())
}

async fn join(channel: &str) -> Result<Socket, String> {
    let address = SERVER.parse().expect("a valid address");
    let mut socket = sockets::open(address).await?;
    for line in [
        "CAP REQ :twitch.tv/tags twitch.tv/commands".to_string(),
        format!("NICK {}", guest_name()),
        format!("JOIN #{channel}"),
    ] {
        say(&mut socket, line).await?;
    }
    Ok(socket)
}

/// The answer to a line, if it is a ping.
fn pong(line: &str) -> Option<String> {
    line.strip_prefix("PING ")
        .map(|token| format!("PONG {}", token.trim_end()))
}

/// The next text, or an error once the connection is unusable.
async fn receive(socket: &mut Socket) -> Result<String, String> {
    let mut limit = SILENCE_LIMIT;
    loop {
        match timeout(limit, socket.next()).await {
            Err(_) if limit == SILENCE_LIMIT => {
                limit = ANSWER_LIMIT;
                say(socket, "PING :tmi.twitch.tv".to_string()).await?;
            }
            Err(_) => return Err("no answer from the server".to_string()),
            Ok(None | Some(Ok(Message::Close(_)))) => return Err("connection closed".to_string()),
            Ok(Some(Err(error))) => return Err(error.to_string()),
            Ok(Some(Ok(Message::Text(text)))) => return Ok(text.to_string()),
            Ok(Some(Ok(_))) => limit = SILENCE_LIMIT,
        }
    }
}

async fn run(channel: &str, frames: &Channel<Frame>) -> Result<(), String> {
    let mut socket = timeout(CONNECT_TIMEOUT, join(channel))
        .await
        .map_err(|_| "connecting took too long".to_string())??;
    let mut frame = Frame::Open { refused: vec![] };
    loop {
        if frames.send(frame).is_err() {
            return Err("the page is gone".to_string());
        }
        let text = receive(&mut socket).await?;
        for answer in text.lines().filter_map(pong) {
            say(&mut socket, answer).await?;
        }
        frame = Frame::Lines { text };
    }
}

/// Read one channel's chat.
#[tauri::command]
pub async fn twitch_chat_open(
    webview: tauri::Webview,
    session: u32,
    channel: String,
    on_frame: Channel<Frame>,
) -> Result<(), String> {
    if !crate::resolve::is_channel_name_valid(&channel) {
        return Err("invalid channel name".to_string());
    }
    sockets::keep(&webview, session, on_frame, |frames| async move {
        let error = run(&channel, &frames).await.err().unwrap_or_default();
        format!("twitch chat: {error}")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_guest_has_six_digits() {
        let name = guest_name();
        let digits = name.strip_prefix("justinfan").unwrap();
        assert!(digits.len() == 6 && digits.bytes().all(|b| b.is_ascii_digit()));
    }

    #[test]
    fn only_a_ping_is_answered() {
        assert_eq!(
            pong("PING :tmi.twitch.tv\r").as_deref(),
            Some("PONG :tmi.twitch.tv")
        );
        assert_eq!(pong(":tmi.twitch.tv PONG tmi.twitch.tv :x"), None);
        assert_eq!(
            pong("@id=1 :a!a@a.tmi.twitch.tv PRIVMSG #chan1 :PING x"),
            None
        );
    }
}
