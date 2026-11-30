// Gradient and animated theme effects: the two document-root attributes the
// stylesheets key them on. `data-gradient` marks a gradient or animated
// built-in theme (the backdrop layer, see-through panels and accent fills of
// theme-fx.css); `data-motion` names an animated theme's backdrop motion.
// `data-theme` itself keeps naming the stored theme id (its palette block
// lists animated ids next to their gradient twin), so the synchronous theme
// preload in index.html and the editor's base-theme reads stay unchanged.

import { noteAppliedMotion } from './applied-motion.svelte'
import type { ThemeMeta } from './settings.svelte'

/** Set (or clear) the effect attributes for a built-in theme's metadata;
 *  `undefined` (a custom theme) and solid themes clear both. */
export function applyThemeFx(meta: Pick<ThemeMeta, 'group' | 'motion'> | undefined): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (meta && meta.group !== 'solid') root.dataset.gradient = ''
  else delete root.dataset.gradient
  if (meta?.motion) root.dataset.motion = meta.motion
  else delete root.dataset.motion
  noteAppliedMotion(meta?.motion)
}

/** Drop every theme effect, e.g. while the custom-theme editor previews flat
 *  colours over the active theme; re-applying the theme restores them. */
export function clearThemeFx(): void {
  applyThemeFx(undefined)
}

/** How thick the frame around the video is under an animated theme. */
export type ThemeFrameSize = 'off' | 'slim' | 'full'
export const THEME_FRAME_SIZES: readonly ThemeFrameSize[] = ['off', 'slim', 'full']

/** The style of the lines around the app's bars under an animated theme. */
export type BarLines = 'off' | 'line' | 'outline' | 'trim'
export const BAR_LINES: readonly BarLines[] = ['off', 'line', 'outline', 'trim']

/** The room a frame takes on each side of the video, in css px: its own
 *  thickness plus the gap to the bars (--tf-f and --tf-g in theme-frames.css,
 *  pinned equal by theme-frames.test.ts). */
export const THEME_FRAME_INSET: Record<ThemeFrameSize, number> = { off: 0, slim: 11, full: 20 }

/** Set (or clear) the attributes the opt-in extras key on. They are written
 *  whatever the theme is: theme-frames.css pairs each with [data-motion], so
 *  only an animated theme shows them. */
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
