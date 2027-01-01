//! Which proxy a connection takes: one from the environment, or else one from
//! the system settings. hyper-util reads both on Windows and macOS, for itself
//! and for reqwest. On Linux it only knows the environment, so GIO is asked
//! about the settings there, as every GTK program does: it reads those of the
//! common desktops, runs automatic scripts, and in a flatpak asks the portal.

use hyper::Uri;
use hyper_util::client::proxy::matcher::{Intercept, Matcher};
use reqwest::ClientBuilder;

/// Move the hosts that go past a proxy to the upper-case name. Has to run
/// before there is a second thread.
///
/// mpv must not find any: its proxy is the gateway, and an exception would be a
/// way around it. FFmpeg only reads the lower-case name, everything else here
/// reads both.
pub fn prepare_env() {
    let hosts = ["no_proxy", "NO_PROXY"]
        .iter()
        .find_map(|name| std::env::var(name).ok());
    std::env::remove_var("no_proxy");
    if let Some(hosts) = hosts {
        std::env::set_var("NO_PROXY", hosts);
    }
}

/// The proxy for an https connection to this host, `None` for a direct one.
pub(super) fn for_host(host: &str) -> Option<Intercept> {
    let target: Uri = format!("https://{host}").parse().ok()?;
    #[cfg(target_os = "linux")]
    if !desktop::is_overruled() {
        let proxy = desktop::proxy(host)?;
        return Matcher::builder()
            .all(proxy)
            .build_lossy()
            .intercept(&target);
    }
    Matcher::from_system().intercept(&target)
}

/// The same for an HTTP client, which then asks at every new connection.
pub(super) fn follow(builder: ClientBuilder) -> ClientBuilder {
    #[cfg(target_os = "linux")]
    if !desktop::is_overruled() {
        return builder.proxy(reqwest::Proxy::custom(|url| {
            desktop::proxy(url.host_str()?)
        }));
    }
    builder
}

/// For a program that is left to itself: it reads the environment, but not the
/// settings of a Linux desktop.
pub(crate) fn pass_on(cmd: &mut std::process::Command) {
    #[cfg(target_os = "linux")]
    if !desktop::is_overruled() {
        if let Some(proxy) = desktop::proxy("twitch.tv") {
            for name in ["HTTP_PROXY", "HTTPS_PROXY"] {
                cmd.env(name, &proxy).env(name.to_lowercase(), &proxy);
            }
        }
    }
    #[cfg(not(target_os = "linux"))]
    let _ = cmd;
}

/// The page asks nobody outside, but a `<video>` fetches from the gateway, and
/// a proxy would look for 127.0.0.1 on its own machine.
#[cfg(target_os = "linux")]
pub(super) fn none_for_the_page() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use webkit2gtk::{NetworkProxyMode, WebViewExt, WebsiteDataManagerExt};

    tauri::plugin::Builder::new("page-without-proxy")
        .on_webview_ready(|webview| {
            let _ = webview.with_webview(|webview| {
                if let Some(manager) = webview.inner().website_data_manager() {
                    manager.set_network_proxy_settings(NetworkProxyMode::NoProxy, None);
                }
            });
        })
        .build()
}

#[cfg(target_os = "linux")]
mod desktop {
    use hyper::Uri;
    use hyper_util::client::proxy::matcher::Matcher;
    use webkit2gtk::gio::{prelude::*, Cancellable, ProxyResolver};
    use webkit2gtk::glib;

    use crate::net::client::CONNECT_TIMEOUT;

    /// Nobody can listen there. It stands for a proxy that is set but cannot be
    /// used: the HTTP clients would take that for none and connect past it.
    const NOWHERE: &str = "http://127.0.0.1:0";

    /// Whether the environment names a proxy for https, which is all the app
    /// speaks. That one wins.
    pub fn is_overruled() -> bool {
        ["HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy"]
            .iter()
            .any(|name| std::env::var_os(name).is_some_and(|value| !value.is_empty()))
    }

    /// The address of the proxy for this host, `None` for a direct connection.
    pub fn proxy(host: &str) -> Option<String> {
        let exceptions = std::env::var("NO_PROXY").unwrap_or_default();
        if !takes_proxy(host, "http://proxy", &exceptions) {
            return None;
        }
        ask(host)
            .map_err(|error| error.to_string())
            .and_then(|choice| address(&choice))
            .unwrap_or_else(|error| {
                eprintln!("[net] the desktop's proxy: {error}");
                Some(NOWHERE.to_string())
            })
    }

    /// GIO's first choice for this host. It can be long in coming when a script
    /// has to be fetched for it. So it gets as much time as a connection, and
    /// other tasks move on meanwhile.
    fn ask(host: &str) -> Result<String, glib::Error> {
        let patience = Cancellable::new();
        let end = patience.clone();
        let timer = tauri::async_runtime::spawn(async move {
            tokio::time::sleep(CONNECT_TIMEOUT).await;
            end.cancel();
        });
        let url = format!("https://{host}/");
        let choices =
            tokio::task::block_in_place(|| ProxyResolver::default().lookup(&url, Some(&patience)));
        timer.abort();
        Ok(choices?
            .first()
            .map_or("direct://", |c| c.as_str())
            .to_string())
    }

    /// GIO's answer in the words of the HTTP clients.
    pub fn address(choice: &str) -> Result<Option<String>, String> {
        let address = match choice.split_once("://") {
            Some(("direct", _)) => return Ok(None),
            // GIO has the SOCKS proxy look up the name of the server.
            Some(("socks" | "socks5", proxy)) => format!("socks5h://{proxy}"),
            _ => choice.to_string(),
        };
        let is_url = url::Url::parse(&address).is_ok_and(|url| url.has_host());
        if is_url && takes_proxy("host", &address, "") {
            Ok(Some(address))
        } else {
            Err("not an address that can be used".to_string())
        }
    }

    fn takes_proxy(host: &str, proxy: &str, exceptions: &str) -> bool {
        let matcher = Matcher::builder().all(proxy).no(exceptions).build_lossy();
        let target = format!("https://{host}").parse::<Uri>();
        target.is_ok_and(|target| matcher.intercept(&target).is_some())
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn only_child_programs_find_the_exceptions_where_mpv_looks() {
        let test = "net::proxy::tests::only_child_programs_find_the_exceptions_where_mpv_looks";
        if !crate::net::tests::in_own_env(test, &[("no_proxy", ".lan")]) {
            return;
        }
        prepare_env();
        assert_eq!(std::env::var_os("no_proxy"), None);
        assert_eq!(std::env::var("NO_PROXY").unwrap(), ".lan");
        let mut child = std::process::Command::new("true");
        crate::env_spawn::configure(&mut child, None);
        let given = child.get_envs().find(|(name, _)| *name == "no_proxy");
        assert_eq!(given.unwrap().1.unwrap(), ".lan");
    }

    #[test]
    fn a_proxy_that_cannot_be_used_is_not_taken_for_none() {
        for (choice, address) in [
            ("direct://", None),
            ("http://10.0.0.1:3128", Some("http://10.0.0.1:3128")),
            (
                "http://me:pw@10.0.0.1:3128",
                Some("http://me:pw@10.0.0.1:3128"),
            ),
            ("socks5://10.0.0.1:1080", Some("socks5h://10.0.0.1:1080")),
            ("socks://proxy.lan:1080", Some("socks5h://proxy.lan:1080")),
        ] {
            assert_eq!(desktop::address(choice).unwrap().as_deref(), address);
        }
        for choice in [
            "http://10.0.0.999:80",
            "quic://10.0.0.1:80",
            "http://",
            "x",
            "",
        ] {
            assert!(desktop::address(choice).is_err(), "{choice}");
        }
    }
}
