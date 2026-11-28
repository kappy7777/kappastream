// The rect the animated themes frame (theme-fx.css). Their focal elements
// (the eclipsed moon, the synthwave sun and horizon, the orchid's petals)
// sit around the video instead of at fixed window spots, where the player
// would hide them. Each surface publishes its own rect in VISUAL px window
// space (getBoundingClientRect, like the native-aperture rects): the single
// view its fitted video picture, multi-view its grid. Keyed per source so a
// surface tearing down clears only its own entry, whatever the effect order
// of the swap; the grid wins while both are present.

import { untrack } from 'svelte'

export interface FocusRect {
  x: number
  y: number
  w: number
  h: number
  /** The top of the free area above the rect: the title bar's bottom edge
   *  (the single view's scroll viewport top), or the grid's own top in
   *  multi-view, where no band exists. Focal discs stay below it. */
  ceiling: number
}

export type FocusSource = 'player' | 'grid'

const focus = $state<Record<FocusSource, FocusRect | null>>({ player: null, grid: null })

/** The rect to frame, or null when no surface has published one (the
 *  motions then fall back to a centred default). */
export function themeFocus(): FocusRect | null {
  return focus.grid ?? focus.player
}

/** Publish (or clear, with null) a surface's rect. Rounded to whole px and
 *  identity-stable, so scroll ticks that move nothing cause no update. The
 *  comparison read is untracked: callers publish from effects, which must
 *  not come to depend on the state they write. */
export function setThemeFocus(source: FocusSource, rect: FocusRect | null): void {
  untrack(() => {
    if (rect === null || rect.w < 1 || rect.h < 1) {
      if (focus[source] !== null) focus[source] = null
      return
    }
    const next = {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      w: Math.round(rect.w),
      h: Math.round(rect.h),
      ceiling: Math.round(rect.ceiling),
    }
    const cur = focus[source]
    if (
      cur &&
      cur.x === next.x &&
      cur.y === next.y &&
      cur.w === next.w &&
      cur.h === next.h &&
      cur.ceiling === next.ceiling
    )
      return
    focus[source] = next
  })
}
