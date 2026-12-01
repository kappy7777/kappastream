import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import BarLayer from './BarLayer.svelte'
import ThemeLayers from './ThemeLayers.svelte'
import { layerProps } from './theme-layers-test-props.svelte'
import { layerHosts } from './theme-layers/hosts'
import { settings } from './settings.svelte'
import type { VideoBackend } from './video-backend'

type Mounted = ReturnType<typeof mount>
let apps: Mounted[] = []
const root = document.documentElement

/** The sidebar as far as the art reads it. */
function sidebar(): HTMLElement {
  const side = document.createElement('aside')
  side.className = 'sidebar'
  const list = document.createElement('div')
  list.className = 'sidebar-list'
  const bar = document.createElement('header')
  bar.className = 'bar'
  bar.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 40)
  side.append(list)
  document.body.append(bar, side)
  for (const el of [side, list]) el.getBoundingClientRect = () => new DOMRect(0, 40, 220, 600)
  return list
}

async function settle(): Promise<void> {
  flushSync()
  await vi.advanceTimersByTimeAsync(400)
  flushSync()
}

beforeEach(() => {
  vi.useFakeTimers()
  // Loaded by the component on demand; here so that the fake clock need not wait for it.
  return Promise.all([
    import('./theme-layers/contour'),
    import('./theme-layers/rain'),
    import('./theme-layers/art/skyline'),
    import('./theme-layers/art/kintsugi'),
    import('./theme-layers/art/night'),
  ]).then(() => undefined)
})
afterEach(() => {
  for (const a of apps) void unmount(a)
  apps = []
  document.body.replaceChildren()
  settings.setTheme('amethyst')
  flushSync()
  vi.useRealTimers()
})

function start(): HTMLElement {
  const list = sidebar()
  apps.push(mount(BarLayer, { target: list, props: { part: 'rows' } }))
  apps.push(mount(BarLayer, { target: document.body, props: { part: 'title' } }))
  apps.push(mount(ThemeLayers, { target: document.body, props: layerProps }))
  flushSync()
  return list
}

describe('ThemeLayers', () => {
  it('draws for a motion that has a scene and leaves nothing behind for one that has none', async () => {
    settings.setTheme('moss-contour')
    start()
    await settle()
    expect(root.dataset.layers).toBe('contour')
    expect(layerHosts().get('rows')?.childElementCount).toBeGreaterThan(0)
    expect(document.querySelector('.theme-back')?.childElementCount).toBeGreaterThan(0)

    settings.setTheme('amethyst')
    await settle()
    expect(root.dataset.layers).toBeUndefined()
    expect(layerHosts().get('rows')).toBeUndefined()
    expect(document.querySelector('.theme-back')?.childElementCount).toBe(0)
  })

  it('holds no element for a theme without motion', async () => {
    settings.setTheme('amethyst')
    const list = start()
    await settle()
    expect(list.querySelector('.bar-layer')).toBeNull()
    expect(root.dataset.layers).toBeUndefined()
  })

  it('keeps what did not change', async () => {
    settings.setTheme('moss-contour')
    start()
    await settle()
    const before = layerHosts().get('rows')?.firstElementChild
    const slice = document.querySelector('.theme-back')?.firstElementChild
    layerProps.win = { ...layerProps.win }
    await settle()
    expect(layerHosts().get('rows')?.firstElementChild).toBe(before)
    expect(document.querySelector('.theme-back')?.firstElementChild).toBe(slice)
  })

  it('draws only where native video leaves room', async () => {
    settings.setTheme('moss-contour')
    layerProps.rects = [{ left: 0, top: 0, width: 1280, height: 60 }]
    start()
    await settle()
    const slices = [...(document.querySelector('.theme-back')?.children ?? [])] as HTMLElement[]
    expect(slices).toHaveLength(1)
    expect([slices[0].style.width, slices[0].style.height]).toEqual(['1280px', '60px'])
    layerProps.rects = null
  })

  it('is as tall as the list, and taller only with rows that overflow it', async () => {
    settings.setTheme('moss-contour')
    const list = start()
    await settle()
    const rows = layerHosts().get('rows')!
    expect(rows.style.getPropertyValue('--rows-h')).toBe('100%')

    const row = document.createElement('div')
    row.className = 'fav'
    Object.defineProperty(row, 'offsetHeight', { value: 900 })
    Object.defineProperty(list, 'clientHeight', { value: 600 })
    Object.defineProperty(list, 'scrollHeight', { value: 900 })
    list.append(row)
    layerProps.win = { ...layerProps.win }
    await settle()
    expect(rows.style.getPropertyValue('--rows-h')).toBe('900px')
  })

  it('draws a paused scene anew and goes on where it was', async () => {
    settings.setTheme('neon-skyline')
    const on = new Map<string, () => void>()
    // A class: $state would wrap a plain object and not see it change.
    class Backend {
      paused = false
      on(name: string, f: () => void): () => void {
        on.set(name, f)
        return () => on.delete(name)
      }
    }
    const backend = new Backend()
    layerProps.backend = backend as unknown as VideoBackend
    start()
    await settle()
    await settle()
    expect(layerHosts().get('title')?.childElementCount).toBeGreaterThan(0)
    const before = layerHosts().get('title')?.innerHTML
    backend.paused = true
    on.get('pause')!()
    await vi.advanceTimersByTimeAsync(700)
    await settle()
    expect(root.hasAttribute('data-layers-paused')).toBe(true)
    expect(layerHosts().get('title')?.innerHTML).not.toBe(before)
    backend.paused = false
    on.get('playing')!()
    await settle()
    expect(root.hasAttribute('data-layers-paused')).toBe(false)
    expect(layerHosts().get('title')?.innerHTML).toBe(before)
    layerProps.backend = null
  })

  it('hides the theme’s old scene only where the new one replaces it', async () => {
    settings.setTheme('kintsugi')
    start()
    await settle()
    expect(root.hasAttribute('data-layers-own')).toBe(true)
    settings.setTheme('sapphire-night')
    await settle()
    expect(root.hasAttribute('data-layers-own')).toBe(false)
  })
})
