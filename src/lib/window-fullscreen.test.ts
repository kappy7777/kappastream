// The page follows the window into fullscreen and back, also where the window
// keeps its size and no resize tells of it.
import { afterEach, expect, it, vi } from 'vitest'
import { mount, unmount } from 'svelte'
import { STREAMLINK_STATUS_OK } from './test-streamlink-status'

const host = vi.hoisted(() => ({ os: 'windows', fullscreen: false, resize: () => {} }))

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: vi.fn(async (cmd: string) => {
    switch (cmd) {
      case 'target_os':
        return host.os
      case 'streamlink_status':
        return STREAMLINK_STATUS_OK
      case 'gql_fetch':
        return { data: { users: [] } }
      default:
        return undefined
    }
  }),
}))

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => {}),
  emit: vi.fn(async () => {}),
}))

vi.mock('@tauri-apps/api/window', () => {
  const known: Record<string, unknown> = {
    then: undefined,
    isFullscreen: async () => host.fullscreen,
    setFullscreen: async (on: boolean) => {
      host.fullscreen = on
    },
    onResized: async (handler: () => void) => {
      host.resize = handler
      return () => {}
    },
  }
  const win = new Proxy(known, { get: (t, name: string) => (name in t ? t[name] : async () => () => {}) })
  return { getCurrentWindow: () => win, PhysicalSize: { from: (v: unknown) => v } }
})

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver
}

// Read once, when the app loads: without it the welcome screen takes the keys.
localStorage.setItem('app-last-seen-version-v1', '99.0.0')
const App = (await import('../App.svelte')).default

let view: ReturnType<typeof mount> | null = null

async function start(): Promise<void> {
  view = mount(App, { target: document.body })
  await settled()
}

afterEach(() => {
  if (view) void unmount(view)
  view = null
  host.fullscreen = false
})

const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 100))
const fillsTheWindow = (): boolean => document.querySelector('.app--fullscreen') !== null

async function pressF(): Promise<void> {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }))
  await settled()
}

it('F switches both ways on Windows without any resize', async () => {
  await start()
  await pressF()
  expect([host.fullscreen, fillsTheWindow()]).toEqual([true, true])
  await pressF()
  expect([host.fullscreen, fillsTheWindow()]).toEqual([false, false])
})

it('a resize is followed whoever caused it', async () => {
  await start()
  host.fullscreen = true
  host.resize()
  await settled()
  expect(fillsTheWindow()).toBe(true)
})

it('an element that leaves fullscreen takes the window along', async () => {
  host.fullscreen = true
  await start()
  expect(fillsTheWindow()).toBe(true)
  host.fullscreen = false
  document.dispatchEvent(new Event('fullscreenchange'))
  await settled()
  expect(fillsTheWindow()).toBe(false)
})
