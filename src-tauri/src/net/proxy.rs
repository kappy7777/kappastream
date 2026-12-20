//! What a proxy set outside of the app must not do: lead mpv past the gateway,
//! or the page away from it.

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
}
