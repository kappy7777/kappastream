// The theme extras in Settings → Appearance: rows only for what the theme can
// do, and the scrim clearing while a slider is held.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { mount, unmount, tick } from 'svelte'

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  invoke: vi.fn(async () => ({})),
}))
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => {}),
  emit: vi.fn(async () => {}),
}))
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  WebviewWindow: class {},
}))

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver
}

const Settings = (await import('./Settings.svelte')).default
const { settings } = await import('./settings.svelte.ts')

let view: ReturnType<typeof mount> | null = null
let target: HTMLDivElement | null = null

beforeEach(async () => {
  settings.setThemeFrame('full')
  settings.setBarLines('line')
  settings.setTheme('nebula-drift')
  target = document.body.appendChild(document.createElement('div'))
  view = mount(Settings, { target })
  await tick()
  ;(document.querySelector('.settings-btn') as HTMLButtonElement).click()
  await tick()
  ;[...document.querySelectorAll<HTMLButtonElement>('.settings-nav-item')]
    .find((b) => /appearance/i.test(b.textContent ?? ''))!
    .click()
  await tick()
})

afterEach(() => {
  vi.useRealTimers()
  if (view) void unmount(view)
  view = null
  target?.remove()
  target = null
  settings.setTheme('amethyst')
  settings.setThemeFrame('off')
  settings.setBarLines('off')
  localStorage.clear()
})

const MOTION = ['theme-frame-motion-label', 'frame-speed', 'bar-lines-motion-label']
const shown = (): string[] => MOTION.filter((id) => document.getElementById(id))

describe('the motion rows', () => {
  it('show for an animated theme only', async () => {
    expect(shown()).toEqual(MOTION)
    settings.setTheme('nebula')
    await tick()
    expect(settings.themeFrameArt).toBeDefined()
    expect(shown()).toEqual([])
    expect(document.getElementById('theme-frame-label')).not.toBeNull()
    settings.setTheme('amethyst')
    await tick()
    expect(shown()).toEqual([])
  })
})

describe('the scrim while a slider is held', () => {
  const slider = (): HTMLInputElement => document.querySelector<HTMLInputElement>('#glass-opacity')!
  const clear = (): boolean => document.querySelector('.settings-backdrop--clear') !== null
  const press = (button = 0): void => {
    slider().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button }))
  }
  const release = (): void => {
    window.dispatchEvent(new PointerEvent('pointerup'))
  }

  it('stays for a click and clears for a hold', async () => {
    vi.useFakeTimers()
    press()
    vi.advanceTimersByTime(200)
    release()
    vi.advanceTimersByTime(5000)
    await tick()
    expect(clear()).toBe(false)

    press()
    vi.advanceTimersByTime(400)
    await tick()
    expect(clear()).toBe(true)
    release()
    await tick()
    expect(clear()).toBe(false)
  })

  it('ignores the other buttons', async () => {
    vi.useFakeTimers()
    press(2)
    vi.advanceTimersByTime(1000)
    await tick()
    expect(clear()).toBe(false)
  })

  it('clears while an arrow key repeats, not for a single press', async () => {
    const key = (type: string, repeat = false): void => {
      slider().dispatchEvent(new KeyboardEvent(type, { key: 'ArrowRight', repeat, bubbles: true }))
    }
    key('keydown')
    await tick()
    expect(clear()).toBe(false)
    key('keydown', true)
    await tick()
    expect(clear()).toBe(true)
    key('keyup')
    await tick()
    expect(clear()).toBe(false)
  })
})
