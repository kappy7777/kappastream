// Windows native video surface for the mpv-embed engine.
//
// LAYERING: the same idea as linux.rs, built from window handles. Every
// engine gets a child window of the main window, its HOST, stacked at the
// bottom: below the WebView2 child, which covers the whole client area. The
// webview's background is transparent, so the page shows the host wherever
// it paints nothing (lib/native-aperture.svelte.ts), and all pointer input
// stays with the page. The main window itself stays opaque.
//
// mpv draws with its own video output (`wid`), not through the render API:
// it opens a child window inside the host and presents into that from its
// own threads. It treats `wid` as a window to FILL. It sizes its window to
// the host when it opens it, and follows the host's size from a hook it
// installs right after. So the host is placed here and mpv's window is left
// to mpv, except for a size change that falls between those two steps (see
// `fit_video`).
//
// THREADS: a window belongs to the thread that created it. Hosts are created,
// moved and destroyed on the main thread, where tauri runs the message loop.
//
// LIBRARY: libmpv-2.dll ships next to the executable and is delay-loaded
// (build.rs). It is mapped when the first engine is created, so an app that
// never uses the engine neither loads it nor depends on it to start.

use std::mem::size_of;
use std::os::windows::ffi::OsStrExt;
use std::path::PathBuf;
use std::ptr::{null, null_mut};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::time::Duration;

use libmpv2::MpvInitializer;
use tauri::{AppHandle, Manager};
use windows_sys::core::{w, PCWSTR};
use windows_sys::Win32::Foundation::{ERROR_MOD_NOT_FOUND, HWND, RECT};
use windows_sys::Win32::Graphics::Gdi::CreateSolidBrush;
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleHandleW, LoadLibraryExW, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR,
    LOAD_LIBRARY_SEARCH_SYSTEM32,
};
use windows_sys::Win32::UI::HiDpi::GetDpiForWindow;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, GetClientRect, GetWindow, RegisterClassExW,
    SetWindowPos, ShowWindow, GW_CHILD, HWND_BOTTOM, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE,
    SWP_NOOWNERZORDER, SWP_NOZORDER, SWP_SHOWWINDOW, SW_HIDE, WNDCLASSEXW, WS_CHILD,
    WS_CLIPCHILDREN,
};

use super::placement::{placement, Placement};
use super::{lock_or_recover, VideoSurface};

const LIBRARY: &str = "libmpv-2.dll";
const HOST_CLASS: PCWSTR = w!("kappastream-video-host");

/// The app's own copy of the library, named by its full path so that no other
/// libmpv on the search path can take its place.
fn library_path() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| format!("no executable path: {e}"))?;
    Ok(exe.with_file_name(LIBRARY))
}

/// Side-effect-free capability check behind `mpv_supported`: whether the
/// library is there. Loading it is left to the first engine.
pub(super) fn supported() -> Result<(), String> {
    if library_path()?.is_file() {
        Ok(())
    } else {
        Err(format!("{LIBRARY} is missing from the app's folder"))
    }
}

/// Map the library before the first libmpv call. The delay-load helper finds
/// a module that is already loaded by its name; left to load the library
/// itself, it would end the process on a failure instead of reporting one.
fn load_library() -> Result<(), String> {
    let path: Vec<u16> = library_path()?
        .as_os_str()
        .encode_wide()
        .chain(Some(0))
        .collect();
    // SAFETY: a NUL-terminated path that outlives the call. The module stays
    // loaded for the rest of the process, like the engines that use it.
    let module = unsafe {
        LoadLibraryExW(
            path.as_ptr(),
            null_mut(),
            LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
        )
    };
    if !module.is_null() {
        return Ok(());
    }
    let error = last_error();
    // Windows does not say which file it misses. The library needs one that is
    // not part of Windows: the Vulkan loader, installed by graphics drivers.
    if error.raw_os_error() == Some(ERROR_MOD_NOT_FOUND as i32) && supported().is_ok() {
        return Err(format!(
            "{LIBRARY} needs vulkan-1.dll, which comes with the graphics driver"
        ));
    }
    Err(format!("could not load {LIBRARY}: {error}"))
}

fn last_error() -> std::io::Error {
    std::io::Error::last_os_error()
}

/// What the surface should look like. Every change is recorded here and then
/// applied as a whole on the main thread, so calls from different threads
/// cannot leave an outdated state on screen.
#[derive(Default)]
struct Wanted {
    visible: bool,
    /// The page's rect in logical px, None until it reports one.
    rect: Option<(i32, i32, i32, i32)>,
}

struct Host {
    /// Window handles are plain values, kept as integers to cross threads.
    /// Only the main thread passes them to calls that change a window.
    parent: isize,
    window: isize,
    wanted: Mutex<Wanted>,
    /// What is on screen: None while hidden.
    placed: Mutex<Option<Placement>>,
}

impl Host {
    /// Bring the host in line with `wanted`. Main thread only. No lock is held
    /// across a window call: one that waits for another thread handles incoming
    /// messages meanwhile, and a resize among them would end up here again.
    fn apply(&self) {
        let window = self.window as HWND;
        let target = self.target();
        let previous = std::mem::replace(&mut *lock_or_recover(&self.placed), target);
        let Some(target) = target else {
            if previous.is_some() {
                // SAFETY: a window call on the thread that owns the window; a
                // handle that is gone only makes it fail.
                unsafe { ShowWindow(window, SW_HIDE) };
            }
            return;
        };
        if previous != Some(target) {
            // SAFETY: as above. HWND_BOTTOM every time keeps the video under
            // the webview, whatever reordered the windows in between.
            let moved = unsafe {
                SetWindowPos(
                    window,
                    HWND_BOTTOM,
                    target.x,
                    target.y,
                    target.w,
                    target.h,
                    SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_SHOWWINDOW,
                )
            };
            if moved == 0 {
                eprintln!("[mpv] could not place the video window: {}", last_error());
                *lock_or_recover(&self.placed) = None;
                return;
            }
        }
        fit_video(window);
    }

    /// Where the host belongs, None while it is hidden.
    fn target(&self) -> Option<Placement> {
        let (visible, rect) = {
            let wanted = lock_or_recover(&self.wanted);
            (wanted.visible, wanted.rect)
        };
        if !visible {
            return None;
        }
        let parent = self.parent as HWND;
        let client = client_size(parent);
        Some(match rect {
            Some(rect) => placement(rect, device_scale(parent), client),
            // No rect yet: the whole client area, as at creation.
            None => placement((0, 0, client.0, client.1), 1.0, client),
        })
    }
}

/// Size mpv's window to the host if the two differ. mpv does this itself on
/// every size change, except for one that arrives after it opened its window
/// and before its hook is in place; the next one might never come.
fn fit_video(host: HWND) {
    // SAFETY: window calls on handles that may be gone, which only makes them
    // fail. mpv's window lives on mpv's thread, so it is asked to move
    // (SWP_ASYNCWINDOWPOS): waiting for that thread could block this one.
    unsafe {
        let video = GetWindow(host, GW_CHILD);
        if video.is_null() {
            return;
        }
        let size = client_size(host);
        if client_size(video) != size {
            SetWindowPos(
                video,
                null_mut(),
                0,
                0,
                size.0,
                size.1,
                SWP_ASYNCWINDOWPOS | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOZORDER,
            );
        }
    }
}

fn client_size(window: HWND) -> (i32, i32) {
    let mut rect = RECT::default();
    // SAFETY: a query into a local struct, left at zero if it fails.
    unsafe { GetClientRect(window, &mut rect) };
    (rect.right, rect.bottom)
}

/// Physical pixels per logical pixel on the display the window is on.
fn device_scale(window: HWND) -> f64 {
    // SAFETY: a query on a window handle, 0 for an invalid one.
    match unsafe { GetDpiForWindow(window) } {
        0 => 1.0,
        dpi => f64::from(dpi) / 96.0,
    }
}

pub(super) struct WindowsSurface {
    app: AppHandle,
    host: Arc<Host>,
}

impl WindowsSurface {
    /// The options that make a core draw into this surface. Set before the
    /// core starts: `wid` is read when the video output opens its window.
    pub(super) fn configure(&self, init: &MpvInitializer) -> libmpv2::Result<()> {
        init.set_property("vo", "gpu-next")?;
        init.set_property("gpu-api", "d3d11")?;
        // The unsigned 32-bit form the option asks for: handles have no more
        // significant bits, and a negative value has a meaning of its own.
        init.set_property("wid", i64::from(self.host.window as u32))?;
        // mpv's own text on the video; the page has all the controls.
        init.set_property("osd-level", 0i64)?;
        Ok(())
    }

    fn update(&self, change: impl FnOnce(&mut Wanted)) {
        change(&mut lock_or_recover(&self.host.wanted));
        self.reapply();
    }

    fn reapply(&self) {
        let host = Arc::clone(&self.host);
        let _ = self.app.run_on_main_thread(move || host.apply());
    }
}

impl VideoSurface for WindowsSurface {
    /// Shown before mpv opens its window, not only with the first frame: mpv
    /// then presents into a visible window of the right size from the start.
    /// The page covers the host until it opens the hole.
    fn prepare(&self) {
        self.update(|wanted| wanted.visible = true);
    }

    fn show(&self) {
        self.update(|wanted| wanted.visible = true);
    }

    fn hide(&self) {
        self.update(|wanted| wanted.visible = false);
    }

    fn set_rect(&self, x: i32, y: i32, w: i32, h: i32) {
        self.update(|wanted| wanted.rect = Some((x, y, w, h)));
    }

    fn window_changed(&self) {
        self.reapply();
    }
}

impl Drop for WindowsSurface {
    /// Only when the core fails to start: an engine that came up is kept for
    /// the rest of the process.
    fn drop(&mut self) {
        let window = self.host.window;
        let _ = self.app.run_on_main_thread(move || {
            // SAFETY: the thread that created the window destroys it.
            unsafe { DestroyWindow(window as HWND) };
        });
    }
}

/// Build one engine's surface. Runs before the core exists, off the main
/// thread, and waits for the main thread to create the host.
pub(super) fn create(app: &AppHandle) -> Result<WindowsSurface, String> {
    load_library()?;
    let window = app
        .get_webview_window(crate::tray::MAIN_WINDOW)
        .ok_or("main window not found")?;
    make_page_see_through(window.as_ref())?;
    let parent = window
        .hwnd()
        .map_err(|e| format!("no main window handle: {e}"))?
        .0 as isize;
    let (tx, rx) = mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(create_host(parent as HWND).map(|window| window as isize));
    })
    .map_err(|e| format!("main thread dispatch failed: {e}"))?;
    let window = rx
        .recv_timeout(Duration::from_secs(10))
        .map_err(|_| "surface init timed out (main thread stuck?)".to_string())??;
    Ok(WindowsSurface {
        app: app.clone(),
        host: Arc::new(Host {
            parent,
            window,
            wanted: Mutex::default(),
            placed: Mutex::default(),
        }),
    })
}

/// Give the webview a transparent background and the window under it a black
/// one. Once for all engines: each call repaints the whole window, over the
/// tiles that already play. (Callers are serialized by `ensure_engine`.)
fn make_page_see_through(webview: &tauri::Webview) -> Result<(), String> {
    static DONE: OnceLock<()> = OnceLock::new();
    if DONE.get().is_some() {
        return Ok(());
    }
    // The window's background shows at the video's edges whenever the page and
    // the video change size a frame apart, and it is white unless one is set.
    webview
        .window()
        .set_background_color(Some(tauri::window::Color(0, 0, 0, 255)))
        .map_err(|e| format!("window background color failed: {e}"))?;
    webview
        .set_background_color(Some(tauri::webview::Color(0, 0, 0, 0)))
        .map_err(|e| format!("webview background color failed: {e}"))?;
    let _ = DONE.set(());
    Ok(())
}

/// Create a host, hidden, as large as the main window: mpv must not find a
/// tiny window if it opens its own before the page reported a rect.
fn create_host(parent: HWND) -> Result<HWND, String> {
    register_host_class()?;
    let (w, h) = client_size(parent);
    // SAFETY: a registered class, valid strings, and a parent owned by this
    // thread. WS_CLIPSIBLINGS is left out on purpose: the webview covers the
    // whole window, and the style would cut that area out of the host.
    let host = unsafe {
        CreateWindowExW(
            0,
            HOST_CLASS,
            w!(""),
            WS_CHILD | WS_CLIPCHILDREN,
            0,
            0,
            w.max(1),
            h.max(1),
            parent,
            null_mut(),
            GetModuleHandleW(null()),
            null(),
        )
    };
    if host.is_null() {
        return Err(format!(
            "could not create the video window: {}",
            last_error()
        ));
    }
    Ok(host)
}

/// Once per process. Black is what a host shows until mpv's window covers it.
fn register_host_class() -> Result<(), String> {
    static REGISTERED: OnceLock<Result<(), String>> = OnceLock::new();
    REGISTERED
        .get_or_init(|| {
            // SAFETY: a fully initialized class description. The class keeps
            // the brush for as long as the process runs.
            let atom = unsafe {
                RegisterClassExW(&WNDCLASSEXW {
                    cbSize: size_of::<WNDCLASSEXW>() as u32,
                    lpfnWndProc: Some(DefWindowProcW),
                    hInstance: GetModuleHandleW(null()),
                    hbrBackground: CreateSolidBrush(0),
                    lpszClassName: HOST_CLASS,
                    ..Default::default()
                })
            };
            if atom == 0 {
                return Err(format!(
                    "could not register the video window class: {}",
                    last_error()
                ));
            }
            Ok(())
        })
        .clone()
}
