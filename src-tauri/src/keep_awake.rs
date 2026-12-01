//! Keeps the screen on and the computer awake while something plays.
//!
//! The webviews do this for a `<video>` of their own accord, each by its own
//! rules, and nothing does it for the native engine. So the app holds an
//! inhibitor itself while the setting allows it and any window reports playback.

use std::collections::HashSet;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::Duration;

use tauri::webview::{PageLoadEvent, PageLoadPayload};

/// How long a refused request waits for its next try: the desktop's service
/// may still be starting.
const RETRY: Duration = Duration::from_secs(60);

#[derive(Default)]
struct State {
    allowed: bool,
    /// Labels of the windows that play.
    playing: HashSet<String>,
}

impl State {
    fn wanted(&self) -> bool {
        self.allowed && !self.playing.is_empty()
    }
}

fn update(change: impl FnOnce(&mut State)) {
    static STATE: OnceLock<Mutex<State>> = OnceLock::new();
    static WORKER: OnceLock<Sender<bool>> = OnceLock::new();
    let mut state = STATE
        .get_or_init(Mutex::default)
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    change(&mut state);
    let worker = WORKER.get_or_init(|| {
        let (tx, rx) = channel();
        // Windows binds the request to the thread that made it, and D-Bus may
        // block, so a thread of its own owns the inhibitor.
        let _ = std::thread::Builder::new()
            .name("keep-awake".into())
            .spawn(move || work(rx));
        tx
    });
    // Sent under the lock: the worker sees the changes in order.
    let _ = worker.send(state.wanted());
}

fn work(changes: Receiver<bool>) {
    let mut wanted = false;
    let mut held: Option<platform::Inhibitor> = None;
    let mut warned = false;
    loop {
        let change = if wanted && held.is_none() {
            changes.recv_timeout(RETRY)
        } else {
            changes.recv().map_err(|_| RecvTimeoutError::Disconnected)
        };
        match change {
            Ok(next) => wanted = next,
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        if !wanted {
            held = None;
        } else if held.is_none() {
            match platform::Inhibitor::acquire() {
                Ok(inhibitor) => held = Some(inhibitor),
                Err(err) if !warned => {
                    warned = true;
                    eprintln!("[keep-awake] {err}");
                }
                Err(_) => {}
            }
        }
    }
}

/// The setting, sent by the main window.
#[tauri::command]
pub fn set_keep_awake(on: bool) {
    update(|state| state.allowed = on);
}

/// Whether the calling window plays something.
#[tauri::command]
pub fn note_playing(webview: tauri::Webview, playing: bool) {
    update(|state| {
        if playing {
            state.playing.insert(webview.label().to_string());
        } else {
            state.playing.remove(webview.label());
        }
    });
}

/// A page that loads anew plays nothing yet, whatever the one before it did.
pub fn on_page_load(webview: &tauri::Webview, payload: &PageLoadPayload) {
    if payload.event() == PageLoadEvent::Started {
        forget(webview.label());
    }
}

/// A destroyed window no longer plays; its page does not reliably get to say so.
pub fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if matches!(event, tauri::WindowEvent::Destroyed) {
        forget(window.label());
    }
}

fn forget(label: &str) {
    update(|state| {
        state.playing.remove(label);
    });
}

#[cfg(target_os = "linux")]
mod platform {
    use std::collections::HashMap;
    use std::time::Duration;

    use zbus::blocking::{connection::Builder, Connection};
    use zbus::zvariant::{OwnedObjectPath, Value};

    const APP: &str = "Kappastream";
    const REASON: &str = "Playing video";
    const SCREEN_SAVER: &str = "org.freedesktop.ScreenSaver";
    const PORTAL: &str = "org.freedesktop.portal.Desktop";
    /// The portal's "idle" flag: no screen blanking, no automatic suspend.
    const INHIBIT_IDLE: u32 = 8;

    enum Hold {
        ScreenSaver(u32),
        Portal(OwnedObjectPath),
    }

    /// Lasts as long as its bus connection does.
    pub struct Inhibitor {
        bus: Connection,
        hold: Hold,
    }

    impl Inhibitor {
        pub fn acquire() -> zbus::Result<Self> {
            let bus = Builder::session()?
                .method_timeout(Duration::from_secs(5))
                .build()?;
            // The Flatpak sandbox reaches only the portal.
            let hold = if crate::env_spawn::in_flatpak() {
                portal(&bus)?
            } else {
                screen_saver(&bus).or_else(|_| portal(&bus))?
            };
            Ok(Self { bus, hold })
        }
    }

    impl Drop for Inhibitor {
        fn drop(&mut self) {
            // Best effort: the connection closing ends it too.
            let _ = match &self.hold {
                Hold::ScreenSaver(cookie) => self.bus.call_method(
                    Some(SCREEN_SAVER),
                    "/org/freedesktop/ScreenSaver",
                    Some(SCREEN_SAVER),
                    "UnInhibit",
                    cookie,
                ),
                Hold::Portal(request) => self.bus.call_method(
                    Some(PORTAL),
                    request,
                    Some("org.freedesktop.portal.Request"),
                    "Close",
                    &(),
                ),
            };
        }
    }

    fn screen_saver(bus: &Connection) -> zbus::Result<Hold> {
        let reply = bus.call_method(
            Some(SCREEN_SAVER),
            "/org/freedesktop/ScreenSaver",
            Some(SCREEN_SAVER),
            "Inhibit",
            &(APP, REASON),
        )?;
        Ok(Hold::ScreenSaver(reply.body().deserialize()?))
    }

    fn portal(bus: &Connection) -> zbus::Result<Hold> {
        let options = HashMap::from([("reason", Value::from(REASON))]);
        let reply = bus.call_method(
            Some(PORTAL),
            "/org/freedesktop/portal/desktop",
            Some("org.freedesktop.portal.Inhibit"),
            "Inhibit",
            &("", INHIBIT_IDLE, options),
        )?;
        Ok(Hold::Portal(reply.body().deserialize()?))
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::ffi::{c_char, c_void, CStr};
    use std::ptr;

    type CFStringRef = *const c_void;

    const UTF8: u32 = 0x0800_0100;
    const LEVEL_ON: u32 = 255;
    /// Keeps the display on, and with it the system.
    const NO_DISPLAY_SLEEP: &CStr = c"PreventUserIdleDisplaySleep";
    const REASON: &CStr = c"Kappastream is playing video";

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFStringCreateWithCString(
            allocator: *const c_void,
            text: *const c_char,
            encoding: u32,
        ) -> CFStringRef;
        fn CFRelease(object: *const c_void);
    }

    #[link(name = "IOKit", kind = "framework")]
    extern "C" {
        fn IOPMAssertionCreateWithName(
            kind: CFStringRef,
            level: u32,
            name: CFStringRef,
            id: *mut u32,
        ) -> i32;
        fn IOPMAssertionRelease(id: u32) -> i32;
    }

    pub struct Inhibitor(u32);

    impl Inhibitor {
        pub fn acquire() -> Result<Self, String> {
            let mut id = 0;
            // SAFETY: both C strings are static and NUL-terminated, the
            // CFStrings are checked before use and released once, and `id`
            // outlives the call that writes it.
            let status = unsafe {
                let kind = CFStringCreateWithCString(ptr::null(), NO_DISPLAY_SLEEP.as_ptr(), UTF8);
                let name = CFStringCreateWithCString(ptr::null(), REASON.as_ptr(), UTF8);
                let status = if kind.is_null() || name.is_null() {
                    -1
                } else {
                    IOPMAssertionCreateWithName(kind, LEVEL_ON, name, &mut id)
                };
                for string in [kind, name] {
                    if !string.is_null() {
                        CFRelease(string);
                    }
                }
                status
            };
            if status == 0 {
                Ok(Self(id))
            } else {
                Err(format!("IOPMAssertionCreateWithName: {status}"))
            }
        }
    }

    impl Drop for Inhibitor {
        fn drop(&mut self) {
            // SAFETY: the id came from IOPMAssertionCreateWithName.
            unsafe { IOPMAssertionRelease(self.0) };
        }
    }
}

#[cfg(target_os = "windows")]
mod platform {
    const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
    const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;
    const ES_CONTINUOUS: u32 = 0x8000_0000;

    #[link(name = "kernel32")]
    extern "system" {
        fn SetThreadExecutionState(flags: u32) -> u32;
    }

    /// Belongs to the thread that acquired it.
    pub struct Inhibitor;

    impl Inhibitor {
        pub fn acquire() -> Result<Self, String> {
            // SAFETY: takes flags only; 0 reports a failure.
            let previous = unsafe {
                SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED)
            };
            if previous == 0 {
                Err("SetThreadExecutionState failed".into())
            } else {
                Ok(Self)
            }
        }
    }

    impl Drop for Inhibitor {
        fn drop(&mut self) {
            // SAFETY: takes flags only.
            unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::State;

    #[test]
    fn held_while_allowed_and_any_window_plays() {
        let mut state = State::default();
        state.playing.insert("main".into());
        assert!(!state.wanted(), "off until the page sends the setting");
        state.allowed = true;
        assert!(state.wanted());
        state.playing.insert("pip".into());
        state.playing.remove("main");
        assert!(state.wanted(), "the floating window still plays");
        state.playing.remove("pip");
        assert!(!state.wanted());
        state.playing.insert("main".into());
        state.allowed = false;
        assert!(!state.wanted());
    }
}
