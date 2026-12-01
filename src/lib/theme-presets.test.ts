// The extras per theme: what a stored preset reads as, and how the store moves
// between a theme's preset and the values the other themes share.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asThemeLook, parseThemePresets, sameLook } from './theme-presets'

const DEFAULTS = {
  frame: 'off',
  mvFrames: 'gallery',
  frameMotion: true,
  frameSpeed: 100,
  glass: null,
  lines: 'off',
  linesMotion: true,
}
const KEY = 'app-theme-presets-v1'

describe('stored presets', () => {
  it('each field falls back on its own', () => {
    expect(asThemeLook({})).toEqual(DEFAULTS)
    expect(asThemeLook(null)).toEqual(DEFAULTS)
    expect(asThemeLook({ frame: 'full', frameSpeed: 9999, glass: '40', lines: 'zigzag', frameMotion: 'no' })).toEqual({
      ...DEFAULTS,
      frame: 'full',
      frameSpeed: 200,
    })
    expect(asThemeLook({ glass: 3, frameSpeed: 63 })).toEqual({ ...DEFAULTS, glass: 10, frameSpeed: 65 })
  })

  it('anything unreadable is none', () => {
    for (const junk of [null, '', '{', '[]', '7', 'null']) expect(parseThemePresets(junk)).toEqual({})
    const raw = JSON.stringify({ nebula: { frame: 'slim' }, opal: 'x' })
    expect(parseThemePresets(raw)).toEqual({ nebula: { ...DEFAULTS, frame: 'slim' } })
  })

  it('compares by value', () => {
    expect(sameLook(asThemeLook({}), asThemeLook({}))).toBe(true)
    expect(sameLook(asThemeLook({}), asThemeLook({ glass: 70 }))).toBe(false)
  })
})

describe('theme presets in the settings store', () => {
  let S: typeof import('./settings.svelte')
  const load = async (): Promise<void> => {
    vi.resetModules()
    S = await import('./settings.svelte')
  }
  const glass = (): string => document.documentElement.style.getPropertyValue('--glass-opacity')

  beforeEach(async () => {
    localStorage.clear()
    await load()
    S.settings.setTheme('nebula-drift')
  })

  it('a theme with a preset wears it, the others the shared values', () => {
    S.settings.setThemeFrame('full')
    S.settings.setGlassOpacity(40)
    S.settings.saveThemePreset()
    S.settings.setTheme('jade-koi')
    expect(S.settings.themePreset).toBeUndefined()
    S.settings.setThemeFrame('slim')
    S.settings.resetGlassOpacity()
    S.settings.setTheme('nebula-drift')
    expect([S.settings.themeFrame, S.settings.glassOpacity]).toEqual(['full', 40])
    expect(document.documentElement.dataset.frame).toBe('full')
    expect(glass()).toBe('40%')
    S.settings.setTheme('opal')
    expect([S.settings.themeFrame, S.settings.glassOpacity]).toEqual(['slim', null])
    expect(document.documentElement.dataset.frame).toBe('slim')
    expect(glass()).toBe('')
  })

  it('changes on a theme with a preset touch neither it nor the shared values', async () => {
    S.settings.setThemeFrame('slim')
    S.settings.saveThemePreset()
    expect(S.settings.themePresetChanged).toBe(false)
    S.settings.setThemeFrame('full')
    S.settings.setThemeFrameSpeed(50)
    S.settings.setBarLines('trim')
    S.settings.toggleBarLinesMotion()
    S.settings.toggleThemeFrameMotion()
    S.settings.setMvFrames('grid')
    S.settings.setGlassOpacity(20)
    expect(S.settings.themePresetChanged).toBe(true)
    // Picking the theme that is already on keeps them, too.
    S.settings.setTheme('nebula-drift')
    expect(S.settings.themeFrame).toBe('full')
    S.settings.restoreThemePreset()
    expect(S.settings.look).toEqual({ ...DEFAULTS, frame: 'slim' })
    S.settings.setThemeFrame('full')
    S.settings.setTheme('opal')
    expect(S.settings.look).toEqual({ ...DEFAULTS, frame: 'slim' })
    await load()
    expect(S.settings.look).toEqual({ ...DEFAULTS, frame: 'slim' })
  })

  it('saving again replaces it, and it survives a restart', async () => {
    S.settings.saveThemePreset()
    S.settings.setThemeFrameSpeed(60)
    S.settings.saveThemePreset()
    expect(S.settings.themePresetChanged).toBe(false)
    await load()
    expect(S.settings.theme).toBe('nebula-drift')
    expect(S.settings.look).toEqual({ ...DEFAULTS, frameSpeed: 60 })
    expect(S.settings.themePreset).toEqual({ ...DEFAULTS, frameSpeed: 60 })
    expect(localStorage.getItem('app-theme-frame-speed-v1')).toBeNull()
  })

  it('removing it goes back to the shared values', () => {
    S.settings.setThemeFrame('full')
    S.settings.saveThemePreset()
    S.settings.setThemeFrame('off')
    S.settings.removeThemePreset()
    expect(S.settings.themePreset).toBeUndefined()
    expect(S.settings.themeFrame).toBe('full')
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('saving keeps the preset of a theme only another version has', async () => {
    localStorage.setItem(KEY, JSON.stringify({ 'theme-of-tomorrow': { frame: 'full' } }))
    await load()
    S.settings.saveThemePreset()
    expect(Object.keys(JSON.parse(localStorage.getItem(KEY) ?? '{}')).sort()).toEqual([
      'nebula-drift',
      'theme-of-tomorrow',
    ])
  })

  it('only themes with extras take one', () => {
    S.settings.setTheme('nord')
    S.settings.saveThemePreset()
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})
