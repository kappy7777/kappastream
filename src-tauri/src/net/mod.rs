//! The app's network. Nothing outside this module opens a connection or makes
//! a request: not the page (its content policy names no outside host), not the
//! mpv engine, and streamlink and the updater only under the rules set here.
//!
//! | module | what goes through it |
//! |---|---|
//! | [`hosts`] | which hosts may be reached, and by whom |
//! | [`client`] | the HTTP clients and the rules they share |
//! | [`twitch`], [`kick`], [`emotes`] | data |
//! | [`images`] | every picture on the page |
//! | [`media`] | video for the page |
//! | [`gateway`] | video for mpv, and streamlink's connections |
//! | [`twitch_chat`], [`kick_realtime`] | websockets, kept by [`sockets`] |
//! | [`updates`] | the update check and download |
//!
//! Two things are out of its hands: the external player, which has to keep
//! running after the app is closed, and links opened in the browser.

mod client;
pub mod emotes;
mod gateway;
pub(crate) mod hosts;
pub mod images;
pub mod kick;
pub mod kick_realtime;
pub mod media;
mod playlist;
pub mod sockets;
pub mod twitch;
pub mod twitch_chat;
pub mod updates;

pub(crate) use gateway::route_streamlink;
#[cfg(mpv_engine)]
pub(crate) use gateway::video_url;

/// Keep a proxy set in the environment away from our own gateway: the libraries
/// behind mpv and `<video>` would look for 127.0.0.1 on the proxy's machine.
/// Has to run before there is a second thread.
pub fn prepare_env() {
    const PROXIES: [&str; 3] = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"];
    let is_set = |name: &str| std::env::var_os(name).is_some_and(|value| !value.is_empty());
    if !PROXIES
        .iter()
        .any(|name| is_set(name) || is_set(&name.to_lowercase()))
    {
        return;
    }
    let current = ["no_proxy", "NO_PROXY"]
        .iter()
        .find_map(|name| std::env::var(name).ok());
    let extended = without_proxy(current.as_deref().unwrap_or_default());
    std::env::set_var("no_proxy", &extended);
    std::env::set_var("NO_PROXY", &extended);
}

fn without_proxy(current: &str) -> String {
    const GATEWAY: &str = "127.0.0.1";
    let mut hosts: Vec<&str> = current
        .split(',')
        .map(str::trim)
        .filter(|host| !host.is_empty())
        .collect();
    if !hosts.contains(&GATEWAY) {
        hosts.push(GATEWAY);
    }
    hosts.join(",")
}

/// Register the page's two schemes and the clean-up of its websockets.
pub fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    images::register(media::register(builder)).on_window_event(sockets::on_window_event)
}

/// Add what is only known at run time to the page's content policy.
pub fn extend_policy(context: &mut tauri::Context<tauri::Wry>) {
    // WebKitGTK plays a `<video>` from the gateway, see media::video_source.
    #[cfg(target_os = "linux")]
    if let Some(tauri::utils::config::Csp::DirectiveMap(policy)) =
        &mut context.config_mut().app.security.csp
    {
        if let Some(sources) = policy.get_mut("media-src") {
            sources.push(gateway::origin());
        }
    }
    #[cfg(not(target_os = "linux"))]
    let _ = context;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn the_gateway_is_never_looked_for_on_a_proxy() {
        assert_eq!(without_proxy(""), "127.0.0.1");
        assert_eq!(without_proxy("localhost, .lan"), "localhost,.lan,127.0.0.1");
        assert_eq!(without_proxy("127.0.0.1,.lan"), "127.0.0.1,.lan");
    }

    fn sources(dir: &Path, found: &mut Vec<(String, String)>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                sources(&path, found);
            } else if path.extension().is_some_and(|e| e == "rs") {
                let text = std::fs::read_to_string(&path).unwrap();
                found.push((path.display().to_string(), text));
            }
        }
    }

    /// A request made elsewhere would miss the rules of this module.
    #[test]
    fn no_other_module_talks_to_the_network() {
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut files = Vec::new();
        sources(&src, &mut files);
        assert!(files.len() > 25, "{}", files.len());
        let inside = src.join("net").display().to_string();
        for (path, text) in files.iter().filter(|(path, _)| !path.starts_with(&inside)) {
            for word in [
                "reqwest",
                "hyper",
                "tokio_tungstenite",
                "TcpStream",
                "TcpListener",
                "UdpSocket",
                "tokio::net",
                "updater_builder",
            ] {
                assert!(!text.contains(word), "{word} in {path}");
            }
        }
    }

    /// One place builds the clients.
    #[test]
    fn every_client_follows_the_rules() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/net");
        let mut files = Vec::new();
        sources(&dir, &mut files);
        for (path, text) in files {
            if path.ends_with("client.rs") || path.ends_with("net/mod.rs") {
                continue;
            }
            for word in ["Client::builder", "Client::new", "ClientBuilder::new"] {
                assert!(!text.contains(word), "{word} in {path}");
            }
        }
    }

    /// The page reaches this program and nothing else.
    #[test]
    fn the_page_may_not_name_an_outside_host() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let policy = conf["app"]["security"]["csp"].as_object().unwrap();
        assert_eq!(policy["default-src"], serde_json::json!(["'self'"]));
        let ours = [
            "'self'",
            "'none'",
            "'unsafe-inline'",
            "blob:",
            "data:",
            "ipc:",
            "http://ipc.localhost",
            "ksimg:",
            "http://ksimg.localhost",
            "ksvod:",
            "http://ksvod.localhost",
        ];
        for (directive, sources) in policy {
            for source in sources.as_array().unwrap() {
                let source = source.as_str().unwrap();
                assert!(ours.contains(&source), "{directive}: {source}");
            }
        }
    }
}
