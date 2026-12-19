// Where the Windows surface goes, in physical pixels. Kept apart from
// win32.rs, which only compiles for Windows, so the tests run everywhere.

/// A rect in physical pixels, relative to the main window's client area.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Placement {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

/// Scale a page rect (logical px) to the window. Both edges are rounded, not
/// the size: that is how the page's own boxes land on device pixels, so the
/// video meets the hole cut for it. `client` is the size of the client area.
/// A right or bottom edge that misses it by no more than the page's rounding
/// to whole logical pixels is put on it, or a line of the window's background
/// would show along the video in fullscreen.
pub(super) fn placement(
    (x, y, w, h): (i32, i32, i32, i32),
    scale: f64,
    client: (i32, i32),
) -> Placement {
    let px = |v: i32| (f64::from(v) * scale).round() as i32;
    let far_edge = |v: i32, limit: i32| {
        let edge = px(v);
        if f64::from((edge - limit).abs()) <= scale + 1.0 {
            limit
        } else {
            edge
        }
    };
    let (left, top) = (px(x), px(y));
    Placement {
        x: left,
        y: top,
        w: (far_edge(x.saturating_add(w), client.0) - left).max(1),
        h: (far_edge(y.saturating_add(h), client.1) - top).max(1),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(x: i32, y: i32, w: i32, h: i32) -> Placement {
        Placement { x, y, w, h }
    }

    #[test]
    fn an_unscaled_rect_is_kept() {
        let placed = placement((240, 48, 800, 450), 1.0, (1280, 800));
        assert_eq!(placed, at(240, 48, 800, 450));
    }

    #[test]
    fn edges_are_rounded_so_neighbours_stay_flush() {
        // 101 and 202 at 125 %: 126.25 and 252.5. Rounding the width alone
        // (126.25) would end the left rect a pixel short of the right one.
        let left = placement((0, 0, 101, 101), 1.25, (4000, 4000));
        let right = placement((101, 0, 101, 101), 1.25, (4000, 4000));
        assert_eq!(left, at(0, 0, 126, 126));
        assert_eq!(right, at(126, 0, 127, 126));
        assert_eq!(left.x + left.w, right.x);
    }

    #[test]
    fn a_fullscreen_rect_fills_the_client_area() {
        // 2560 px at 150 % is 1706.67 logical px, which the page reports as
        // 1707 or 1706.
        for width in [1707, 1706] {
            let placed = placement((0, 0, width, 960), 1.5, (2560, 1440));
            assert_eq!(placed, at(0, 0, 2560, 1440));
        }
    }

    #[test]
    fn an_edge_away_from_the_window_is_left_alone() {
        let placed = placement((0, 0, 1270, 714), 1.0, (1280, 800));
        assert_eq!(placed, at(0, 0, 1270, 714));
    }

    #[test]
    fn a_rect_scrolled_past_the_window_keeps_its_size() {
        let placed = placement((0, -300, 800, 450), 2.0, (3000, 1600));
        assert_eq!(placed, at(0, -600, 1600, 900));
    }

    #[test]
    fn a_degenerate_rect_keeps_one_pixel() {
        let placed = placement((10, 10, 0, -5), 1.0, (1280, 800));
        assert_eq!((placed.w, placed.h), (1, 1));
    }
}
