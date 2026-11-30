// Pure geometry and state for the animated themes' video frame
// (ThemeFrame.svelte, theme-frames.css).

/** What the frame shows: nothing playing, connecting, playing, paused, or a
 *  stream that is offline or failed. */
export type FrameState = 'idle' | 'loading' | 'live' | 'paused' | 'down'

/** The frame's state for a playback status, single view or multi-view tile. */
export function frameStateFor(status: string): FrameState {
  switch (status) {
    case 'resolving':
    case 'loading':
      return 'loading'
    case 'playing':
      return 'live'
    case 'paused':
      return 'paused'
    case 'offline':
    case 'error':
      return 'down'
    default:
      return 'idle'
  }
}

export interface FrameRect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * A rect in visual px as css px inside a layer that starts at `origin`,
 * `k` being the measured UI-scale zoom. The rect is rounded first, like the
 * native surface's, so the frame meets the picture on the same pixels.
 */
export function frameRectIn(rect: FrameRect, origin: { x: number; y: number }, k: number): FrameRect {
  const z = k || 1
  const px = (v: number): number => +(v / z).toFixed(2)
  return {
    x: px(Math.round(rect.x) - origin.x),
    y: px(Math.round(rect.y) - origin.y),
    w: px(Math.round(rect.w)),
    h: px(Math.round(rect.h)),
  }
}

/**
 * A multi-view tile's margins while its frame is shown: the frame's full room
 * on the grid's own edges, half of it on a seam, where two tiles share one
 * gutter that holds one frame.
 */
export function tileGutter(seams: { top: number; right: number; bottom: number; left: number }): string {
  const side = (seam: number): string => (seam > 0 ? 'var(--tf-seam)' : 'var(--tf-room)')
  return `${side(seams.top)} ${side(seams.right)} ${side(seams.bottom)} ${side(seams.left)}`
}
