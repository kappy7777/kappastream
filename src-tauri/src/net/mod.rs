//! The app's network. Nothing outside this module opens a connection or makes
//! a request: not the page (its content policy names no outside host), not the
//! mpv engine, and streamlink and the updater only under the rules set here.
//!
//! | module | what goes through it |
//! |---|---|
//! | [`hosts`] | which hosts may be reached, and by whom |
//! | [`client`] | the HTTP clients and the rules they share |
//! | [`proxy`] | which proxy a connection takes |
//! | [`twitch`], [`kick`], [`emotes`] | data |
//! | [`kick_badges`] | the drawings of Kick's standard chat badges |
//! | [`images`] | every picture on the page |
//! | [`media`] | video for the page |
//! | [`gateway`] | video for mpv, and streamlink's connections |
//! | [`twitch_chat`], [`kick_realtime`] | websockets, kept by [`sockets`] |
//! | [`updates`] | the update check and download |
//!
//! Two things are out of its hands: the external player, which has to keep
//! running after the app is closed and is only told the proxy, and links opened
//! in the browser.

mod client;
pub mod emotes;
mod gateway;
pub(crate) mod hosts;
pub mod images;
pub mod kick;
pub mod kick_badges;
pub mod kick_realtime;
pub mod media;
mod playlist;
mod proxy;
pub mod sockets;
pub mod twitch;
pub mod twitch_chat;
pub mod updates;

pub(crate) use gateway::route_streamlink;
#[cfg(mpv_engine)]
pub(crate) use gateway::{mpv_options, video_url};
pub(crate) use proxy::pass_on as pass_on_proxy;
pub use proxy::prepare_env;

/// Register the page's two schemes and the clean-up of its websockets.
pub fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    #[cfg(target_os = "linux")]
    let builder = builder.plugin(proxy::none_for_the_page());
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
    use std::path::{Path, PathBuf};

    /// All tests share one environment, so one that needs its own runs itself
    /// again in it. True for that second run.
    #[cfg(target_os = "linux")]
    pub(super) fn in_own_env(test: &str, env: &[(&str, &str)]) -> bool {
        const MARK: &str = "KAPPASTREAM_TEST_AGAIN";
        if std::env::var_os(MARK).is_some() {
            return true;
        }
        let run = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", test])
            .env_clear()
            .env(MARK, "1")
            .envs(env.iter().copied())
            .output()
            .unwrap();
        let said = String::from_utf8_lossy(&run.stdout);
        assert!(run.status.success() && said.contains("1 passed"), "{said}");
        false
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
