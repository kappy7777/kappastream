// The motion and the frame art the document currently shows, as reactive
// state: what [data-motion] and [data-frame-art] on the root say. They differ
// from the stored theme's while the custom-theme editor previews flat colours
// over it.

import type { ThemeMotion } from './settings.svelte'

let applied = $state<ThemeMotion | undefined>(undefined)
let frameArt = $state<ThemeMotion | undefined>(undefined)

export function appliedMotion(): ThemeMotion | undefined {
  return applied
}

export function appliedFrameArt(): ThemeMotion | undefined {
  return frameArt
}

export function noteAppliedMotion(motion: ThemeMotion | undefined, art: ThemeMotion | undefined): void {
  applied = motion
  frameArt = art
}
