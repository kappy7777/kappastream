// How the page reaches the window (Linux, GTK3).
//
// GTK3 fills the window's background in software on every paint, although the
// page covers all of it. At 4K that is several milliseconds of each 60 Hz
// frame, on the thread that also has to hand WebKit's next frame on. While
// WebKit paints the page through GL the fill is never seen, so it is left out;
// the mpv engine goes further and draws its own layers under the page from GL
// as well (mpv/linux.rs).
//
// That only holds for a page that comes through GL. What WebKit draws in
// software (X11, or with its DMA-BUF renderer off) relies on the ordinary
// painting. So every pass checks which one it was: painting starts out
// ordinary and returns to it the moment the page is not GL.

use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, Ordering};

use gtk::prelude::*;

/// Whether the page came through GL in its last pass; main thread only.
static PAGE_IN_GL: AtomicBool = AtomicBool::new(false);

pub(crate) fn in_gl() -> bool {
    PAGE_IN_GL.load(Ordering::Relaxed)
}

type DrawBeneath = Box<dyn Fn(&webkit2gtk::WebView, &gtk::cairo::Context)>;

thread_local! {
    static BENEATH: RefCell<Option<DrawBeneath>> = const { RefCell::new(None) };
}

/// Draw something under the page in each of its passes, before WebKit does.
pub(crate) fn draw_beneath_page(
    draw: impl Fn(&webkit2gtk::WebView, &gtk::cairo::Context) + 'static,
) {
    BENEATH.set(Some(Box::new(draw)));
}

/// Watch the main window's passes. GTK main thread, once.
pub(crate) fn install(webview: &webkit2gtk::WebView) {
    let Some(window) = window_of(webview) else {
        return;
    };
    webview.connect_draw(|webview, context| {
        BENEATH.with_borrow(|draw| {
            if let Some(draw) = draw {
                draw(webview, context);
            }
        });
        // Only painting through GL leaves a context current, so without one
        // here the check afterwards tells the two apart.
        gdk::GLContext::clear_current();
        gtk::glib::Propagation::Proceed
    });
    webview.connect_local("draw", true, |values| {
        if let Some(webview) = values
            .first()
            .and_then(|value| value.get::<webkit2gtk::WebView>().ok())
        {
            page_painted(&webview);
        }
        Some(false.to_value())
    });
    window.connect_size_allocate(|window, _| mark_opaque(window));
    window.connect_style_updated(mark_opaque);
}

fn window_of(webview: &webkit2gtk::WebView) -> Option<gtk::Window> {
    webview
        .toplevel()
        .and_then(|top| top.downcast::<gtk::Window>().ok())
}

/// After the webview's own draw: whether it painted through GL.
fn page_painted(webview: &webkit2gtk::WebView) {
    let in_gl = gdk::GLContext::current().is_some();
    if PAGE_IN_GL.swap(in_gl, Ordering::Relaxed) == in_gl {
        return;
    }
    if let Some(window) = window_of(webview) {
        window.set_app_paintable(in_gl);
        mark_opaque(&window);
    }
    webview.queue_draw();
}

/// Tell the compositor the window has no see-through pixels. GTK derives
/// this from the CSS background only while it paints that background itself.
fn mark_opaque(window: &gtk::Window) {
    if !in_gl() {
        return;
    }
    let Some(gdk_window) = window.window() else {
        return;
    };
    let alloc = window.allocation();
    let region = gtk::cairo::Region::create_rectangle(&gtk::cairo::RectangleInt::new(
        0,
        0,
        alloc.width(),
        alloc.height(),
    ));
    gdk_window.set_opaque_region(Some(&region));
}
