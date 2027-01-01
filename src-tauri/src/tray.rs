use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Runtime};

#[cfg(target_os = "linux")]
use std::ffi::OsStr;
#[cfg(target_os = "linux")]
use std::path::PathBuf;
#[cfg(target_os = "linux")]
use std::sync::{Mutex, PoisonError};

#[cfg(target_os = "linux")]
const WHITE_ICON: tauri::image::Image<'_> = tauri::include_image!("./icons/tray.png");
#[cfg(target_os = "linux")]
const BLACK_ICON: tauri::image::Image<'_> = tauri::include_image!("./icons/tray-black.png");

/// The icons the Linux tray can show, under the names the page stores.
/// `Purple` is the app icon.
#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TrayIconStyle {
    White,
    Black,
    Purple,
}

/// What the tray shows now. Starts out like the setting's default: the
/// stored choice is only known once the page has loaded.
#[cfg(target_os = "linux")]
static SHOWN: Mutex<TrayIconStyle> = Mutex::new(TrayIconStyle::White);

const TRAY_ID: &str = "main-tray";
const MENU_SHOW: &str = "show";
const MENU_HIDE: &str = "hide";
const MENU_QUIT: &str = "quit";
/// The main window label (matches the unlabeled window in tauri.conf.json,
/// whose label defaults to "main"). Shared with the single-instance plugin
/// callback in lib.rs.
pub(crate) const MAIN_WINDOW: &str = "main";

/// Where the Linux tray PNG must be written under flatpak (see `build`).
/// Pure so the decision is unit-testable.
///
/// The appindicator tray transports its icon as an absolute file path
/// over the StatusNotifierItem interface (the bundled libappindicator
/// predates the IconPixmap property), and tray-icon writes that PNG
/// under `$XDG_RUNTIME_DIR/tray-icon` by default. Inside the flatpak
/// sandbox that directory is a private tmpfs mounted over the desktop's
/// `/run/user/<uid>`: the path the app advertises resolves to nothing
/// for the desktop and the tray renders as a blank slot. The per-app
/// `$XDG_CACHE_HOME` is the one directory that exists at the same
/// absolute path inside and outside the sandbox, so a PNG written there
/// is readable by the desktop. `None` (keep the default location)
/// unless both `FLATPAK_ID` and a usable absolute cache home are set.
#[cfg(target_os = "linux")]
fn flatpak_tray_cache_dir(
    flatpak_id: Option<&OsStr>,
    cache_home: Option<&OsStr>,
) -> Option<PathBuf> {
    if flatpak_id.is_none_or(|v| v.is_empty()) {
        return None;
    }
    let cache = PathBuf::from(cache_home?);
    if !cache.is_absolute() {
        return None;
    }
    Some(cache.join("tray-icon"))
}

/// Build the system-tray icon + its context menu.
///
/// The menu (Show / Hide / Quit) is the primary interaction on every
/// platform. A left-click toggle handler is also wired, but note that on
/// Linux `TrayIconEvent` is not emitted at all (see the `TrayIconEvent`
/// docs — "Linux: Unsupported"), so on Linux the right-click context menu
/// is the only way in. This handler still helps on Windows/macOS and is a
/// no-op on Linux.
pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let show = MenuItemBuilder::with_id(MENU_SHOW, "Show").build(app)?;
    let hide = MenuItemBuilder::with_id(MENU_HIDE, "Hide").build(app)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItemBuilder::with_id(MENU_QUIT, "Quit").build(app)?;
    let menu = MenuBuilder::new(app)
        .item(&show)
        .item(&hide)
        .item(&separator)
        .item(&quit)
        .build()?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("kappastream")
        .menu(&menu)
        .on_menu_event(on_menu_event)
        .on_tray_icon_event(on_tray_icon_event);

    #[cfg(target_os = "linux")]
    {
        builder = builder.icon(WHITE_ICON);
    }

    // Other platforms: keep the default Tauri window icon.
    #[cfg(not(target_os = "linux"))]
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    // See `flatpak_tray_cache_dir`: under flatpak the tray PNG must land
    // where the desktop can read it, or the tray icon stays blank. Create
    // the directory here and only override on success: tray-icon runs its
    // own create_dir_all and propagates a failure as a build error, which
    // must not stop the app from starting over an icon.
    #[cfg(target_os = "linux")]
    {
        if let Some(dir) = flatpak_tray_cache_dir(
            std::env::var_os("FLATPAK_ID").as_deref(),
            std::env::var_os("XDG_CACHE_HOME").as_deref(),
        ) {
            if std::fs::create_dir_all(&dir).is_ok() {
                builder = builder.temp_dir_path(dir);
            }
        }
    }

    builder.build(app)?;
    Ok(())
}

/// Change the icon of the Linux tray. The other platforms always show the
/// app icon.
#[tauri::command]
pub fn set_tray_icon(app: AppHandle, style: TrayIconStyle) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        let mut shown = SHOWN.lock().unwrap_or_else(PoisonError::into_inner);
        // Every change writes a new PNG and makes the desktop reload it, so
        // the page repeating the current choice must not cause one.
        if *shown == style {
            return Ok(());
        }
        let tray = app.tray_by_id(TRAY_ID).ok_or("no tray icon")?;
        let icon = match style {
            TrayIconStyle::White => Some(WHITE_ICON),
            TrayIconStyle::Black => Some(BLACK_ICON),
            TrayIconStyle::Purple => app.default_window_icon().cloned(),
        };
        tray.set_icon(icon).map_err(|err| err.to_string())?;
        *shown = style;
    }
    #[cfg(not(target_os = "linux"))]
    let _ = (app, style);
    Ok(())
}

fn on_menu_event<R: Runtime>(app: &AppHandle<R>, event: tauri::menu::MenuEvent) {
    match event.id().as_ref() {
        MENU_SHOW => {
            if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }
        MENU_HIDE => {
            if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                let _ = window.hide();
            }
        }
        MENU_QUIT => app.exit(0),
        _ => {}
    }
}

fn on_tray_icon_event<R: Runtime>(tray: &tauri::tray::TrayIcon<R>, event: TrayIconEvent) {
    if let TrayIconEvent::Click {
        button,
        button_state,
        ..
    } = event
    {
        if button == MouseButton::Left && button_state == MouseButtonState::Up {
            let app = tray.app_handle();
            if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                // Toggle: hide when visible, show+focus otherwise.
                match window.is_visible() {
                    Ok(true) => {
                        let _ = window.hide();
                    }
                    _ => {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            }
        }
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use std::ffi::OsStr;
    use std::path::Path;

    #[test]
    fn white_and_black_icons_have_no_color() {
        for icon in [WHITE_ICON, BLACK_ICON] {
            assert!(icon
                .rgba()
                .as_chunks::<4>()
                .0
                .iter()
                .filter(|p| p[3] != 0)
                .all(|p| p[0] == p[1] && p[1] == p[2]));
        }
    }

    #[test]
    fn icon_styles_go_by_the_names_the_page_stores() {
        for (name, style) in [
            ("white", TrayIconStyle::White),
            ("black", TrayIconStyle::Black),
            ("purple", TrayIconStyle::Purple),
        ] {
            assert_eq!(
                serde_json::from_value::<TrayIconStyle>(name.into()).unwrap(),
                style
            );
        }
    }

    #[test]
    fn tray_cache_dir_needs_flatpak_id_and_absolute_cache_home() {
        // No FLATPAK_ID: keep the default location (a non-sandboxed
        // install must not change behavior), even with a cache home set,
        // which is the norm on Linux desktops.
        assert_eq!(
            flatpak_tray_cache_dir(None, Some(OsStr::new("/home/u/.cache"))),
            None
        );
        assert_eq!(
            flatpak_tray_cache_dir(Some(OsStr::new("")), Some(OsStr::new("/home/u/.cache"))),
            None
        );
        // Flatpak without a usable cache home: no override.
        assert_eq!(
            flatpak_tray_cache_dir(Some(OsStr::new("io.github.x.y")), None),
            None
        );
        assert_eq!(
            flatpak_tray_cache_dir(Some(OsStr::new("io.github.x.y")), Some(OsStr::new(""))),
            None
        );
        assert_eq!(
            flatpak_tray_cache_dir(
                Some(OsStr::new("io.github.x.y")),
                Some(OsStr::new(".cache"))
            ),
            None
        );
        // The real shape: flatpak sets both, dir gains the tray subdir.
        assert_eq!(
            flatpak_tray_cache_dir(
                Some(OsStr::new("io.github.x.y")),
                Some(OsStr::new("/home/u/.var/app/x.y/cache"))
            ),
            Some(Path::new("/home/u/.var/app/x.y/cache").join("tray-icon"))
        );
    }
}
