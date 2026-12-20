//! The update check and, where the app replaces itself, the download.
//!
//! Three kinds of builds:
//! - with the `updater` feature: the updater plugin checks, downloads and
//!   installs, with the client rules of this module. An update carries a
//!   signature, so a download that was tampered with is not installed.
//! - the flatpak, whose updates replace the whole bundle: one look at the same
//!   manifest, and the page points at the release page.
//! - everything else (the AUR packages): no request at all.

use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::ipc::Channel;

use super::client;

/// Must stay identical to `plugins.updater.endpoints[0]` in `tauri.conf.json`,
/// see the test.
const LATEST_JSON_URL: &str =
    "https://github.com/kappy7777/kappastream/releases/latest/download/latest.json";

const CHECK_TIMEOUT: Duration = Duration::from_secs(20);

/// The real file is about 3 KB.
const MAX_BODY_BYTES: usize = 64 * 1024;

/// Cap on the `notes` field. The banner collapses it to one line anyway;
/// the page itself caps at 300 characters.
const MAX_NOTES_CHARS: usize = 1000;

/// Cap on the `pub_date` field (an RFC 3339 timestamp is ~25 chars).
const MAX_PUBDATE_CHARS: usize = 64;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Release {
    version: String,
    current_version: String,
    notes: Option<String>,
    pub_date: Option<String>,
    /// Whether `update_install` can install it.
    installable: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    downloaded: u64,
    /// 0 when the server does not say. Equal to `downloaded` once the download
    /// is complete and the installation begins.
    total: u64,
}

/// Strict field extraction from `latest.json`. `version` must be
/// `MAJOR.MINOR.PATCH[-PRERELEASE]` (each numeric part 1-4 digits, the
/// prerelease 1-32 chars of `[0-9A-Za-z.]`); `notes` is trimmed and
/// capped; `pub_date` is length-bounded. Anything else returns `None`,
/// which makes the command fail — a malformed or hostile manifest must
/// never reach the banner. No version comparison happens here: the
/// frontend applies the same `isVersionNewer` gate it uses for the
/// plugin's own result.
fn parse_latest_json(body: &str) -> Option<(String, Option<String>, Option<String>)> {
    let value: Value = serde_json::from_str(body).ok()?;
    let object = value.as_object()?;
    let version = parse_version(object.get("version")?.as_str()?)?;
    let notes = match object.get("notes") {
        None | Some(Value::Null) => None,
        Some(Value::String(raw)) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.chars().take(MAX_NOTES_CHARS).collect::<String>())
            }
        }
        Some(_) => return None,
    };
    let pub_date = match object.get("pub_date") {
        None | Some(Value::Null) => None,
        Some(Value::String(raw)) => {
            if raw.chars().count() > MAX_PUBDATE_CHARS {
                return None;
            }
            Some(raw.clone())
        }
        Some(_) => return None,
    };
    Some((version, notes, pub_date))
}

/// Validates the strict `MAJOR.MINOR.PATCH[-PRERELEASE]` shape by hand
/// (no regex dependency) and returns the string unchanged.
fn parse_version(raw: &str) -> Option<String> {
    let (core, prerelease) = match raw.split_once('-') {
        Some((core, pre)) => (core, Some(pre)),
        None => (raw, None),
    };
    let mut parts = core.split('.');
    for _ in 0..3 {
        let part = parts.next()?;
        if part.is_empty()
            || part.len() > 4
            || !part.bytes().all(|b| b.is_ascii_digit())
            || (part.len() > 1 && part.starts_with('0'))
        {
            // No leading zeros: the project's own version scheme never
            // produces one, so "01.0.9" is not a release number.
            return None;
        }
    }
    if parts.next().is_some() {
        return None; // A fourth dot-separated component.
    }
    if let Some(pre) = prerelease {
        // The charset is ASCII, so byte length equals char count.
        if pre.is_empty()
            || pre.len() > 32
            || !pre.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.')
        {
            return None;
        }
    }
    Some(raw.to_string())
}

async fn read_manifest() -> Result<Release, String> {
    let request = client::releases()
        .get(LATEST_JSON_URL)
        .timeout(CHECK_TIMEOUT);
    let body = client::fetch_text(request, MAX_BODY_BYTES).await?;
    let (version, notes, pub_date) =
        parse_latest_json(&body).ok_or_else(|| "malformed latest.json".to_string())?;
    Ok(Release {
        version,
        current_version: env!("CARGO_PKG_VERSION").to_string(),
        notes,
        pub_date,
        installable: false,
    })
}

/// Any window can call a command of the app, while the permissions of a plugin
/// are given per window. Updates are for the main one.
fn may_update(window: &str) -> Result<(), String> {
    if window == "main" {
        Ok(())
    } else {
        Err("not for this window".to_string())
    }
}

/// The newest release, if there is something to say about it. No judgement
/// whether it is newer: the page compares the versions.
#[tauri::command]
pub async fn update_check(webview: tauri::Webview) -> Result<Option<Release>, String> {
    may_update(webview.label())?;
    if crate::env_spawn::in_flatpak() {
        return read_manifest().await.map(Some);
    }
    #[cfg(feature = "updater")]
    return plugin::check(&webview).await;
    #[cfg(not(feature = "updater"))]
    Ok(None)
}

/// Download, verify and install what `update_check` found.
#[tauri::command]
pub async fn update_install(
    webview: tauri::Webview,
    on_progress: Channel<Progress>,
) -> Result<(), String> {
    may_update(webview.label())?;
    #[cfg(feature = "updater")]
    return plugin::install(on_progress).await;
    #[cfg(not(feature = "updater"))]
    {
        let _ = on_progress;
        Err("updates are not part of this build".to_string())
    }
}

#[cfg(feature = "updater")]
mod plugin {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::{Mutex, MutexGuard, PoisonError};

    use tauri::ipc::Channel;
    use tauri_plugin_updater::{Update, UpdaterExt};

    use super::{client, Progress, Release, CHECK_TIMEOUT};

    fn found() -> MutexGuard<'static, Option<Update>> {
        static FOUND: Mutex<Option<Update>> = Mutex::new(None);
        FOUND.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) async fn check(app: &tauri::Webview) -> Result<Option<Release>, String> {
        let updater = app
            .updater_builder()
            .timeout(CHECK_TIMEOUT)
            .configure_client(client::for_releases)
            .build()
            .map_err(|error| error.to_string())?;
        let update = updater.check().await.map_err(|error| error.to_string())?;
        let release = update.as_ref().map(|update| Release {
            version: update.version.clone(),
            current_version: update.current_version.clone(),
            notes: update.body.clone(),
            pub_date: update.raw_json["pub_date"].as_str().map(str::to_string),
            installable: true,
        });
        *found() = update;
        Ok(release)
    }

    pub(super) async fn install(on_progress: Channel<Progress>) -> Result<(), String> {
        let update = found().clone().ok_or("no update was found")?;
        let downloaded = AtomicU64::new(0);
        let report = |total| {
            let downloaded = downloaded.load(Ordering::Relaxed);
            let _ = on_progress.send(Progress { downloaded, total });
        };
        update
            .download_and_install(
                |chunk, total| {
                    downloaded.fetch_add(chunk as u64, Ordering::Relaxed);
                    report(total.unwrap_or(0));
                },
                || report(downloaded.load(Ordering::Relaxed)),
            )
            .await
            .map_err(|error| error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::{may_update, parse_latest_json, parse_version, LATEST_JSON_URL};

    #[test]
    fn only_the_main_window_updates_the_app() {
        assert!(may_update("main").is_ok());
        assert!(may_update("pip").is_err());
    }

    #[test]
    fn latest_json_url_matches_the_updater_endpoint() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let endpoint = conf["plugins"]["updater"]["endpoints"][0].as_str().unwrap();
        assert_eq!(LATEST_JSON_URL, endpoint);
    }

    #[test]
    fn parse_accepts_the_published_manifest_shape() {
        // Field set of the real latest.json (measured against the
        // published v1.0.9 manifest; the platforms map is elided).
        let body = concat!(
            r#"{"version":"1.0.9","notes":"Fixes for the player controls.","#,
            r#""pub_date":"2026-11-04T08:17:00Z","platforms":{}}"#
        );
        let (version, notes, pub_date) = parse_latest_json(body).unwrap();
        assert_eq!(version, "1.0.9");
        assert_eq!(notes.as_deref(), Some("Fixes for the player controls."));
        assert_eq!(pub_date.as_deref(), Some("2026-11-04T08:17:00Z"));
    }

    #[test]
    fn parse_rejects_malformed_manifests() {
        // Non-object JSON.
        assert!(parse_latest_json("[]").is_none());
        assert!(parse_latest_json("\"1.0.9\"").is_none());
        // Missing version.
        assert!(parse_latest_json(r#"{"pub_date":"2026-11-04T08:17:00Z"}"#).is_none());
        // Malformed versions.
        for body in [
            r#"{"version":"1.0"}"#,
            r#"{"version":"v1.0.9"}"#,
            r#"{"version":"1.0.9 ; x"}"#,
            r#"{"version":"01.0.9.2"}"#,
            r#"{"version":""}"#,
        ] {
            assert!(parse_latest_json(body).is_none(), "accepted {body}");
        }
        // A 10 000-character version.
        let huge = format!(r#"{{"version":"{}"}}"#, "1".repeat(10_000));
        assert!(parse_latest_json(&huge).is_none());
        // A non-string version.
        assert!(parse_latest_json(r#"{"version":109}"#).is_none());
    }

    #[test]
    fn version_shape_details() {
        assert_eq!(parse_version("1.0.9").as_deref(), Some("1.0.9"));
        assert_eq!(parse_version("10.20.300").as_deref(), Some("10.20.300"));
        // Prerelease tail: allowed charset and bounded length.
        assert_eq!(parse_version("1.1.0-rc1").as_deref(), Some("1.1.0-rc1"));
        assert_eq!(
            parse_version("1.1.0-2026.11.07").as_deref(),
            Some("1.1.0-2026.11.07")
        );
        // Four numeric parts, an empty part, oversized parts, a leading
        // zero, an empty or hostile prerelease.
        for raw in [
            "1.0.9.2",
            "1..9",
            "1.0.",
            ".1.0.9",
            "12345.0.9",
            "01.0.9",
            "1.0.09",
            "1.0.9-",
            "1.0.9-rc 1",
            "1.0.9-rc/1",
        ] {
            assert_eq!(parse_version(raw), None, "accepted {raw}");
        }
    }

    #[test]
    fn notes_are_trimmed_capped_and_char_safe() {
        let long = "ä".repeat(1500);
        let body = format!(r#"{{"version":"1.0.9","notes":"  {long}  "}}"#);
        let (_, notes, _) = parse_latest_json(&body).unwrap();
        let notes = notes.unwrap();
        assert_eq!(notes.chars().count(), 1000, "cap holds on char boundary");
        assert!(notes.chars().all(|c| c == 'ä'));

        // Blank notes collapse to None.
        let (_, notes, _) = parse_latest_json(r#"{"version":"1.0.9","notes":"   "}"#).unwrap();
        assert!(notes.is_none());
        // A non-string or oversized pub_date fails the parse outright —
        // never truncated into a misleading timestamp.
        let long_date = "x".repeat(65);
        let body = format!(r#"{{"version":"1.0.9","pub_date":"{long_date}"}}"#);
        assert!(parse_latest_json(&body).is_none());
        assert!(parse_latest_json(r#"{"version":"1.0.9","pub_date":123}"#).is_none());
        assert!(parse_latest_json(r#"{"version":"1.0.9","notes":42}"#).is_none());
    }
}
