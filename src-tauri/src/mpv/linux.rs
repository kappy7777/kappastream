// Linux (GTK3) native video surface for the mpv-embed engine.
//
// THE ACTUAL WIDGET TREE (verified against tauri-runtime-wry 2.12.2 + wry
// 0.57.0 sources, which build the main webview via `build_gtk(vbox)` where
// `vbox` is tao's window-default vertical GtkBox):
//
//   gtk::ApplicationWindow            (tao)
//   └─ gtk::Box (vertical)            (tao's default_vbox)
//      └─ webkit2gtk::WebView         (wry, pack_start'ed, expand+fill)
//
// The reparent (all on the GTK main thread, once, at engine init) — the
// video sits BELOW the page:
//   1. create a GtkOverlay; its BASE child is an opaque black DrawingArea
//      (the "floor") that guarantees the window stays compositor-opaque
//      everywhere — no desktop-through transparency exists at any layer,
//   2. add ONE full-size GtkFixed as the overlay's first overlay child —
//      the video layer — and place every engine's GtkEventBox (own
//      GdkWindow, wrapping the GtkGLArea mpv renders into) inside that
//      Fixed via put()/move_(). GtkFixed is THE positioning container
//      here, chosen against the overlay's own child placement after
//      reading gtkoverlay.c: gtk_overlay_child_allocate() calls
//      gdk_window_move_resize() on each visible child's per-child
//      GdkWindow on EVERY allocation pass, re-defaulting it to the
//      computed halign/valign spot — a correction hook only survives that
//      if the child's size-allocate re-emits, which gtk skips for
//      unchanged allocations. With several equal-sized video quadrants
//      that stranded bottom-row surfaces at the default (0,0) spot (the
//      "tiles render in the top row" round). GtkFixed instead positions
//      children THROUGH their allocation (gtk_fixed_size_allocate →
//      gtk_widget_size_allocate at (child.x, child.y)) — the allocation IS
//      the position, nothing ever re-defaults the window, and an unchanged
//      allocation short-circuit leaves the window exactly where it already
//      is.
//   3. add tao's VBOX (the webview's own parent — the webview widget itself
//      is NEVER unparented) as the overlay's SECOND overlay child on top of
//      the video Fixed, expanding to fill the overlay. The webview's
//      background color is set to RGBA(0,0,0,0) at runtime (its backing
//      layer is the only transparent thing in the stack). Detaching the
//      webview from the vbox instead — reparenting the webview widget
//      itself — drags WebKitGTK through its own hierarchy-changed path and
//      the rebuilt accelerated surface comes up OPAQUE (measured 2026-10-17:
//      audio + pointer forwarding fine, the page's aperture painted the
//      black floor over the video); moving the passive vbox keeps the
//      webview's own widget state untouched.
//   4. REPLACE THE WINDOW'S CHILD: window.remove(vbox) BEFORE the
//      overlay.add_overlay(vbox) above (a container refuses a widget that
//      still has a parent), then window.add(overlay), and give the GTK
//      window itself an opaque black CSS background so a resize's newly
//      exposed area can never flash the desktop (belt and suspenders under
//      the floor).
// tauri's undecorated-resize handler resolves the webview's toplevel on
// every pointer event (`webview.toplevel()` in tauri-runtime-wry's
// undecorated_resizing.rs), so the deeper nesting this bootstrap creates
// (webview → vbox → GtkOverlay → window) leaves it working: tauri's
// built-in edge resize and its resize cursors stay live once the engine
// has booted, coexisting with the app's own .rz edge handles (App.svelte
// → startResizeDragging) exactly as in hls mode, where nothing is
// reparented. (tauri-runtime-wry 2.12.2 resolved exactly two parents up
// instead, and this nesting broke that walk; 2.12.3 switched to toplevel
// resolution.)
//
// WHY BELOW works now (and the old above-page design existed at all): the
// pre-2026-10 attempts at web-UI-over-video tried DESKTOP-through
// transparency (transparent OS window + transparent page) — that is the
// path WebKitGTK cannot do on this stack (never-clearing smears,
// accumulating tint). The intra-window layout above never shows the
// desktop: the floor is opaque, the webview composites its page over its
// own alpha-0 backing, and wherever the PAGE does not paint (the
// "aperture" the frontend carves around the video rect), the video
// sibling underneath shows through. The frontend owns the aperture: it
// keeps the page's painted chrome opaque right up to the video edge
// (backdrop panels cut around the rect, see src/lib/native-aperture) so
// the app is pixel-identical to the hls.js engine outside the video. The
// same mechanism Stremio ships (GTK4/WebKitGTK 6) and the tauri-plugin-video
// project validated on this exact stack (2026-10).
//
// Because the webview is the TOPMOST child, ALL pointer input reaches the
// page natively — no input shapes, no pass-through, and the existing HTML
// click/wheel/dblclick handlers work exactly as on the hls.js path. Page
// UI (dialogs, dropdowns, tooltips, toasts) renders above the video by
// DOM order alone.
//
// PAINTING stays on the GPU. Left to itself GTK3 draws bottom to top: the
// floor and the window background are filled in software, the part of that
// software surface over the video is cleared again once the GLArea has
// painted, and because the webview's texture has alpha the whole of it is
// uploaded to be blended under the page. That is several window-sized fills
// plus a window-sized upload for every frame of the page, which at 4K does
// not fit into a 60 Hz frame: the window drops to every second one and each
// animation with it. So the floor and the video are drawn from GL inside the
// webview's own draw pass, right before WebKit's (draw_beneath): GDK then
// has the whole window flushed to GL and nothing left to fill or upload.
// That only holds while WebKit paints the page through GL too: what it draws
// in software (X11, or with its DMA-BUF renderer off) would never reach the
// screen over a flushed window. So the ordinary painting is the starting
// point, and it comes back the moment the page is not GL (page_paint.rs).
//
// mpv renders through the render API into the GLArea's framebuffer on the
// GLArea's `render` signal: GTK binds the area's own FBO before emitting it,
// so the draw-FBO binding is read via glGetIntegerv and handed to mpv
// together with the pixel size (allocation × scale factor) and flip_y=true
// (GL renders Y-up, video is Y-down). mpv's update callback marshals to the
// main thread and calls queue_render(); GTK/GL is never touched from mpv's
// threads.
//
// GL symbols are resolved through a dlopened libGL.so.1 / libOpenGL.so.0 —
// on GLVND systems (every modern distro) both export the RAW gl* entry
// points as real FUNC symbols that dispatch on the current context, which
// is exactly the loader mpv's render API needs. Deliberately NOT libepoxy:
// Debian's 1.5.10 has no generic epoxy_get_proc_address at all, and its
// per-function exports are lazy 8-byte pointer CELLS (OBJECT symbols in
// .data), not callable symbols — unusable as mpv's loader without ABI
// games. (This bit the first shipped build as "libepoxy.so.0 is missing
// epoxy_get_proc_address".)

use std::ffi::{c_int, c_void};
use std::sync::mpsc;
use std::time::Duration;

use gtk::prelude::*;
use libmpv2::render::{OpenGLInitParams, RenderParam, RenderParamApiType};
use libmpv2::Mpv;
use tauri::{AppHandle, Manager};

use super::VideoSurface;

// GL_DRAW_FRAMEBUFFER_BINDING (== GL_FRAMEBUFFER_BINDING, 0x8CA6): the FBO
// GTK bound for this GLArea's render pass.
const GL_DRAW_FRAMEBUFFER_BINDING: i32 = 0x8CA6;

// For the floor texture.
const GL_TEXTURE: i32 = 0x1702;
const GL_TEXTURE_2D: u32 = 0x0DE1;
const GL_TEXTURE_MAG_FILTER: u32 = 0x2800;
const GL_TEXTURE_MIN_FILTER: u32 = 0x2801;
const GL_NEAREST: i32 = 0x2600;
const GL_UNPACK_ALIGNMENT: u32 = 0x0CF5;
const GL_RGB: u32 = 0x1907;
const GL_RGB8: i32 = 0x8051;
const GL_UNSIGNED_BYTE: u32 = 0x1401;

// ---------------------------------------------------------------------------
// GL symbol resolution (GLVND libGL / libOpenGL)

/// A dlopened GL provider, leaked for the process lifetime. Only `libGL.so.1`
/// and `libOpenGL.so.0` are tried, in that order; the first whose raw `gl*`
/// ABI checks out wins (a stub or unexpectedly minimal library must not
/// become mpv's GL loader). Shared by EVERY engine surface (one dlopen);
/// cloned per render context (it is just the leaked library reference).
#[derive(Clone)]
pub(super) struct GlLib {
    lib: &'static libloading::Library,
}

impl GlLib {
    fn load() -> Result<Self, String> {
        let mut errors: Vec<String> = Vec::new();
        for name in ["libGL.so.1", "libOpenGL.so.0"] {
            // SAFETY: dlopen of a system library; single call at engine init.
            let lib = match unsafe { libloading::Library::new(name) } {
                Ok(lib) => Box::leak(Box::new(lib)),
                Err(e) => {
                    errors.push(format!("{name}: {e}"));
                    continue;
                }
            };
            // SAFETY: lookups only, against the leaked library.
            let has =
                |sym: &[u8]| -> bool { unsafe { lib.get::<unsafe extern "C" fn()>(sym) }.is_ok() };
            // Both entry points the engine itself resolves must be present:
            // glGetString is mpv's loader probe, glGetIntegerv feeds the
            // render callbacks. A library missing either is not usable.
            if has(b"glGetString") && has(b"glGetIntegerv") {
                return Ok(GlLib { lib });
            }
            errors.push(format!("{name}: exports no raw gl* entry points"));
        }
        Err(format!("no usable GL library ({})", errors.join("; ")))
    }

    fn get(&self, name: &str) -> *mut c_void {
        // A plain dlsym: GLVND's gl* trampolines dispatch on the CURRENT
        // context, so the same lookup serves both mpv's loader and our own
        // glGetIntegerv. Unknown names resolve to null (mpv handles that).
        // SAFETY: lookups only, against the leaked library.
        unsafe { self.lib.get::<unsafe extern "C" fn()>(name.as_bytes()) }
            .map(|f| *f as *mut c_void)
            .unwrap_or(std::ptr::null_mut())
    }
}

/// mpv's GL loader — called for every GL symbol the renderer needs.
fn mpv_get_proc_address(ctx: &GlLib, name: &str) -> *mut c_void {
    ctx.get(name)
}

type GlGetIntegervFn = unsafe extern "C" fn(c_int, *mut c_int);

/// The GL calls the render path needs (read the bound draw FBO), resolved
/// once at the first surface init and only ever called on the main thread
/// from a GLArea render callback. `None` until then.
static GL_GET_INTEGERV: std::sync::OnceLock<GlGetIntegervFn> = std::sync::OnceLock::new();

/// The shared GLVND provider (see `GlLib`). Every engine's render context
/// resolves its symbols through this one dlopen.
static GL_LIB: std::sync::OnceLock<GlLib> = std::sync::OnceLock::new();

fn gl_lib() -> Result<&'static GlLib, String> {
    if let Some(gl) = GL_LIB.get() {
        return Ok(gl);
    }
    let gl = GlLib::load()?;
    let _ = GL_LIB.set(gl);
    Ok(GL_LIB.get().expect("GL provider just set"))
}

/// Side-effect-free capability check behind `mpv_supported`: ONLY the GL
/// provider probe (`gl_lib` — dlopen/dlsym, no GL calls). No GTK, no GL
/// context, no mpv core, no setlocale, no MPRIS, so a Settings panel opened
/// with the engine toggle OFF never flips the window into the native-overlay
/// layout. Warms the shared `GL_LIB` cache, which the first real engine
/// then reuses.
pub(super) fn gl_supported() -> Result<(), String> {
    gl_lib().map(|_| ())
}

// ---------------------------------------------------------------------------
// Widget handles across threads

/// A GTK widget reference made Send. GTK is single-threaded; these handles
/// only ever travel INTO a main-thread dispatch (run_on_main_thread /
/// glib invoke), where — and only where — `with` unwraps them. Unwrapping on
/// any other thread would be UB.
struct MainThread<T>(T);
unsafe impl<T> Send for MainThread<T> {}
unsafe impl<T> Sync for MainThread<T> {}
impl<T: Clone> Clone for MainThread<T> {
    fn clone(&self) -> Self {
        // For GTK widgets this is the gtk-rs refcount bump (atomic), safe on
        // any thread — the wrapper's Send/Sync claims cover exactly this.
        MainThread(self.0.clone())
    }
}

impl<T> MainThread<T> {
    /// Unwrap ON the dispatch thread. A method call on the whole value also
    /// defeats edition-2021 precise closure capture (a bare `wrapper.0` use
    /// would capture the raw widget and strip the Send wrapper).
    fn with<R>(self, f: impl FnOnce(T) -> R) -> R {
        f(self.0)
    }
}

/// The one-time widget-tree bootstrap (see the module header): the
/// GtkOverlay the webview was reparented into, plus the ONE full-size
/// GtkFixed carrying every engine's EventBox (the positioning container).
/// Created by the FIRST engine's surface init; every later engine
/// (multi-view tiles) only puts its EventBox into the SAME Fixed — the
/// reparent itself must run exactly once or the second
/// `window.remove(vbox)` would misfire.
struct OverlayBootstrap {
    overlay: MainThread<gtk::Overlay>,
    fixed: MainThread<gtk::Fixed>,
}
static OVERLAY_BOOTSTRAP: std::sync::OnceLock<OverlayBootstrap> = std::sync::OnceLock::new();

// ---------------------------------------------------------------------------
// Painting beneath the page

/// One black pixel without alpha, repeated over the window. Set once the
/// first engine's GL context exists; the window's GL contexts all share it.
static FLOOR_TEXTURE: std::sync::OnceLock<u32> = std::sync::OnceLock::new();

/// The floor texture while the floor and the videos are drawn in the
/// webview's pass; `None` while GTK paints the stack the ordinary way.
fn gl_floor() -> Option<u32> {
    if !crate::page_paint::in_gl() {
        return None;
    }
    FLOOR_TEXTURE.get().copied()
}

/// Create the floor texture in the current GL context.
fn create_floor_texture(gl: &GlLib) -> Option<u32> {
    type GenTextures = unsafe extern "C" fn(c_int, *mut u32);
    type BindTexture = unsafe extern "C" fn(u32, u32);
    type PixelStorei = unsafe extern "C" fn(u32, c_int);
    type TexParameteri = unsafe extern "C" fn(u32, u32, c_int);
    type TexImage2D =
        unsafe extern "C" fn(u32, c_int, c_int, c_int, c_int, c_int, u32, u32, *const c_void);

    let symbols = [
        gl.get("glGenTextures"),
        gl.get("glBindTexture"),
        gl.get("glPixelStorei"),
        gl.get("glTexParameteri"),
        gl.get("glTexImage2D"),
    ];
    if symbols.iter().any(|symbol| symbol.is_null()) {
        return None;
    }
    let black = [0u8; 4];
    let mut texture = 0u32;
    // SAFETY: non-null dlsym results for the documented signatures, called
    // with a current context; the pixel outlives the upload.
    unsafe {
        let gen_textures: GenTextures = std::mem::transmute(symbols[0]);
        let bind_texture: BindTexture = std::mem::transmute(symbols[1]);
        let pixel_store: PixelStorei = std::mem::transmute(symbols[2]);
        let tex_parameter: TexParameteri = std::mem::transmute(symbols[3]);
        let tex_image: TexImage2D = std::mem::transmute(symbols[4]);
        gen_textures(1, &mut texture);
        bind_texture(GL_TEXTURE_2D, texture);
        pixel_store(GL_UNPACK_ALIGNMENT, 4);
        tex_parameter(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
        tex_parameter(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
        tex_image(
            GL_TEXTURE_2D,
            0,
            GL_RGB8,
            1,
            1,
            0,
            GL_RGB,
            GL_UNSIGNED_BYTE,
            black.as_ptr().cast(),
        );
        bind_texture(GL_TEXTURE_2D, 0);
    }
    (texture != 0).then_some(texture)
}

/// Draw the floor and every shown video where the webview is about to draw
/// the page (see the module header). `gtk_widget_draw` marks the cairo
/// context as drawn by hand, which keeps GTK from treating the video as
/// something the next widget has to be blended over in software.
fn draw_beneath(
    webview: &webkit2gtk::WebView,
    fixed: &gtk::Fixed,
    context: &gtk::cairo::Context,
    floor: u32,
) {
    let Some(window) = webview.window() else {
        return;
    };
    let scale = webview.scale_factor();
    let alloc = webview.allocation();
    // SAFETY: the texture is never deleted and belongs to this window's
    // share group; the pass runs inside GTK's paint.
    unsafe {
        context.draw_from_gl(
            &window,
            floor as i32,
            GL_TEXTURE,
            scale,
            0,
            0,
            alloc.width() * scale,
            alloc.height() * scale,
        );
    }
    for video_box in fixed.children() {
        let Some(area) = video_box
            .downcast_ref::<gtk::EventBox>()
            .and_then(|video_box| video_box.child())
        else {
            continue;
        };
        if !area.is_drawable() {
            continue;
        }
        let Some((x, y)) = area.translate_coordinates(webview, 0, 0) else {
            continue;
        };
        let _ = context.save();
        context.translate(f64::from(x), f64::from(y));
        area.draw(context);
        let _ = context.restore();
    }
}

// ---------------------------------------------------------------------------
// The surface

pub(super) struct LinuxSurface {
    app: AppHandle,
    fixed: MainThread<gtk::Fixed>,
    video_box: MainThread<gtk::EventBox>,
    gl_area: MainThread<gtk::GLArea>,
    /// Last rect pushed by the frontend (see `SurfaceRect`; the initial
    /// sentinel means no rect yet). The frontend pushes the rect on every
    /// coalesced scroll/resize/zoom tick; applying an identical rect would
    /// queue a pointless relayout each time, so identical pushes are
    /// dropped in set_rect.
    last_rect: std::sync::Arc<std::sync::Mutex<SurfaceRect>>,
    /// Whether the video surface is currently shown. Guards the show path:
    /// the event thread reveals the surface on EVERY PlaybackRestart (seek,
    /// unpause, …), and each show dispatches to the GTK main thread — the
    /// flag collapses the repeats to one dispatch per reveal. Written only
    /// by the dispatch closures at EXECUTION time, so it always mirrors the
    /// box's actual state even when dispatches land out of order.
    shown: std::sync::Arc<std::sync::atomic::AtomicBool>,
    /// The WANTED visibility, written at DECISION time (both decision sites
    /// hold the engines lock) and re-read inside the dispatch closures. A
    /// show/hide pair dispatched out of decision order then self-corrects:
    /// the staler closure sees the newer decision's flag and skips, so the
    /// surface can never end up contrary to the latest visibility decision
    /// because two dispatches raced.
    want_visible: std::sync::Arc<std::sync::atomic::AtomicBool>,
}

/// (x, y, w, h) — the surface rect in window-relative logical px.
type SurfaceRect = (i32, i32, i32, i32);

impl VideoSurface for LinuxSurface {
    fn show(&self) {
        self.want_visible
            .store(true, std::sync::atomic::Ordering::Release);
        if self.shown.load(std::sync::atomic::Ordering::Acquire) {
            return;
        }
        let video_box = MainThread(self.video_box.0.clone());
        let area = MainThread(self.gl_area.0.clone());
        let rect = self.last_rect.clone();
        let want = self.want_visible.clone();
        let shown = self.shown.clone();
        let _ = self.app.run_on_main_thread(move || {
            // Superseded before this dispatch ran: a later hide decision
            // flipped the flag — applying this stale show would reveal a
            // surface the latest decision already retired.
            if !want.load(std::sync::atomic::Ordering::Acquire) {
                return;
            }
            video_box.with(|video_box| {
                area.with(|area| {
                    // show_all: also reveals the GLArea inside (it stays
                    // hidden until the first frame presents). Showing the
                    // EventBox queues a Fixed relayout, which allocates it
                    // at its stored (x, y) — and if a rect is already
                    // known, the box's own window is ALSO moved directly so
                    // the reveal lands in place without waiting for the
                    // queued relayout (see set_rect).
                    video_box.show_all();
                    let (x, y, w, h) = *super::lock_or_recover(&rect);
                    if x >= 0 && video_box.is_mapped() {
                        if let Some(win) = video_box.window() {
                            if win.parent().is_some() {
                                win.move_resize(x, y, w.max(1), h.max(1));
                            }
                        }
                    }
                    area.queue_render();
                });
            });
            shown.store(true, std::sync::atomic::Ordering::Release);
        });
    }

    fn hide(&self) {
        self.want_visible
            .store(false, std::sync::atomic::Ordering::Release);
        let video_box = MainThread(self.video_box.0.clone());
        let want = self.want_visible.clone();
        let shown = self.shown.clone();
        let _ = self.app.run_on_main_thread(move || {
            // Superseded before this dispatch ran: a later show decision
            // flipped the flag — hiding would conceal a surface the
            // latest decision wants shown.
            if want.load(std::sync::atomic::Ordering::Acquire) {
                return;
            }
            video_box.with(|video_box| video_box.hide());
            shown.store(false, std::sync::atomic::Ordering::Release);
        });
    }

    fn set_rect(&self, x: i32, y: i32, w: i32, h: i32) {
        {
            let mut last = super::lock_or_recover(&self.last_rect);
            if *last == (x, y, w, h) {
                return;
            }
            *last = (x, y, w, h);
        }
        let fixed = MainThread(self.fixed.0.clone());
        let video_box = MainThread(self.video_box.0.clone());
        let area = MainThread(self.gl_area.0.clone());
        let _ = self.app.run_on_main_thread(move || {
            fixed.with(|fixed| {
                video_box.with(|video_box| {
                    area.with(|area| {
                        // GtkFixed IS the positioning container: move_
                        // stores (x, y) and queues a relayout that
                        // allocates the EventBox there. The size request
                        // drives the allocation SIZE (and with it the
                        // GLArea → FBO). Both take effect whether the box
                        // is hidden (stored, applied when shown) or
                        // already mapped. NEGATIVE x/y are valid and
                        // load-bearing: the page can scroll the video rect
                        // past the window edge (down to the channel-content
                        // page), and the surface must slide out WITH it —
                        // the GdkWindow is simply clipped by its parent.
                        // Clamping to 0 here pinned the video at the
                        // window border, covering the content the user
                        // scrolled to. Only the SIZE is clamped (a 0-size
                        // GLArea would break the FBO path).
                        fixed.move_(&video_box, x, y);
                        video_box.set_size_request(w.max(1), h.max(1));
                        // Belt and suspenders: a MAPPED box's own GdkWindow
                        // is also moved DIRECTLY, so the new position lands
                        // even if the queued relayout would not re-emit
                        // size-allocate for it (unchanged allocation). The
                        // Fixed's own allocation path agrees with this
                        // position — the two never fight, they assert the
                        // same rect.
                        if video_box.is_mapped() {
                            if let Some(win) = video_box.window() {
                                if win.parent().is_some() {
                                    win.move_resize(x, y, w.max(1), h.max(1));
                                }
                            }
                        }
                        video_box.queue_resize();
                        area.queue_render();
                    });
                });
            });
        });
    }
}

/// Build one engine's surface. The FIRST call performs the one-time widget
/// reparent (webview → GtkOverlay as the window's direct child); every call
/// (including the first) then adds a per-engine EventBox+GLArea overlay
/// child, wires the GLArea render signal to a render context created on that
/// area's own GL context, and hands back a handle. Runs its GTK work inside
/// `with_webview` (main thread) and blocks on the result.
pub(super) fn create(
    app: &AppHandle,
    mpv: &'static Mpv,
    _id: u32,
) -> Result<Box<dyn VideoSurface>, String> {
    let window = app
        .get_webview_window(crate::tray::MAIN_WINDOW)
        .ok_or("main window not found")?;
    // The webview's backing layer must composite with alpha for the video
    // beneath to show through the page's aperture. WebKitGTK derives its
    // accelerated surface's format from the background it sees, so this is
    // the Tauri-level call (webview base color AND the window's own
    // background) dispatched BEFORE the reparent below — the message queue
    // processes it ahead of the with_webview dispatch.
    window
        .set_background_color(Some(tauri::webview::Color(0, 0, 0, 0)))
        .map_err(|e| format!("webview background color failed: {e}"))?;
    let (tx, rx) = mpsc::channel();
    let app_handle = app.clone();
    window
        .with_webview(move |webview| {
            let result = init_on_main_thread(webview.inner(), mpv, app_handle);
            let _ = tx.send(result);
        })
        .map_err(|e| format!("with_webview dispatch failed: {e}"))?;
    let surface = rx
        .recv_timeout(Duration::from_secs(10))
        .map_err(|_| "surface init timed out (GTK main thread stuck?)".to_string())??;
    Ok(Box::new(surface))
}

/// One engine's surface bootstrap, executed on the GTK main thread.
fn init_on_main_thread(
    webview: webkit2gtk::WebView,
    mpv: &'static Mpv,
    app: AppHandle,
) -> Result<LinuxSurface, String> {
    use webkit2gtk::WebViewExt;
    let gl = gl_lib()?;

    // ---- one-time reparent (first engine only; see OVERLAY_BOOTSTRAP) ----
    let (_overlay, fixed) = if let Some(bootstrap) = OVERLAY_BOOTSTRAP.get() {
        (
            bootstrap.overlay.clone().with(|overlay| overlay),
            bootstrap.fixed.clone().with(|fixed| fixed),
        )
    } else {
        // The tree MUST match what tao/wry build today (see the module
        // header). A dynamic check keeps a future layout change a clear
        // error instead of silent breakage.
        let parent = webview
            .parent()
            .ok_or("webview has no parent widget (tao/wry layout changed?)")?;
        let vbox = parent
            .downcast_ref::<gtk::Box>()
            .ok_or("webview parent is not the expected GtkBox (tao/wry layout changed?)")?
            .clone();

        // The GtkWindow owning tao's vbox — its GtkBin child slot is what the
        // overlay takes over below.
        let window = vbox
            .parent()
            .and_then(|w| w.downcast_ref::<gtk::Window>().cloned())
            .ok_or("tao vbox's parent is not a GtkWindow (tao/wry layout changed?)")?;

        let overlay = gtk::Overlay::new();
        overlay.set_hexpand(true);
        overlay.set_vexpand(true);
        // The opaque floor: the overlay's BASE child, painting solid black
        // and stopping propagation so GTK's default DrawingArea draw cannot
        // clear the paint back to transparent on some Wayland compositors.
        // This is what keeps the window compositor-opaque everywhere —
        // transparency only ever exists BETWEEN the floor and the page.
        let floor = gtk::DrawingArea::new();
        floor.set_hexpand(true);
        floor.set_vexpand(true);
        floor.connect_draw(|_, context| {
            if gl_floor().is_none() {
                context.set_source_rgb(0.0, 0.0, 0.0);
                let _ = context.paint();
            }
            gtk::glib::Propagation::Stop
        });

        // The ONE positioning container for every engine's EventBox (see
        // the module header): the overlay's first overlay child = the video
        // layer, BELOW the webview added next. Expands to the overlay's full
        // size — the per-child GdkWindow GtkOverlay gives it is sized by its
        // allocation, and a small Fixed would clip every engine's video
        // window to that extent. Never positioned anywhere but (0,0);
        // per-engine placement is the Fixed's job. Added BEFORE realize so
        // the overlay's realize pass creates its per-child GdkWindow.
        let fixed = gtk::Fixed::new();
        fixed.set_hexpand(true);
        fixed.set_vexpand(true);
        fixed.set_can_focus(false);
        // Drawn in the webview's pass instead.
        fixed.connect_draw(|_, _| match gl_floor() {
            Some(_) => gtk::glib::Propagation::Stop,
            None => gtk::glib::Propagation::Proceed,
        });
        {
            let fixed = fixed.clone();
            crate::page_paint::draw_beneath_page(move |webview, context| {
                if let Some(floor) = gl_floor() {
                    draw_beneath(webview, &fixed, context, floor);
                }
            });
        }

        // The whole "HTML above mpv" mechanism in one call: the webview's
        // own backing layer becomes transparent, so wherever the page does
        // not paint (the frontend's aperture) the video Fixed beneath shows
        // through. The OS window never becomes transparent — the floor and
        // the page's painted chrome keep it opaque.
        webview.set_background_color(&gdk::RGBA::new(0.0, 0.0, 0.0, 0.0));
        // Detach tao's vbox from the window FIRST — gtk_container_add
        // refuses a widget that still has a parent (just a warning + no-op;
        // this exact mis-order shipped once). The VBOX moves under the
        // overlay as one unit: the webview widget itself is never unparented
        // (see the module header — reparenting the webview directly leaves
        // the rebuilt accelerated surface opaque). As an overlay child it
        // must EXPAND to fill the overlay (the window-child slot did that
        // implicitly).
        #[allow(deprecated)]
        window.remove(&vbox);
        vbox.set_hexpand(true);
        vbox.set_vexpand(true);
        #[allow(deprecated)]
        overlay.add(&floor);
        #[allow(deprecated)]
        overlay.add_overlay(&fixed);
        #[allow(deprecated)]
        overlay.add_overlay(&vbox);

        // The overlay must become the WINDOW's direct child, not stay
        // detached. The re-shape nests the webview one level deeper but
        // leaves tauri's undecorated-resize handler working (it resolves
        // the toplevel; see the module header): the app's .rz page
        // handles keep working alongside it.
        #[allow(deprecated)]
        window.add(&overlay);
        // The window's own GTK background: opaque black, so a resize's
        // newly exposed area (before the floor reallocates) can never show
        // the desktop or the theme default through the transparent webview.
        let background = gtk::CssProvider::new();
        background
            .load_from_data(b".ks-native-video-window { background-color: #000; }")
            .map_err(|e| format!("window background css failed: {e}"))?;
        window.style_context().add_class("ks-native-video-window");
        window
            .style_context()
            .add_provider(&background, gtk::STYLE_PROVIDER_PRIORITY_APPLICATION);
        // show_all is safe here: the only widgets in the tree are the floor,
        // the (still empty) Fixed and the webview — per-engine EventBoxes
        // are added later and stay hidden until their first frame.
        window.show_all();
        let _ = OVERLAY_BOOTSTRAP.set(OverlayBootstrap {
            overlay: MainThread(overlay.clone()),
            fixed: MainThread(fixed.clone()),
        });
        (overlay, fixed)
    };

    // ---- per-engine surface: one EventBox + GLArea, placed in the Fixed ----
    // GL area: hidden until the first frame presents (see mod.rs — the
    // surface is revealed on PlaybackRestart so the page's loading/error
    // overlays aren't covered by a black box during load). It never needs
    // focus, and input needs no plumbing at all: the webview is the TOPMOST
    // overlay child, so every pointer event reaches the page natively.
    let gl_area = gtk::GLArea::new();
    gl_area.set_visible(false);
    gl_area.set_can_focus(false);
    // The EventBox gives the video its own GdkWindow inside the Fixed's
    // overlay per-child window; the Fixed allocates it at the (x, y) the
    // last set_rect moved it to, sized to its size request. (Historically
    // the EventBox existed to carry the input pass-through shapes; it stays
    // because the per-engine GdkWindow structure keeps allocation stable.)
    let video_box = gtk::EventBox::new();
    #[allow(deprecated)] // gtk3 Container::add — the gtk4-style API is not in gtk 0.18
    video_box.add(&gl_area);
    video_box.set_visible(false);
    video_box.set_can_focus(false);

    // Dedupe state for set_rect; (-1, -1, -1, -1) = no rect pushed yet.
    let last_rect = std::sync::Arc::new(std::sync::Mutex::new((-1, -1, -1, -1)));

    // Parked at (0,0) until the first set_rect moves it (a hidden Fixed
    // child is simply not allocated — gtk_fixed_size_allocate skips
    // invisible children — so the parked position is invisible too).
    fixed.put(&video_box, 0, 0);

    // Resolve glGetIntegerv once (through the GL provider) for the render
    // callbacks. A null symbol must never be transmuted to a fn pointer —
    // merely creating (let alone calling) one is UB — so a missing symbol
    // fails surface init: the engine reports unavailable and the frontend
    // falls back to hls.js.
    let get_integerv_ptr = gl.get("glGetIntegerv");
    if get_integerv_ptr.is_null() {
        return Err("GL provider exports no glGetIntegerv".to_string());
    }
    // SAFETY: non-null dlsym result for the documented signature.
    let get_integerv: GlGetIntegervFn = unsafe { std::mem::transmute(get_integerv_ptr) };
    let _ = GL_GET_INTEGERV.set(get_integerv);

    // mpv's render context initializes its GL renderer AT CREATION (it does
    // not just resolve symbols — it issues GL calls to probe the context), so
    // a GL context must be current on this thread right now. A GtkGLArea
    // only owns one once realized (its GdkGLContext is created on realize)
    // and the area stays hidden until the first frame, so realize it
    // explicitly and bind the context here. This is the SAME context GTK
    // makes current again inside every ::render pass — the only context the
    // render context may ever be used with.
    // Realize top-down: gtk_widget_realize needs every ancestor realized
    // before the GLArea can create its GdkWindow + GL context (the overlay
    // was realized during the bootstrap above — show_all realized it).
    video_box.realize();
    gl_area.realize();
    if let Some(err) = gl_area.error() {
        return Err(format!("GtkGLArea context error: {}", err.message()));
    }
    gl_area.make_current();
    if gdk::GLContext::current().is_none() {
        return Err(format!(
            "no GL context current after GLArea realize/make_current (realized: {}, context: {})",
            gl_area.is_realized(),
            gl_area.context().is_some(),
        ));
    }

    if FLOOR_TEXTURE.get().is_none() {
        if let Some(texture) = create_floor_texture(gl) {
            let _ = FLOOR_TEXTURE.set(texture);
        }
    }

    // mpv render context: resolves every GL symbol it needs through the
    // same GLVND provider. Owned EXCLUSIVELY by this GLArea's render
    // closure below — one render context per engine, on that engine's own
    // GL context (never a shared slot: two engines would race their
    // contexts through it).
    let mut params = vec![
        RenderParam::ApiType(RenderParamApiType::OpenGl),
        RenderParam::InitParams(OpenGLInitParams {
            get_proc_address: mpv_get_proc_address,
            ctx: gl.clone(),
        }),
    ];
    if let Some(param) = native_display_param(&gl_area.display()) {
        params.push(param);
    }
    let mut render = mpv
        .create_render_context(params)
        .map_err(|e| format!("mpv render context failed: {e}"))?;

    {
        let area = MainThread(gl_area.clone());
        render.set_update_callback(move || {
            // Called from an mpv internal thread: only marshal, never touch
            // GTK here. The clone is the wrapper's refcount bump.
            let area = area.clone();
            glib::MainContext::default().invoke(move || {
                area.with(|area| area.queue_render());
            });
        });
    }

    // mpv renders straight into the GLArea's own framebuffer every frame:
    // the surface rect is the full fitted content rect and never shrinks
    // while scrolling (the page covers whatever slides under the top bar),
    // so there is no visible band to carve out — no offscreen target, no
    // blit, and the only GL state the closure touches is the read of the
    // bound draw FBO GTK handed it.
    gl_area.connect_render(move |area, _ctx| {
        let Some(get_integerv) = GL_GET_INTEGERV.get() else {
            return glib::Propagation::Proceed;
        };
        // Pixel size = allocation × scale factor (the FBO mpv must fill
        // is in physical pixels).
        let scale = area.scale_factor();
        let alloc = area.allocation();
        let w = (alloc.width() * scale).max(1);
        let h = (alloc.height() * scale).max(1);
        let mut fbo: c_int = 0;
        unsafe { get_integerv(GL_DRAW_FRAMEBUFFER_BINDING, &mut fbo) };
        // flip_y: GL renders Y-up, video is Y-down.
        let _ = render.render::<GlLib>(fbo, w, h, true);
        glib::Propagation::Stop
    });

    Ok(LinuxSurface {
        app,
        fixed: MainThread(fixed),
        video_box: MainThread(video_box),
        gl_area: MainThread(gl_area),
        last_rect,
        shown: std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false)),
        want_visible: std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false)),
    })
}

/// The native-display render param for the GDK backend the GLArea's
/// display is on: `wl_display*` on Wayland, `Display*` on X11. mpv's
/// vaapi interop derives its VA display ONLY from one of these render
/// params — without it, `hwdec=vaapi` can never engage, on any build, so
/// the app hands its own display in. GDK owns the display for the process
/// lifetime, so the raw pointer outlives the render context.
///
/// On X11 this still does not make zero-copy vaapi interop engage: GTK3's
/// X11 GLArea is a GLX context and the vaapi interop is EGL-only, so
/// `hwdec=vaapi` there resolves through the vaapi-copy fallback instead
/// (see mod.rs). `None` for a null lookup or any other backend — no
/// param, exactly the behavior of a render context created without one.
fn native_display_param(display: &gdk::Display) -> Option<RenderParam<GlLib>> {
    unsafe {
        let instance_type = display.type_();
        if instance_type.is_a(glib::translate::from_glib(
            gdk_wayland_sys::gdk_wayland_display_get_type(),
        )) {
            let wl = gdk_wayland_sys::gdk_wayland_display_get_wl_display(display.as_ptr().cast());
            (!wl.is_null()).then(|| RenderParam::WaylandDisplay(wl.cast()))
        } else if instance_type.is_a(glib::translate::from_glib(
            gdk_x11_sys::gdk_x11_display_get_type(),
        )) {
            let x = gdk_x11_sys::gdk_x11_display_get_xdisplay(display.as_ptr().cast());
            (!x.is_null()).then(|| RenderParam::X11Display(x.cast()))
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The GL provider must load and resolve raw gl* entry points — pure
    /// dlopen/dlsym, no GL calls, no display needed. (The first shipped build
    /// died at exactly this step, on a libepoxy symbol that Debian's build
    /// never exports; this test pins the loader that replaced it.)
    #[test]
    fn gl_lib_resolves_core_entry_points() {
        let gl = GlLib::load().expect("a GL provider (libGL/libOpenGL) must load");
        assert!(!gl.get("glGetString").is_null());
        assert!(!gl.get("glGetIntegerv").is_null());
        // A bogus name must resolve to null, not panic — mpv probes names.
        assert!(gl.get("glNotARealEntryPoint1").is_null());
    }
}
