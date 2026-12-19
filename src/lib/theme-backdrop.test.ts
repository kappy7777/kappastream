import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { backdropRects, MAX_SLICES, type BackdropRect } from './native-aperture.svelte.ts'
import ThemeBackdrop from './ThemeBackdrop.svelte'

const win = { w: 1000, h: 600 }
const fmt = (v: number): string => String(v)
let app: ReturnType<typeof mount> | null = null

function render(rects: readonly BackdropRect[] | null, f = fmt, whole = false): HTMLElement {
  app = mount(ThemeBackdrop, {
    target: document.body,
    props: { focusStyle: '--focus-x: 5px;', rects, win, fmt: f, whole },
  })
  flushSync()
  return document.querySelector<HTMLElement>('.theme-backdrop-host')!
}

afterEach(() => {
  if (app) void unmount(app)
  app = null
  document.body.innerHTML = ''
})

const px = (el: HTMLElement, side: 'left' | 'top' | 'width' | 'height'): number => parseFloat(el.style[side])

describe('ThemeBackdrop', () => {
  it('is one unclipped layer without native video', () => {
    const host = render(null)
    const layers = host.querySelectorAll<HTMLElement>('.theme-backdrop')
    expect(layers).toHaveLength(1)
    expect(layers[0].style.clipPath).toBe('')
    expect(layers[0].querySelectorAll('i')).toHaveLength(3)
    expect(host.querySelector('.theme-backdrop-slice')).toBeNull()
  })

  it('shows the scene through plain rectangles around a video, never through a clip-path', () => {
    const rects = backdropRects({ x: 0, y: 0, ...win }, [{ x: 200, y: 80, w: 560, h: 315 }])
    expect(rects).toHaveLength(MAX_SLICES)
    const host = render(rects)
    const slices = [...host.querySelectorAll<HTMLElement>('.theme-backdrop-slice')]
    expect(slices).toHaveLength(4)
    slices.forEach((slice, i) => {
      expect([px(slice, 'left'), px(slice, 'top'), px(slice, 'width'), px(slice, 'height')]).toEqual([
        rects[i].left,
        rects[i].top,
        rects[i].width,
        rects[i].height,
      ])
      // The copy inside covers the window, whatever its slice shows of it.
      const layer = slice.querySelector<HTMLElement>('.theme-backdrop')!
      expect(px(slice, 'left') + px(layer, 'left')).toBe(0)
      expect(px(slice, 'top') + px(layer, 'top')).toBe(0)
      expect([px(layer, 'width'), px(layer, 'height')]).toEqual([win.w, win.h])
      expect(layer.style.clipPath).toBe('')
      expect(layer.style.getPropertyValue('--focus-x')).toBe('5px')
      expect(layer.querySelectorAll('i')).toHaveLength(3)
    })
  })

  it('maps every length through the zoom formatter', () => {
    const host = render([{ left: 10, top: 20, width: 30, height: 40 }], (v) => String(v / 2))
    const slice = host.querySelector<HTMLElement>('.theme-backdrop-slice')!
    expect([px(slice, 'left'), px(slice, 'top'), px(slice, 'width'), px(slice, 'height')]).toEqual([5, 10, 15, 20])
    const layer = slice.querySelector<HTMLElement>('.theme-backdrop')!
    expect([px(layer, 'left'), px(layer, 'top'), px(layer, 'width'), px(layer, 'height')]).toEqual([-5, -10, 500, 300])
  })

  it('clips one layer when there are more rectangles than slices', () => {
    const holes = [
      { x: 100, y: 50, w: 300, h: 170 },
      { x: 500, y: 50, w: 300, h: 170 },
    ]
    const rects = backdropRects({ x: 0, y: 0, ...win }, holes)
    expect(rects.length).toBeGreaterThan(MAX_SLICES)
    const host = render(rects)
    expect(host.querySelector('.theme-backdrop-slice')).toBeNull()
    expect(host.querySelector<HTMLElement>('.theme-backdrop')!.getAttribute('style')).toContain("clip-path: path('M0 0")
  })

  it('cuts the hole into a single scene when asked to', () => {
    const rects = backdropRects({ x: 0, y: 0, ...win }, [{ x: 200, y: 80, w: 560, h: 315 }])
    const host = render(rects, fmt, true)
    expect(host.querySelector('.theme-backdrop-slice')).toBeNull()
    const layers = host.querySelectorAll<HTMLElement>('.theme-backdrop')
    expect(layers).toHaveLength(1)
    expect(layers[0].style.clipPath).toContain('M0 80H200V395H0Z')
  })

  it('cuts on whole device pixels', () => {
    const before = window.devicePixelRatio
    Object.defineProperty(window, 'devicePixelRatio', { value: 1.5, configurable: true })
    try {
      const host = render([{ left: 1059, top: 0, width: 221, height: 600 }], (v) => String(+v.toFixed(2)), true)
      // 1059 is 1588.5 device px, so the cut moves to 1589.
      expect(host.querySelector<HTMLElement>('.theme-backdrop')!.style.clipPath).toContain('M1059.33 0H1280')
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { value: before, configurable: true })
    }
  })

  it('paints nothing while the native backdrop paints nothing', () => {
    const host = render([])
    expect(host.querySelector('.theme-backdrop-slice')).toBeNull()
    expect(host.querySelector<HTMLElement>('.theme-backdrop')!.style.clipPath).toBe('inset(50%)')
  })
})
