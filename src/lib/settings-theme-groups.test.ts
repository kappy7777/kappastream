// Pins the theme picker groups in Settings → Appearance: Solid, Gradient and
// Animated all start collapsed whenever the section is shown — the panel
// opening (it remembers the last section) or a switch to Appearance — even
// when one was expanded before or the active theme lives in a group.
import { describe, it, expect, vi, afterEach } from 'vitest'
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

afterEach(() => {
  if (view) void unmount(view)
  view = null
  target?.remove()
  target = null
  settings.setTheme('amethyst')
  localStorage.clear()
})

const heads = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.theme-group-head')]
const expanded = (): string[] => heads().map((h) => h.getAttribute('aria-expanded') ?? '')
const grids = (): number => document.querySelectorAll('.swatches').length

function navTo(label: RegExp): HTMLButtonElement {
  const btn = [...document.querySelectorAll<HTMLButtonElement>('.settings-nav-item')].find((b) =>
    label.test(b.textContent ?? ''),
  )
  if (!btn) throw new Error(`missing nav item ${String(label)}`)
  return btn
}

async function togglePanel(): Promise<void> {
  ;(document.querySelector('.settings-btn') as HTMLButtonElement).click()
  await tick()
}

describe('theme groups start collapsed whenever Appearance is shown', () => {
  it('on switching to the section, and again after expanding one', async () => {
    settings.setTheme('nebula-drift') // active theme in a group: still collapsed
    target = document.body.appendChild(document.createElement('div'))
    view = mount(Settings, { target })
    await tick()
    await togglePanel()
    navTo(/appearance/i).click()
    await tick()
    expect(heads()).toHaveLength(3)
    expect(expanded()).toEqual(['false', 'false', 'false'])
    expect(grids()).toBe(0)

    heads()[2]!.click()
    await tick()
    expect(expanded()).toEqual(['false', 'false', 'true'])
    expect(grids()).toBe(1)

    navTo(/general/i).click()
    await tick()
    navTo(/appearance/i).click()
    await tick()
    expect(expanded()).toEqual(['false', 'false', 'false'])
  })

  it('on reopening the panel straight into Appearance', async () => {
    target = document.body.appendChild(document.createElement('div'))
    view = mount(Settings, { target })
    await tick()
    await togglePanel()
    navTo(/appearance/i).click()
    await tick()
    heads()[0]!.click()
    await tick()
    expect(expanded()).toEqual(['true', 'false', 'false'])

    await togglePanel() // close
    await togglePanel() // reopen: the section is remembered
    expect(heads()).toHaveLength(3)
    expect(expanded()).toEqual(['false', 'false', 'false'])
  })
})
