//! Twitch's data endpoint, the anonymous one its own website uses.
//!
//! The page builds the query. Where it goes and what identifies it is fixed
//! here, so the page can neither send it elsewhere nor add a login.

use std::time::Duration;

use super::client;

const GQL_URL: &str = "https://gql.twitch.tv/gql";
/// The public id of Twitch's website.
const CLIENT_ID: &str = "kimne78kx3ncx6brgo4mv6wki5h1ko";
const MIN_TIMEOUT_MS: u64 = 1_000;
const MAX_TIMEOUT_MS: u64 = 15_000;
/// 100 channels take about 23 KB.
const MAX_RESPONSE_BYTES: usize = 256 * 1024;
const MAX_REQUEST_BYTES: usize = 64 * 1024;

#[tauri::command]
pub async fn gql_fetch(body: String, timeout_ms: u64) -> Result<String, String> {
    if body.len() > MAX_REQUEST_BYTES {
        return Err("request too large".to_string());
    }
    let request = client::twitch()
        .post(GQL_URL)
        .timeout(Duration::from_millis(
            timeout_ms.clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS),
        ))
        .header("content-type", "application/json")
        .header("accept", "application/json")
        .header("client-id", CLIENT_ID)
        .body(body);
    let text = client::fetch_text(request, MAX_RESPONSE_BYTES).await?;
    if text.is_empty() {
        return Err("empty response".to_string());
    }
    Ok(text)
}
