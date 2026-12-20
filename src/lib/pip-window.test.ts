import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from './storage-keys'

type Size = { width: number; height: number }
type Resized = (event: { payload: Size }) => void

const win = vi.hoisted(() => ({
  resized: null as Resized | null,
  asked: [] as { width: number; height: number }[],
}))

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: () => Promise.resolve(null),
  convertFileSrc: (path: string, scheme: string) => `${scheme}://localhost/${path}`,
}))
vi.mock('@tauri-apps/api/event', () => ({
  emit: () => Promise.resolve(),
  listen: () => Promise.resolve(() => {}),
}))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    setAlwaysOnTop: () => Promise.resolve(),
    setSize: ({ width, height }: Size) => {
      win.asked.push({ width, height })
      return Promise.resolve()
    },
    onResized: (handler: Resized) => {
      win.resized = handler
      return Promise.resolve(() => {})
    },
    onMoved: () => Promise.resolve(() => {}),
    onCloseRequested: () => Promise.resolve(() => {}),
    close: () => Promise.resolve(),
  }),
}))

let close: (() => void) | null = null

/** Start a page with this hash, as a window of the app does. */
async function open(hash: string): Promise<void> {
  window.location.hash = hash
  const { default: PipWindow } = await import('../PipWindow.svelte')
  if (hash !== '#pip') return
  // Of the same module generation as the component.
  const { flushSync, mount, unmount } = await import('svelte')
  const pip = mount(PipWindow, { target: document.body })
  close = () => void unmount(pip)
  flushSync()
  await vi.waitFor(() => expect(win.resized).not.toBeNull())
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  win.resized = null
  win.asked = []
  document.documentElement.removeAttribute('style')
})

afterEach(() => {
  vi.useRealTimers()
  close?.()
  close = null
  document.body.innerHTML = ''
  window.location.hash = ''
})

describe('the floating window', () => {
  it('is not enlarged by the UI scale, which would push its controls out of sight', async () => {
    localStorage.setItem(STORAGE_KEYS.uiScale, '1.5')
    await open('')
    expect(document.documentElement.style.zoom).toBe('1.5')

    vi.resetModules()
    document.documentElement.removeAttribute('style')
    await open('#pip')
    expect(document.documentElement.style.zoom).toBeFalsy()
  })

  it('takes 16:9 after a drag, also one that rested and went on', async () => {
    await open('#pip')
    win.asked = []
    vi.useFakeTimers()

    win.resized!({ payload: { width: 640, height: 500 } })
    vi.advanceTimersByTime(300)
    expect(win.asked).toEqual([{ width: 640, height: 360 }])
    win.resized!({ payload: { width: 640, height: 360 } })

    win.resized!({ payload: { width: 800, height: 600 } })
    vi.advanceTimersByTime(1000)
    expect(win.asked.slice(1)).toEqual([{ width: 800, height: 450 }])

    win.resized!({ payload: { width: 800, height: 450 } })
    vi.advanceTimersByTime(5000)
    expect(win.asked).toHaveLength(2)
  })
})
