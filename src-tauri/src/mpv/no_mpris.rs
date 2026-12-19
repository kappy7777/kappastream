// MPRIS is a Linux desktop interface. Elsewhere the engine reports to these
// no-ops, so mod.rs reads the same on every platform.

use super::DerivedState;

pub(super) fn ensure_started(_app: &tauri::AppHandle) {}

pub(super) fn set_named(_on: bool) {}

pub(super) fn set_authority(_id: u32) {}

pub(super) fn set_title(_id: u32, _title: Option<String>) {}

pub(super) fn note_state(_id: u32, _state: &DerivedState) {}

pub(super) fn note_touched(_id: u32) {}

pub(super) fn note_art(
    _app: &tauri::AppHandle,
    _id: u32,
    _url: Option<String>,
) -> Result<(), String> {
    Ok(())
}

/// False: nothing here serves the webview player, as in a Linux build
/// outside the flatpak.
pub(super) fn note_page(
    _in_flatpak: bool,
    _app: &tauri::AppHandle,
    _label: &str,
    _state: &str,
    _title: Option<String>,
    _art_url: Option<String>,
) -> Result<bool, String> {
    Ok(false)
}

pub(super) fn forget_page(_app: &tauri::AppHandle, _label: &str) {}
