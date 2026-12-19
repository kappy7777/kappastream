//! The emote lists of 7TV, BetterTTV and FrankerFaceZ: six fixed addresses, of
//! which the page picks one and fills in a channel's number.

use std::time::Duration;

use serde::Deserialize;

use super::client;

const TIMEOUT: Duration = Duration::from_secs(8);
/// 7TV answers with everything it knows about a channel's sets, which is
/// several megabytes for the largest.
const MAX_RESPONSE_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    #[serde(rename = "7tv")]
    SevenTv,
    Bttv,
    Ffz,
}

/// Whose emotes. The number is the channel's user id on its platform.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Owner {
    Global,
    Twitch(u64),
    Kick(u64),
}

/// `None` where a provider has nothing for a platform.
fn address(provider: Provider, owner: Owner) -> Option<String> {
    Some(match (provider, owner) {
        (Provider::SevenTv, Owner::Global) => "https://7tv.io/v3/emote-sets/global".to_string(),
        (Provider::SevenTv, Owner::Twitch(id)) => format!("https://7tv.io/v3/users/twitch/{id}"),
        (Provider::SevenTv, Owner::Kick(id)) => format!("https://7tv.io/v3/users/kick/{id}"),
        (Provider::Bttv, Owner::Global) => {
            "https://api.betterttv.net/3/cached/emotes/global".to_string()
        }
        (Provider::Bttv, Owner::Twitch(id)) => {
            format!("https://api.betterttv.net/3/cached/users/twitch/{id}")
        }
        (Provider::Ffz, Owner::Global) => "https://api.frankerfacez.com/v1/set/global".to_string(),
        (Provider::Ffz, Owner::Twitch(id)) => {
            format!("https://api.frankerfacez.com/v1/user/id/{id}")
        }
        (Provider::Bttv | Provider::Ffz, Owner::Kick(_)) => return None,
    })
}

/// One list as the provider's JSON text. A channel the provider does not know
/// is the error "HTTP 404".
#[tauri::command]
pub async fn emotes_fetch(provider: Provider, owner: Owner) -> Result<String, String> {
    let address = address(provider, owner).ok_or("not offered")?;
    let request = client::lists()
        .get(address)
        .timeout(TIMEOUT)
        .header("accept", "application/json");
    client::fetch_text(request, MAX_RESPONSE_BYTES).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn named(provider: &str, owner: serde_json::Value) -> Option<String> {
        address(
            serde_json::from_value(provider.into()).ok()?,
            serde_json::from_value(owner).ok()?,
        )
    }

    #[test]
    fn the_page_picks_from_fixed_addresses() {
        use serde_json::json;
        assert_eq!(
            named("7tv", json!({ "twitch": 42 })).as_deref(),
            Some("https://7tv.io/v3/users/twitch/42")
        );
        assert_eq!(
            named("7tv", json!({ "kick": 42 })).as_deref(),
            Some("https://7tv.io/v3/users/kick/42")
        );
        assert_eq!(
            named("ffz", json!("global")).as_deref(),
            Some("https://api.frankerfacez.com/v1/set/global")
        );
        assert_eq!(named("bttv", json!({ "kick": 42 })), None);
        assert_eq!(named("7tv", json!({ "twitch": "42/../x" })), None);
        assert_eq!(named("example.com", json!("global")), None);
    }
}
