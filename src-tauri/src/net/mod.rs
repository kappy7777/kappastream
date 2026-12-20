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
pub(crate) use gateway::{mpv_options, video_url};

/// Settle which hosts go past a proxy from the environment. Has to run before
/// there is a second thread.
///
/// Our own gateway does, or what plays a `<video>` would look for 127.0.0.1 on
/// the proxy's machine. mpv must not find any: its proxy is the gateway, and an
/// exception would be a way around it. FFmpeg only reads the lower-case name,
/// everything else here reads both, so the list moves to the upper-case one.
pub fn prepare_env() {
    const PROXIES: [&str; 3] = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"];
    let is_set = |name: &str| std::env::var_os(name).is_some_and(|value| !value.is_empty());
    let mut hosts = ["no_proxy", "NO_PROXY"]
        .iter()
        .find_map(|name| std::env::var(name).ok());
    if PROXIES
        .iter()
        .any(|name| is_set(name) || is_set(&name.to_lowercase()))
    {
        hosts = Some(without_proxy(hosts.as_deref().unwrap_or_default()));
    }
    std::env::remove_var("no_proxy");
    if let Some(hosts) = hosts {
        std::env::set_var("NO_PROXY", hosts);
    }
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
    use std::path::{Path, PathBuf};

    #[test]
    fn the_gateway_is_never_looked_for_on_a_proxy() {
        assert_eq!(without_proxy(""), "127.0.0.1");
        assert_eq!(without_proxy("localhost, .lan"), "localhost,.lan,127.0.0.1");
        assert_eq!(without_proxy("127.0.0.1,.lan"), "127.0.0.1,.lan");
    }

    /// All tests share one environment, so this one runs itself again to look
    /// at its own.
    #[cfg(target_os = "linux")]
    #[test]
    fn only_child_programs_find_the_exceptions_where_mpv_looks() {
        use std::process::Command;

        const LEFT: &str = "KAPPASTREAM_TEST_LEFT";
        if let Ok(left) = std::env::var(LEFT) {
            prepare_env();
            assert_eq!(std::env::var_os("no_proxy"), None);
            assert_eq!(std::env::var("NO_PROXY").unwrap(), left);
            let mut child = Command::new("true");
            crate::env_spawn::configure(&mut child, None);
            let given = child.get_envs().find(|(name, _)| *name == "no_proxy");
            assert_eq!(given.unwrap().1.unwrap(), left.as_str());
            return;
        }
        for (proxy, left) in [("", ".lan"), ("http://127.0.0.1:9", ".lan,127.0.0.1")] {
            let run = Command::new(std::env::current_exe().unwrap())
                .args([
                    "--exact",
                    "net::tests::only_child_programs_find_the_exceptions_where_mpv_looks",
                ])
                .env_clear()
                .envs([(LEFT, left), ("https_proxy", proxy), ("no_proxy", ".lan")])
                .output()
                .unwrap();
            let said = String::from_utf8_lossy(&run.stdout);
            assert!(run.status.success() && said.contains("1 passed"), "{said}");
        }
    }

    fn sources(dir: &Path, found: &mut Vec<(PathBuf, String)>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                sources(&path, found);
            } else if path.extension().is_some_and(|e| e == "rs") {
                let text = std::fs::read_to_string(&path).unwrap();
                found.push((path, text));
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
        let inside = src.join("net");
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
                assert!(!text.contains(word), "{word} in {}", path.display());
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
            if path == dir.join("client.rs") || path == dir.join("mod.rs") {
                continue;
            }
            for word in ["Client::builder", "Client::new", "ClientBuilder::new"] {
                assert!(!text.contains(word), "{word} in {}", path.display());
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
