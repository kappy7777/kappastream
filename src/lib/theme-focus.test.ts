import { describe, it, expect, beforeEach, vi } from 'vitest'

type FocusMod = typeof import('./theme-focus.svelte')
let F: FocusMod

beforeEach(async () => {
  vi.resetModules()
  F = await import('./theme-focus.svelte')
})

describe('theme focus (the rect animated themes frame)', () => {
  it('is null until a surface publishes, and clears again', () => {
    expect(F.themeFocus()).toBeNull()
    F.setThemeFocus('player', { x: 10, y: 20, w: 300, h: 160, ceiling: 0 })
    expect(F.themeFocus()).toEqual({ x: 10, y: 20, w: 300, h: 160, ceiling: 0 })
    F.setThemeFocus('player', null)
    expect(F.themeFocus()).toBeNull()
  })

  it('prefers the multi-view grid while both sources are set', () => {
    F.setThemeFocus('player', { x: 0, y: 0, w: 100, h: 50, ceiling: 0 })
    F.setThemeFocus('grid', { x: 5, y: 5, w: 400, h: 300, ceiling: 0 })
    expect(F.themeFocus()?.w).toBe(400)
    F.setThemeFocus('grid', null)
    expect(F.themeFocus()?.w).toBe(100)
  })

  it('a source clearing never touches the other (any teardown order)', () => {
    F.setThemeFocus('grid', { x: 5, y: 5, w: 400, h: 300, ceiling: 0 })
    F.setThemeFocus('player', null)
    expect(F.themeFocus()?.w).toBe(400)
  })

  it('rounds to whole px and treats an empty rect as cleared', () => {
    F.setThemeFocus('player', { x: 10.4, y: 20.6, w: 299.5, h: 0.4, ceiling: 0 })
    expect(F.themeFocus()).toBeNull()
    F.setThemeFocus('player', { x: 10.4, y: 20.6, w: 299.5, h: 160.2, ceiling: 0 })
    expect(F.themeFocus()).toEqual({ x: 10, y: 21, w: 300, h: 160, ceiling: 0 })
  })

  it('a ceiling change alone republishes (the band above the rect moved)', () => {
    F.setThemeFocus('player', { x: 1, y: 100, w: 300, h: 160, ceiling: 34 })
    const first = F.themeFocus()
    F.setThemeFocus('player', { x: 1, y: 100, w: 300, h: 160, ceiling: 60 })
    expect(F.themeFocus()).not.toBe(first)
    expect(F.themeFocus()?.ceiling).toBe(60)
  })

  it('an unchanged rect keeps the same object (no update for scroll no-ops)', () => {
    F.setThemeFocus('player', { x: 1, y: 2, w: 3, h: 4, ceiling: 0 })
    const first = F.themeFocus()
    F.setThemeFocus('player', { x: 1.2, y: 2, w: 3, h: 4, ceiling: 0 })
    expect(F.themeFocus()).toBe(first)
  })

  it('publishing from an effect does not make the effect depend on the store', async () => {
    // Same fresh module graph as F (vi.resetModules), Svelte's scheduler
    // included: a statically imported flushSync would flush a stale one.
    const { flushSync } = await import('svelte')
    const P = await import('./theme-focus-test-probe.svelte')
    const probe = P.publishFromEffect({ x: 0, y: 0, w: 100, h: 50, ceiling: 0 })
    flushSync()
    expect(probe.runs()).toBe(1)
    // A write from elsewhere must not re-run the publishing effect.
    F.setThemeFocus('player', { x: 9, y: 9, w: 90, h: 90, ceiling: 0 })
    flushSync()
    expect(probe.runs()).toBe(1)
    probe.stop()
  })
})
