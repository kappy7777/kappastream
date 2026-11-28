// Pins the favorites list entrance (Sidebar.svelte): it plays once per app
// run, each row's cascade slot is fixed from the first snapshot, and the
// first change of row order (the first status poll re-sorting live
// channels to the top, a drag, an added favorite) ends it in the same update
// that moves the rows — a keyed move would otherwise restart a row's CSS
// animation, and a slot read from the live index would re-run finished rows.
import { describe, it, expect, vi, afterEach } from 'vitest'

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

function seed(): void {
  localStorage.setItem(
    'twitch-favorites-v1',
    JSON.stringify([
      { name: 'chan1', addedAt: 1, order: 1 },
      { name: 'chan2', addedAt: 2, order: 2 },
      { name: 'chan3', addedAt: 3, order: 3 },
    ]),
  )
}
seed()

type SvelteApi = typeof import('svelte')
let view: object | null = null
let api: SvelteApi | null = null

afterEach(() => {
  if (view && api) void api.unmount(view)
  view = null
  vi.useRealTimers()
  seed()
})

const sidebar = (): HTMLElement => document.querySelector<HTMLElement>('.sidebar')!
const slots = (): Record<string, string> =>
  Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('.sidebar .fav')].map((el) => [
      el.dataset.favName!,
      el.style.getPropertyValue('--fav-i'),
    ]),
  )

// Each test needs a fresh module graph (the entrance flag is module state),
// and the Svelte runtime is part of it: mount/tick must come from the same
// fresh copy the component was compiled against.
async function freshSidebar() {
  vi.resetModules()
  api = await import('svelte')
  const Sidebar = (await import('./Sidebar.svelte')).default
  const { settings } = await import('./settings.svelte.ts')
  const { favoritesStore } = await import('./favorites.svelte')
  return { Sidebar, settings, favoritesStore, mount: api.mount, unmount: api.unmount, tick: api.tick }
}

describe('favorites list entrance', () => {
  it('plays on the first mount with slots from the first snapshot, and only once per run', async () => {
    const { Sidebar, mount, unmount, tick } = await freshSidebar()
    const target = document.body.appendChild(document.createElement('div'))
    view = mount(Sidebar, { target, props: { currentChannel: null, onselect: () => {} } })
    await tick()
    expect(sidebar().classList.contains('sidebar--entrance')).toBe(true)
    expect(slots()).toEqual({ chan1: '0', chan2: '1', chan3: '2' })

    // A remount later in the same run (e.g. the sidebar hidden and shown
    // again) never replays it.
    void unmount(view)
    view = mount(Sidebar, { target, props: { currentChannel: null, onselect: () => {} } })
    await tick()
    expect(sidebar().classList.contains('sidebar--entrance')).toBe(false)
    expect(slots()).toEqual({ chan1: '', chan2: '', chan3: '' })
  })

  it('ends on the first change of row order, in the update that moves the rows', async () => {
    const { Sidebar, settings, favoritesStore, mount, tick } = await freshSidebar()
    settings.setSortMode('manual')
    const target = document.body.appendChild(document.createElement('div'))
    view = mount(Sidebar, { target, props: { currentChannel: null, onselect: () => {} } })
    await tick()
    expect(sidebar().classList.contains('sidebar--entrance')).toBe(true)

    favoritesStore.reorder('chan3', 'chan1')
    await tick()
    const order = [...document.querySelectorAll<HTMLElement>('.sidebar .fav')].map((el) => el.dataset.favName)
    expect(order).toEqual(['chan3', 'chan1', 'chan2'])
    expect(sidebar().classList.contains('sidebar--entrance')).toBe(false)
    expect(slots()).toEqual({ chan1: '', chan2: '', chan3: '' })
    settings.setSortMode('auto')
  })

  it('drops the class once the cascade has run', async () => {
    vi.useFakeTimers()
    const { Sidebar, mount, tick } = await freshSidebar()
    const target = document.body.appendChild(document.createElement('div'))
    view = mount(Sidebar, { target, props: { currentChannel: null, onselect: () => {} } })
    await tick()
    expect(sidebar().classList.contains('sidebar--entrance')).toBe(true)
    vi.advanceTimersByTime(1500)
    await tick()
    expect(sidebar().classList.contains('sidebar--entrance')).toBe(false)
  })
})
