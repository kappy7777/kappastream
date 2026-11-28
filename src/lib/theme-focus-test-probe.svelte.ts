// Test helper: runes compile only in .svelte.ts modules, so the effect that
// publishes a focus rect (the shape App and MultiView use) lives here.
import { setThemeFocus, type FocusRect } from './theme-focus.svelte'

export function publishFromEffect(rect: FocusRect): { runs: () => number; stop: () => void } {
  let runs = 0
  const stop = $effect.root(() => {
    $effect(() => {
      runs++
      setThemeFocus('player', rect)
    })
  })
  return { runs: () => runs, stop }
}
