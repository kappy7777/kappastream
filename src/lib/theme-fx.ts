// Gradient and animated theme effects: the document-root attributes the
// stylesheets key them on. `data-gradient` marks a gradient or animated
// built-in theme (the backdrop layer, see-through panels and accent fills of
// theme-fx.css); `data-motion` names an animated theme's backdrop motion;
// `data-frame-art` names the motion whose video frame the theme wears
// (theme-frames.css), which a gradient theme shares with its animated twin.
// `data-theme` itself keeps naming the stored theme id (its palette block
// lists animated ids next to their gradient twin), so the synchronous theme
// preload in index.html and the editor's base-theme reads stay unchanged.

import { noteAppliedMotion } from './applied-motion.svelte'
import type { ThemeMeta, ThemeMotion } from './settings.svelte'

/** Set (or clear) the effect attributes for a built-in theme's metadata;
 *  `undefined` (a custom theme) and solid themes clear them all. */
export function applyThemeFx(meta: Pick<ThemeMeta, 'group' | 'motion' | 'frameArt'> | undefined): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (meta && meta.group !== 'solid') root.dataset.gradient = ''
  else delete root.dataset.gradient
  if (meta?.motion) root.dataset.motion = meta.motion
  else delete root.dataset.motion
  if (meta?.frameArt) root.dataset.frameArt = meta.frameArt
  else delete root.dataset.frameArt
  noteAppliedMotion(meta?.motion, meta?.frameArt)
}

/** Drop every theme effect, e.g. while the custom-theme editor previews flat
 *  colours over the active theme; re-applying the theme restores them. */
export function clearThemeFx(): void {
  applyThemeFx(undefined)
}

/** How thick the frame around the video is under a gradient or animated theme. */
export type ThemeFrameSize = 'off' | 'slim' | 'full'
export const THEME_FRAME_SIZES: readonly ThemeFrameSize[] = ['off', 'slim', 'full']

/** How multi-view wears the frame: every tile its own, the others' dimmed
 *  (gallery) or thinner (thin) than the audible one's, or one frame around the
 *  whole grid with a light ring on the audible tile (grid). */
export type MvFrames = 'gallery' | 'thin' | 'grid'
export const MV_FRAMES: readonly MvFrames[] = ['gallery', 'thin', 'grid']

/** The style of the lines around the app's bars under an animated theme. */
export type BarLines = 'off' | 'line' | 'slow' | 'outline' | 'corners' | 'trim'
export const BAR_LINES: readonly BarLines[] = ['off', 'line', 'slow', 'outline', 'corners', 'trim']

/** The room a frame takes on each side of the video, in css px: its own
 *  thickness plus the gap to the bars (--tf-f and --tf-g in theme-frames.css,
 *  pinned equal by theme-frames.test.ts). */
export const THEME_FRAME_INSET: Record<ThemeFrameSize, number> = { off: 0, slim: 11, full: 20 }
/** The gap's share of it (--tf-g). */
export const THEME_FRAME_GAP: Record<ThemeFrameSize, number> = { off: 0, slim: 3, full: 4 }

/** Set (or clear) the attributes the opt-in extras key on. They are written
 *  whatever the theme is: theme-frames.css pairs the frame with
 *  [data-frame-art] and the lines with [data-motion], so only the themes that
 *  have them show them. */
export function applyThemeExtras(frame: ThemeFrameSize, lines: BarLines, linesMotion: boolean): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (frame === 'off') delete root.dataset.frame
  else root.dataset.frame = frame
  if (lines === 'off') delete root.dataset.barLines
  else root.dataset.barLines = lines
  if (lines !== 'off' && linesMotion) root.dataset.barMotion = ''
  else delete root.dataset.barMotion
}

/** The speed of a moving frame, in percent of its own. */
export const FRAME_SPEED_MIN = 25
export const FRAME_SPEED_MAX = 200
export const FRAME_SPEED_STEP = 5
export const FRAME_SPEED_DEFAULT = 100

/** The opacity of the glass bars, in percent. */
export const GLASS_OPACITY_MIN = 10
export const GLASS_OPACITY_MAX = 100
export const GLASS_OPACITY_STEP = 5

const THIN_GLASS_MOTIONS: readonly ThemeMotion[] = ['koi', 'lava', 'jellies', 'gliders', 'prism']

/** The opacity a theme's bars have of their own (theme-fx.css, pinned equal
 *  by themes.test.ts): what the setting starts from. */
export function glassOpacityOf(meta: Pick<ThemeMeta, 'id' | 'motion'> | undefined): number {
  return meta && (meta.id === 'opal' || (meta.motion && THIN_GLASS_MOTIONS.includes(meta.motion))) ? 60 : 70
}

/** Set the bars' opacity, or with null hand it back to the theme, whose own is
 *  `own`. The chat's tab strip lies on the chat's glass and keeps its share of
 *  it. The art an animated theme draws into its bars lies on the glass, so
 *  above the theme's own opacity the bars' colour is laid over it too
 *  (theme-layers.css), as `--glass-cover`, from 0 there to 1 at 100 %. */
export function applyGlassOpacity(percent: number | null, own: number): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const style = root.style
  if (percent === null) {
    style.removeProperty('--glass-opacity')
    style.removeProperty('--glass-strip-opacity')
  } else {
    style.setProperty('--glass-opacity', `${percent}%`)
    style.setProperty('--glass-strip-opacity', `${Math.round(percent * 0.64)}%`)
  }
  if (percent !== null && percent > own && own < 100) {
    root.dataset.glassCover = ''
    style.setProperty('--glass-cover', String(Math.round(((percent - own) / (100 - own)) * 1000) / 1000))
  } else {
    delete root.dataset.glassCover
    style.removeProperty('--glass-cover')
  }
}
