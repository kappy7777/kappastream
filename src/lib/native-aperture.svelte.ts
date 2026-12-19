// The native-video APERTURE: the set of window-space rects ("holes")
// through which the embedded-mpv surfaces show beneath the webview (see
// src-tauri/src/mpv/linux.rs and win32.rs for the layering). The page must stay
// fully OPAQUE everywhere except these rects, or the black floor under the
// video layer becomes visible — so this module is also the source of the
// BACKDROP geometry: the decomposition of the window into painted rects
// that leave exactly the holes unpainted.
//
// Ownership: ONE reactive hole registry for the whole app. App.svelte owns
// engine 0 (the single-view player), each MultiView tile owns its engine
// id (1..4) — the same ids mpv_set_rect targets. A hole is set only while
// its surface is both native-active AND revealed (first frame presented,
// mirroring the Rust-side reveal on PlaybackRestart), so loading and error
// overlays render over the normal themed page exactly like the hls path.
//
// Coordinates: window-space VISUAL px (zoom included) — the same space
// getBoundingClientRect reports under the zoomed subtree and the same
// numbers mpv_set_rect consumes (GDK logical px == webview visual px).
// Consumers that position fixed elements must divide by the zoom factor
// (the .zoom-probe measurement in App.svelte) when applying these values
// as CSS left/top, mirroring the tooltip positioning rules.

/** A hole rect in window-space visual px. */
export interface ApertureRect {
  x: number
  y: number
  w: number
  h: number
}

/** One backdrop rectangle: style-ready left/top/width/height in px. */
export interface BackdropRect {
  left: number
  top: number
  width: number
  height: number
}

// The registry. $state on a plain object record keyed by engine id —
// identity-stable writes per id keep derived consumers from re-running on
// unchanged pushes.
const holes: Record<number, ApertureRect | undefined> = $state({})

let nextRevision = 0
/** Bumped on every registry mutation so deriveds reading the revision
 * re-run even when a hole is REMOVED (the record write alone would leave
 * `holes[id] === undefined` reading the same value as before). */
let revision = $state(0)

/** Set (or replace) one engine's hole. Value-deduped per id. */
export function setApertureHole(id: number, rect: ApertureRect): void {
  const prev = holes[id]
  if (prev && prev.x === rect.x && prev.y === rect.y && prev.w === rect.w && prev.h === rect.h) {
    return
  }
  holes[id] = rect
  revision = ++nextRevision
}

/** Remove one engine's hole (surface hidden, engine stopped, tile gone). */
export function clearApertureHole(id: number): void {
  if (holes[id] === undefined) return
  delete holes[id]
  revision = ++nextRevision
}

/** All currently open holes, keyed by engine id. */
export function apertureHoles(): Readonly<Record<number, ApertureRect | undefined>> {
  void revision
  return holes
}

/**
 * The aperture hole for one engine's surface: the surface rect — already
 * rounded, the EXACT rect pushed to mpv_set_rect — clipped at the scroll
 * viewport's top edge `clipTop` (visual px; 0 = no clip). The surface
 * itself is never clipped: it sits below the webview and simply slides
 * under the top bar, where the window edge hides the covered part. The
 * HOLE must stop at the clip line so the opaque backdrop — not the bar's
 * own paint, which may be translucent at its border — covers the folded
 * rows, exactly the pixels the hls path clips inside .video-scroll. And it
 * must stay INSIDE the surface rect (x/w untouched, top raised, bottom
 * shared): a hole edge beyond the surface would paint the backdrop over
 * nothing and let the black floor show as a seam.
 *
 * `null` when nothing of the surface is below the clip line (scrolled
 * fully out) — the caller clears the hole instead.
 */
export function surfaceApertureHole(surface: ApertureRect, clipTop: number): ApertureRect | null {
  const top = Math.max(surface.y, Math.round(clipTop))
  const bottom = surface.y + surface.h
  if (bottom - top < 1) return null
  return { x: surface.x, y: top, w: surface.w, h: bottom - top }
}

/**
 * Decompose `box` minus the union of `holes` into the minimal set of
 * non-overlapping axis-aligned rectangles (a y-sweep: the distinct hole
 * tops/bottoms slice the box into horizontal strips; within each strip the
 * holes occupy x-intervals, and the complement of those intervals is the
 * strip's painted part). Holes are clipped to the box first; degenerate
 * holes (or holes entirely outside it) drop out. Rects are rounded to
 * integers — the same snapping mpv_set_rect applies, so the painted chrome
 * and the transparent hole land on the same pixel grid with no fractional
 * seams.
 *
 * The result paints the backdrop: stacking the returned rects reproduces
 * the page's opaque chrome up to the video edge. With no holes, the whole
 * box is one rect.
 */
export function backdropRects(box: ApertureRect, openHoles: readonly ApertureRect[]): BackdropRect[] {
  const bx1 = Math.round(box.x + box.w)
  const by1 = Math.round(box.y + box.h)
  const bx0 = Math.round(box.x)
  const by0 = Math.round(box.y)
  const bw = bx1 - bx0
  const bh = by1 - by0
  if (bw < 1 || bh < 1) return []

  // Clip + snap holes; drop empties.
  const clipped: { x0: number; y0: number; x1: number; y1: number }[] = []
  for (const h of openHoles) {
    const x0 = Math.max(bx0, Math.round(h.x))
    const y0 = Math.max(by0, Math.round(h.y))
    const x1 = Math.min(bx1, Math.round(h.x + h.w))
    const y1 = Math.min(by1, Math.round(h.y + h.h))
    if (x1 - x0 >= 1 && y1 - y0 >= 1) clipped.push({ x0, y0, x1, y1 })
  }
  if (clipped.length === 0) {
    return [{ left: bx0, top: by0, width: bw, height: bh }]
  }

  // y-sweep over the distinct strip boundaries: consecutive bands between
  // a hole edge are either fully inside a hole's y-range or fully outside
  // it, so hole coverage per band is exact without slicing further.
  const ys = new Set<number>([by0, by1])
  for (const m of clipped) {
    ys.add(Math.max(by0, m.y0))
    ys.add(Math.min(by1, m.y1))
  }
  const bands = [...ys].sort((a, b) => a - b)
  const rects: BackdropRect[] = []
  for (let i = 0; i + 1 < bands.length; i++) {
    const y0 = bands[i]
    const y1 = bands[i + 1]
    if (y1 - y0 < 1) continue
    // x-intervals of holes covering this band.
    const covering = clipped.filter((m) => m.y0 <= y0 && m.y1 >= y1).sort((a, b) => a.x0 - b.x0)
    let x = bx0
    for (const m of covering) {
      if (m.x0 > x) rects.push({ left: x, top: y0, width: m.x0 - x, height: y1 - y0 })
      x = Math.max(x, m.x1)
    }
    if (bx1 > x) rects.push({ left: x, top: y0, width: bx1 - x, height: y1 - y0 })
  }
  return rects
}

/** Up to this many backdrop rects the theme backdrop is shown through one
 *  plain rectangle each; around a single video there are at most four. */
export const MAX_SLICES = 4

/**
 * The same painted region as a CSS `clip-path` value: one closed rectangle
 * subpath per backdrop rect (they never overlap, so the default nonzero fill
 * is their plain union). The theme backdrop layer (theme-fx.css) paints the
 * whole window; clipped by this it covers exactly what the native backdrop
 * paints and nothing of a hole. `fmt` maps a visual-px value into the
 * layer's own px — App's zoom-probe division, the same one the backdrop
 * rects' inline styles use. An empty list clips everything away.
 */
export function backdropClipPath(rects: readonly BackdropRect[], fmt: (v: number) => string): string {
  if (rects.length === 0) return 'inset(50%)'
  const d = rects
    .map((r) => `M${fmt(r.left)} ${fmt(r.top)}H${fmt(r.left + r.width)}V${fmt(r.top + r.height)}H${fmt(r.left)}Z`)
    .join('')
  return `path('${d}')`
}

/**
 * `box` minus `hole` as a CSS `clip-path` value for an element covering
 * `box`. Both rects are in visual px; `fmt` maps one into the element's own px
 * as for backdropClipPath. The hole is in px from the box's origin, snapped to
 * device pixels like the origin WebKit clips from: against a fractional one
 * the cut would miss the hole by part of a pixel, and percentages would scale
 * with the box's snapped size on top. The even-odd fill cuts the inner
 * rectangle; the path returns to the outer corner to join the two.
 */
export function frameClipPath(box: ApertureRect, hole: ApertureRect, fmt: (v: number) => string, dpr = 1): string {
  const snap = (v: number): number => Math.round(v * dpr) / dpr
  const l = `${fmt(hole.x - snap(box.x))}px`
  const r = `${fmt(hole.x + hole.w - snap(box.x))}px`
  const t = `${fmt(hole.y - snap(box.y))}px`
  const b = `${fmt(hole.y + hole.h - snap(box.y))}px`
  return (
    'polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ' +
    `${l} ${t}, ${l} ${b}, ${r} ${b}, ${r} ${t}, ${l} ${t})`
  )
}
