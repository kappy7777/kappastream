// Pure geometry and state for the themes' video frame (ThemeFrame.svelte,
// theme-frames.css).

import type { MvFrames } from './theme-fx'

/** A frame's part among several: the one that moves, or one that holds still
 *  beside it, dimmed or thinner. */
export type FrameRank = 'lead' | 'dim' | 'thin'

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

/** The most a frame's own pace is ever multiplied by, chat and setting
 *  together; only connecting, which is over in seconds, goes past it. */
export const FRAME_RATE_MAX = 3
/** The pace while a stream is connecting: it outruns any chat. */
export const FRAME_LOADING_PACE = 5

const TRAVELS = /^tf-(flow2?(-back)?|lap|turn|tail|glimpse|pop|sweep)$/
const METERS = /^tf-vu/

/** The pace's next step towards `goal`, changing by a factor of `most` at most. */
export function easePace(pace: number, goal: number, most: number): number {
  return Math.min(Math.max(goal, pace / most), pace * most)
}

/**
 * The speed of one of the frame's animations. The chat's pace drives
 * only what travels along the frame: glows and flickers keep their own time,
 * and the meters stop at double. The speed setting drives all of them. null
 * leaves an animation alone, as it does the flare.
 */
export function frameAnimationRate(name: string, pace: number, speed: number): number | null {
  if (!name.startsWith('tf-') || name === 'tf-flare') return null
  const travel = Math.min(Math.max(FRAME_RATE_MAX, pace), pace * speed)
  if (TRAVELS.test(name)) return travel
  return METERS.test(name) ? Math.min(2, travel) : speed
}

const ownTimings = new WeakMap<Animation, { duration: number; delay: number; speed: number }>()

/**
 * Run an animation at a multiple of its own speed, from where it is. Its timing
 * is scaled rather than its playback rate: WebKit takes an animation off the
 * compositor at any rate but 1, and it stutters along with the page. CSS no
 * longer reaches the duration afterwards.
 */
export function setAnimationSpeed(animation: Animation, speed: number): void {
  const effect = animation.effect
  if (!effect) return
  let own = ownTimings.get(animation)
  if (!own) {
    const { duration, delay } = effect.getComputedTiming()
    if (typeof duration !== 'number') return
    own = { duration, delay: delay ?? 0, speed: 1 }
    ownTimings.set(animation, own)
  }
  if (own.speed === speed) return
  const now = animation.currentTime
  effect.updateTiming({ duration: own.duration / speed, delay: own.delay / speed })
  if (typeof now === 'number') animation.currentTime = (now * own.speed) / speed
  own.speed = speed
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
 * A multi-view tile's margins while a frame is shown: the frame's full room on
 * the grid's own edges, and on a seam the tile's own frame, or only the ring's
 * room while one frame goes round the whole grid.
 */
export function tileGutter(
  seams: { top: number; right: number; bottom: number; left: number },
  style: MvFrames,
): string {
  const inner = style === 'grid' ? 'var(--tf-seam-grid)' : 'var(--tf-seam)'
  const side = (seam: number): string => (seam > 0 ? inner : 'var(--tf-room)')
  return `${side(seams.top)} ${side(seams.right)} ${side(seams.bottom)} ${side(seams.left)}`
}

/** The smallest rect around all of them, or null for none. */
export function unionRect(rects: readonly FrameRect[]): FrameRect | null {
  if (rects.length === 0) return null
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  return {
    x,
    y,
    w: +(Math.max(...rects.map((r) => r.x + r.w)) - x).toFixed(2),
    h: +(Math.max(...rects.map((r) => r.y + r.h)) - y).toFixed(2),
  }
}
