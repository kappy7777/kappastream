// Gradient and animated theme effects: the two document-root attributes the
// stylesheets key them on. `data-gradient` marks a gradient or animated
// built-in theme (the backdrop layer, see-through panels and accent fills of
// theme-fx.css); `data-motion` names an animated theme's backdrop motion.
// `data-theme` itself keeps naming the stored theme id (its palette block
// lists animated ids next to their gradient twin), so the synchronous theme
// preload in index.html and the editor's base-theme reads stay unchanged.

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
}

/** Drop every theme effect, e.g. while the custom-theme editor previews flat
 *  colours over the active theme; re-applying the theme restores them. */
export function clearThemeFx(): void {
  applyThemeFx(undefined)
}
