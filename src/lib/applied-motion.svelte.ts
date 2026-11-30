// The motion the document currently shows, as reactive state: what
// [data-motion] on the root says. It differs from the stored theme's while the
// custom-theme editor previews flat colours over an animated theme.

import type { ThemeMotion } from './settings.svelte'

let applied = $state<ThemeMotion | undefined>(undefined)

export function appliedMotion(): ThemeMotion | undefined {
  return applied
}

export function noteAppliedMotion(motion: ThemeMotion | undefined): void {
  applied = motion
}
