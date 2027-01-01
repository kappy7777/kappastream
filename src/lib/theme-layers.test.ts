// @vitest-environment happy-dom
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readArt } from './theme-layers/adapt'
import { boxIn, crop, reachOf, type Reach } from './theme-layers/crop'

import { outside } from './theme-layers/art/current'
import { WAVE } from './theme-layers/art/tide'
import { chain, scene as contour } from './theme-layers/contour'
import { scene as rain } from './theme-layers/rain'
import { build, MARKER_RISE, type LayerArt, type LayerScene, type Shape } from './theme-layers/kit'
import { around, FOOT, FOOT_ICONS, measureLayout, type Box, type ThemeLayout } from './theme-layers/layout'
import { layerScene } from './theme-layers'
import type { ThemeMotion } from './settings.svelte'

const SCENES: Record<string, LayerScene> = { contour, rain }

const row = (y: number, h: number, live: boolean, active = false) => ({ y, h, live, active })

function layout(over: Partial<ThemeLayout> = {}): ThemeLayout {
  return {
    w: 1280,
    h: 659,
    video: { x: 223, y: 58, w: 853, h: 487 },
    playing: true,
    title: {
      x: 0,
      y: 0,
      w: 1280,
      h: 43,
      gaps: [
        [150, 480],
        [820, 1005],
      ],
    },
    side: {
      x: 0,
      y: 43,
      w: 220,
      h: 616,
      icons: false,
      head: 39,
      rows: [row(0, 61, true), row(61, 61, true, true), row(122, 45, false), row(167, 45, false)],
      end: 212,
      inner: 577,
      scrolls: false,
      room: 365,
      tail: 365,
      foot: 0,
    },
    chat: { x: 1080, y: 43, w: 200, h: 616 },
    status: { x: 220, y: 559, w: 859, h: 100, free: 408, low: 44 },
    stage: { x: 220, y: 43, w: 859, h: 516 },
    ...over,
  }
}

const iconRail = layout({
  video: { x: 120, y: 48, w: 894, h: 506 },
  side: {
    x: 0,
    y: 43,
    w: 56,
    h: 616,
    icons: true,
    head: 4,
    rows: [row(0, 42, true, true), row(42, 42, false)],
    end: 84,
    inner: 612,
    scrolls: false,
    room: 528,
    tail: 528,
    foot: 0,
  },
  stage: { x: 56, y: 43, w: 1023, h: 516 },
})
/** Favorites in an order of one's own, where live ones can follow offline ones. */
const byHand = layout()
byHand.side!.rows = [row(0, 45, false), row(45, 45, false), row(90, 61, true), row(151, 61, true, true)]
const bare = layout({ side: null, chat: null, status: null, title: null })
const idle = layout({ playing: false })

const LAYOUTS: Record<string, ThemeLayout> = { full: layout(), icons: iconRail, 'hand-sorted': byHand, bare, idle }

function regions(l: ThemeLayout): { stage: Box[]; back: Box[] } {
  return {
    stage: l.stage ? around(l.stage, l.video) : [],
    back: around({ x: 0, y: 0, w: l.w, h: l.h }, l.video),
  }
}

function allShapes(art: LayerArt, l: ThemeLayout): Shape[] {
  const { stage, back } = regions(l)
  return [
    ...(art.title ?? []),
    ...(art.side ?? []),
    ...(art.rows ?? []),
    ...(art.chat ?? []),
    ...(art.status ?? []),
    ...(art.stage ? stage.flatMap(art.stage) : []),
    ...(art.back ? back.flatMap(art.back) : []),
  ]
}

function walk(shapes: Shape[], f: (s: Shape) => void): void {
  for (const s of shapes) {
    f(s)
    if (s.kids) walk(s.kids, f)
  }
}

const css = readFileSync('src/theme-layers.css', 'utf8')

describe('bar layer scenes', () => {
  for (const [name, scene] of Object.entries(SCENES)) {
    for (const [layoutName, l] of Object.entries(LAYOUTS)) {
      it(`${name} draws sound shapes for the ${layoutName} layout`, () => {
        walk(allShapes(scene.draw(l), l), (s) => {
          const text = JSON.stringify([s.attrs, s.style])
          expect(text).not.toMatch(/NaN|Infinity|undefined|null,?"/)
          for (const key of ['width', 'height', 'r', 'rx', 'ry']) {
            const v = s.attrs?.[key]
            if (v !== undefined) expect(Number(v)).toBeGreaterThanOrEqual(0)
          }
          expect(s.style ?? '').not.toMatch(/(?:width|height):-/)
        })
      })
    }

    it(`${name} draws the same shapes for the same layout`, () => {
      const l = layout()
      expect(JSON.stringify(allShapes(scene.draw(l), l))).toBe(JSON.stringify(allShapes(scene.draw(layout()), l)))
    })

    it(`${name} uses only classes the stylesheet has`, () => {
      const used = new Set<string>()
      walk(allShapes(scene.draw(layout()), layout()), (s) => {
        for (const c of s.attrs?.class?.split(' ') ?? []) used.add(c)
      })
      // The plain holders have nothing to say.
      used.delete('tl-hold')
      used.delete('tl-run--0')
      for (const c of used) expect(css, c).toContain(`.${c}`)
    })

    it(`${name} never fades a parent of something that moves`, () => {
      const moving = new Set([...css.matchAll(/\.(tl-[a-z]+) \{[^}]*animation:/g)].map((m) => m[1]))
      const moves = (s: Shape): boolean => s.attrs?.class?.split(' ').some((c) => moving.has(c)) ?? false
      const holds = (s: Shape): boolean => (s.kids ?? []).some((k) => moves(k) || holds(k))
      for (const l of Object.values(LAYOUTS)) {
        walk(allShapes(scene.draw(l), l), (s) => {
          if (holds(s)) expect(s.style ?? '').not.toMatch(/(?:^|;)opacity/)
        })
      }
    })

    it(`${name} draws what stands still before what moves`, () => {
      const moving = new Set([...css.matchAll(/\.(tl-[a-z]+) \{[^}]*animation:/g)].map((m) => m[1]))
      const moves = (s: Shape): boolean =>
        (s.attrs?.class?.split(' ').some((c) => moving.has(c)) ?? false) || (s.kids ?? []).some(moves)
      const l = layout()
      const art = scene.draw(l)
      const lists = [art.title, art.side, art.rows, art.chat, art.status]
      if (art.stage) lists.push(...regions(l).stage.map(art.stage))
      for (const list of lists) {
        const order = (list ?? []).map(moves)
        expect(order).toEqual([...order].sort())
      }
    })

    it(`${name} stays within its moving parts`, () => {
      const moving = new Set([...css.matchAll(/\.(tl-[a-z]+) \{[^}]*animation:/g)].map((m) => m[1]))
      let count = 0
      walk(allShapes(scene.draw(layout()), layout()), (s) => {
        if (s.attrs?.class?.split(' ').some((c) => moving.has(c))) count++
      })
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(36)
    })
  }

  it('is registered for the motions that have one', async () => {
    expect(layerScene('contour')).toBeDefined()
    expect(layerScene(undefined)).toBeUndefined()
    expect(await layerScene('rain')?.()).toBe(rain)
  })
})

describe('scenes from drawing strings', () => {
  const names = readdirSync('src/lib/theme-layers/art')
    .map((f) => f.replace('.ts', ''))
    .filter((f) => f !== 'kit' && f !== 'types')
  const partsOf = (art: LayerArt, l: ThemeLayout): Shape[] => [
    ...allShapes(art, l),
    ...(art.free ?? []),
    ...(art.scene ?? []),
  ]
  const framesOf = (art: LayerArt): Map<string, string> =>
    new Map([...(art.css ?? '').matchAll(/@keyframes ([\w-]+)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].map((m) => [m[1], m[2]]))
  const moves = (s: Shape): boolean => /animation:(?!none)/.test(s.style ?? '') || (s.kids ?? []).some(moves)

  it('covers every motion that has no scene of its own', () => {
    expect(names.length).toBe(34)
  })

  for (const name of names) {
    describe(name, () => {
      const scene = (): Promise<LayerScene> => layerScene(name as ThemeMotion)!()

      it('draws sound shapes and only cheap motion', async () => {
        const s = await scene()
        for (const l of [layout(), iconRail, byHand, idle, layout({ side: null, chat: null, status: null })]) {
          const art = s.draw(l)
          const shapes = partsOf(art, l)
          if (l.side) expect(shapes.length).toBeGreaterThan(0)
          walk(shapes, (x) => expect(JSON.stringify([x.attrs, x.style])).not.toMatch(/NaN|Infinity|undefined/))
          expect(art.css).not.toMatch(/var\(--/)
          for (const body of framesOf(art).values()) {
            for (const [, prop] of body.matchAll(/([\w-]+)\s*:/g)) expect(['transform', 'opacity']).toContain(prop)
          }
        }
      })

      it('never fades a parent of something that moves', async () => {
        const art = (await scene()).draw(layout(), true)
        const frames = framesOf(art)
        walk(partsOf(art, layout()), (x) => {
          if (x.tag === 'svg' || !(x.kids ?? []).some(moves)) return
          const names2 = (/animation:([^;]*)/.exec(x.style ?? '')?.[1] ?? '').split(/[\s,]+/)
          expect(names2.some((n) => /opacity/.test(frames.get(n) ?? ''))).toBe(false)
          expect(x.style ?? '').not.toMatch(/(?:^|;)opacity:/)
        })
      })

      it('marks a live card', async () => {
        const s = await scene()
        const off = layout()
        off.side!.rows = off.side!.rows.map((r) => ({ ...r, live: false }))
        // On the card, or behind its glass.
        const seen = (l: ThemeLayout): string => JSON.stringify([s.draw(l).rows, allShapes(s.draw(l), l)])
        expect(seen(layout())).not.toBe(seen(off))
      })

      it('draws nothing around a video that is not there', async () => {
        const s = await scene()
        const art = s.draw(idle)
        // The same wherever the stand-in is.
        const moved = s.draw({ ...idle, video: { x: 300, y: 200, w: 320, h: 180 } })
        // Koi swim one round through all the bars, so their way may differ.
        const stageOf = (a: LayerArt): string =>
          JSON.stringify(a.stage?.({ x: 0, y: 0, w: 859, h: 516 })).replace(/animation:[^;"]*/g, '')
        expect(stageOf(art)).toBe(stageOf(moved))
      })

      it('leaves what moves to the document while paused', async () => {
        expect(JSON.stringify(partsOf((await scene()).draw(layout(), false, true), layout()))).not.toMatch(/ paused/)
      })
    })
  }

  it('reads drawing elements and nothing else', () => {
    expect(readArt('<i style="left:0"><svg width="2"><path d="M0 0"/></svg></i>')).toHaveLength(1)
    for (const bad of [
      '<script></script>',
      '<img src="x">',
      '<i onclick="x()"></i>',
      '<svg><use href="#a"/></svg>',
      '<i style="background:url(https://example.com/x)"></i>',
      '<i>text</i>',
      '<i>',
    ]) {
      expect(() => readArt(bad), bad).toThrow()
    }
  })
})

describe('cutting a layer to a strip', () => {
  const still: Reach = () => ({ px: 0, scale: 0, moves: false, turns: false })
  const strip = { x: 100, y: 500, w: 800, h: 60 }

  it('cuts a fade and its drawing to the strip', () => {
    const [s] = crop(
      readArt('<i style="inset:0"><svg width="1000" height="600" viewBox="0 0 1000 600"><path d="M0 0"/></svg></i>'),
      strip,
      1000,
      600,
      still,
    )
    expect(boxIn(s, 1000, 600)).toEqual(strip)
    expect(s.kids?.[0].attrs?.viewBox).toBe('100 500 800 60')
  })

  it('keeps a plate’s pattern where it was', () => {
    const plate =
      '<i data-p="y 300 18 0" style="left:-18px;top:0;width:1036px;height:600px"><i style="left:0;top:-300px;width:1036px;height:900px;--d:300px"><svg width="100%" height="100%"><defs><pattern id="p" x="18" y="0" width="200" height="300"><path d="M0 0"/></pattern></defs><rect width="100%" height="100%"/></svg></i></i>'
    const [whole] = readArt(plate)
    const [cut] = crop([whole], strip, 1000, 600, still)
    // Where the pattern begins in the window, before and after.
    const origin = (s: Shape): number[] => {
      const outer = boxIn(s, 1000, 600)!
      const inner = boxIn(s.kids![0], outer.w, outer.h)!
      const pattern = s.kids![0].kids![0].kids![0].kids![0]
      return [outer.x + inner.x + Number(pattern.attrs!.x), outer.y + inner.y + Number(pattern.attrs!.y)]
    }
    expect(origin(cut)).toEqual(origin(whole))
    expect(boxIn(cut.kids![0], 836, 60)).toEqual({ x: 0, y: -300, w: 836, h: 360 })
  })

  it('drops what the strip cannot show and keeps what can come into it', () => {
    const at = (y: number): Shape[] =>
      readArt(`<i style="left:200px;top:${y}px;width:20px;height:20px;animation:a 9s infinite"></i>`)
    const reach =
      (px: number): Reach =>
      () => ({ px, scale: 0, moves: true, turns: false })
    expect(crop(at(40), strip, 1000, 600, reach(8))).toHaveLength(0)
    expect(crop(at(40), strip, 1000, 600, reach(420))).toHaveLength(1)
    expect(crop(at(520), strip, 1000, 600, reach(0))).toHaveLength(1)
  })

  it('measures how far keyframes carry something', () => {
    expect(reachOf('to{transform:translate(12px,-90px)}')).toMatchObject({ px: 90, turns: false })
    expect(reachOf('50%{transform:scale(1.05)}')?.scale).toBeCloseTo(0.05)
    expect(reachOf('to{transform:rotate(360deg)}')?.turns).toBe(true)
    expect(reachOf('to{transform:translateX(50%)}')).toBeNull()
  })
})

describe('bar layer stylesheet', () => {
  it('animates transform and opacity only', () => {
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)]
    expect(frames.length).toBeGreaterThan(5)
    for (const [, body] of frames) {
      for (const [, prop] of body.matchAll(/([\w-]+)\s*:/g)) expect(['transform', 'opacity']).toContain(prop)
    }
  })

  it('moves each bar’s own fill onto its layer', () => {
    const app = readFileSync('src/App.svelte', 'utf8')
    const side = readFileSync('src/lib/Sidebar.svelte', 'utf8')
    const own = (source: string, bar: string): string =>
      new RegExp(`:global\\(:root\\[data-gradient\\]\\) \\.${bar} \\{\\s*background: ([^;]+);`).exec(source)?.[1] ?? bar
    const layer = (part: string): string | undefined =>
      new RegExp(`\\.bar-layer--${part} \\{\\s*background: ([^;]+);`).exec(css)?.[1]
    expect(layer('title')).toBe(own(app, 'bar'))
    expect(layer('status')).toBe(own(app, 'stream-info'))
    expect(layer('chat')).toBe(own(app, 'chat'))
    expect(layer('side')).toBe(own(side, 'sidebar'))
  })

  it('covers each bar’s art with the bar’s own fill, opaque, above the theme’s opacity', () => {
    const layer = (part: string): string =>
      new RegExp(`\\.bar-layer--${part} \\{\\s*background: ([^;]+);`).exec(css)?.[1] ?? part
    const opaque = (fill: string): string =>
      fill.replace('var(--glass-panel)', 'var(--bg-panel)').replace('var(--glass-app)', 'var(--bg-app)')
    const cover = (host: string): string | undefined =>
      new RegExp(
        `\\[data-glass-cover\\] ${host.replace(/[\\().]/g, '\\$&')}\\.edge-host::after \\{\\s*background: ([^;]+);`,
      ).exec(css)?.[1]
    expect(cover('.bar')).toBe(opaque(layer('title')))
    expect(cover('.sidebar')).toBe(opaque(layer('side')))
    expect(cover(':is(.chat, .mv-chat)')).toBe(opaque(layer('chat')))
    expect(cover('.stream-info')).toBe(opaque(layer('status')))
    // Over the layers, under the bar's own content and popups.
    const rule = /\[data-glass-cover\] (:is\([^)]*\))\.edge-host::after \{([^}]*)\}/.exec(css)
    for (const host of ['.bar', '.sidebar', '.chat', '.mv-chat', '.stream-info']) expect(rule?.[1]).toContain(host)
    expect(rule?.[2]).toMatch(/z-index: -1;/)
    expect(rule?.[2]).toMatch(/opacity: var\(--glass-cover, 0\);/)
  })

  it('lets the favorites run to the bottom of the sidebar, over the picture at its foot', () => {
    for (const [, sel, body] of css.matchAll(/([^{}]*\.sidebar-list[^{}]*)\{([^}]*)\}/g)) {
      expect(body, sel).not.toMatch(/margin|padding|height|bottom/)
    }
  })

  it('outweighs the scoped rules that fill the bars', () => {
    // :root[data-gradient] .bar.svelte-hash is four classes' worth.
    const rule = /(:root[^{}]*edge-host) \{\s*background: transparent;/.exec(css)?.[1] ?? ''
    const weight = (rule.match(/\[|:root|\.edge-host/g) ?? []).length + (rule.includes(':is(') ? 1 : 0)
    expect(weight).toBeGreaterThan(4)
    for (const bar of ['.bar', '.sidebar', '.chat', '.stream-info']) expect(rule).toContain(bar)
  })

  it('runs every animation forwards and names it', () => {
    for (const [, value] of css.matchAll(/animation:\s*([^;]+);/g)) {
      expect(value).toMatch(/^tl-/)
      expect(value).not.toMatch(/alternate|reverse/)
    }
  })

  it('holds every layer still while paused, also where a scene writes the animation on the element', () => {
    const rule = /:root\[data-layers-paused\] ([^{}]+) \{\s*animation-play-state: ([^;]+);/.exec(css)
    expect(rule?.[1]).toBe(':is(.bar-layer, .theme-back, .theme-backdrop > i) :is(i, b)')
    expect(rule?.[2]).toBe('paused !important')
  })

  it('stays in motion whatever the system says about motion', () => {
    expect(css).not.toContain('prefers-reduced-motion')
  })

  it('puts no stacking context on the bars, whose popups must rise above them', () => {
    for (const [, sel, body] of css.matchAll(
      /([^{}]*(?:edge-host|\.sidebar|\.chat|\.bar |\.stream-info)[^{}]*)\{([^}]*)\}/g,
    )) {
      // The layers and the cover over them are boxes of their own.
      if (/bar-layer|::after/.test(sel)) continue
      expect(body, sel).not.toMatch(/isolation|z-index|opacity|transform:|filter|will-change|contain/)
    }
  })
})

describe('chaining line segments', () => {
  it('strings segments together whatever their order and direction', () => {
    expect(
      chain([
        ['b', 'c'],
        ['b', 'a'],
        ['c', 'd'],
      ]),
    ).toBe('MaLbLcLd')
  })
  it('closes rings and loses nothing', () => {
    const d = chain([
      ['a', 'b'],
      ['b', 'c'],
      ['c', 'a'],
      ['x', 'y'],
    ])
    expect(d.match(/L/g)).toHaveLength(4)
    expect(d.match(/M/g)).toHaveLength(2)
  })
})

describe('build', () => {
  it('makes elements without parsing markup', () => {
    const el = build({
      tag: 'i',
      attrs: { class: 'tl-clip' },
      style: 'left:1px',
      kids: [{ tag: 'svg', kids: [{ tag: 'path', attrs: { d: '<b>M0 0</b>' } }] }],
    })
    expect((el as HTMLElement).tagName.toLowerCase()).toBe('i')
    expect((el as HTMLElement).style.left).toBe('1px')
    const p = (el as HTMLElement).querySelector('path')
    expect(p?.namespaceURI).toBe('http://www.w3.org/2000/svg')
    expect(p?.getAttribute('d')).toBe('<b>M0 0</b>')
    expect(p?.childElementCount).toBe(0)
  })
})

describe('around', () => {
  const box = { x: 100, y: 50, w: 800, h: 500 }
  const area = (r: Box[]): number => r.reduce((s, b) => s + b.w * b.h, 0)

  it('leaves exactly the hole', () => {
    const hole = { x: 150, y: 90, w: 700, h: 400 }
    const r = around(box, hole)
    expect(r).toHaveLength(4)
    expect(area(r)).toBe(800 * 500 - 700 * 400)
  })

  it('drops the sides a hole reaches past', () => {
    expect(around(box, { x: 100, y: 90, w: 800, h: 400 })).toHaveLength(2)
    expect(around(box, { x: 0, y: 0, w: 2000, h: 2000 })).toHaveLength(0)
  })

  it('is the whole box without a hole in it', () => {
    expect(area(around(box, { x: 3000, y: 60, w: 10, h: 10 }))).toBe(800 * 500)
  })
})

describe('measureLayout', () => {
  it('reads the bars in page px and tells a live row from an offline one', () => {
    document.body.replaceChildren()
    const at = (el: Element, x: number, y: number, w: number, h: number): void => {
      el.getBoundingClientRect = () => new DOMRect(x, y, w, h)
    }
    const make = (cls: string, parent: Element, x: number, y: number, w: number, h: number): HTMLElement => {
      const el = document.createElement('div')
      el.className = cls
      at(el, x, y, w, h)
      parent.append(el)
      return el
    }
    const bar = make('bar', document.body, 0, 0, 1920, 66)
    make('bar-left', bar, 18, 8, 200, 50)
    make('search-wrap', bar, 740, 8, 440, 50)
    make('bar-right', bar, 1500, 8, 400, 50)
    const side = make('sidebar', document.body, 0, 66, 330, 900)
    const list = make('sidebar-list', side, 0, 126, 330, 840)
    for (const [cls, y] of [
      ['fav fav--active', 0],
      ['fav fav--offline', 61],
    ] as const) {
      const el = make(cls, list, 0, 0, 330, 90)
      // On its way to a new place, which is where the art is drawn for.
      el.style.position = 'relative'
      el.style.top = '-40px'
      Object.defineProperty(el, 'offsetTop', { value: y - 40 })
      Object.defineProperty(el, 'offsetHeight', { value: 60 })
    }
    const l = measureLayout(document, { w: 1920, h: 990 }, 1.5, { x: 345, y: 96, w: 1260, h: 720 })
    expect(l.w).toBe(1280)
    expect(l.video).toEqual({ x: 230, y: 64, w: 840, h: 480 })
    expect(l.title?.h).toBe(44)
    expect(l.title?.gaps).toHaveLength(2)
    expect(l.side?.head).toBe(40)
    expect(l.side?.rows.map((r) => r.y)).toEqual([0, 61])
    expect(l.side?.rows.map((r) => [r.live, r.active])).toEqual([
      [true, true],
      [false, false],
    ])
    expect(l.side?.tail).toBe(560 - 121)
    expect(l.side?.foot).toBe(0)
    expect(l.chat).toBeNull()
    expect(measureLayout(document, { w: 1920, h: 990 }, 1.5, null).playing).toBe(false)
  })

  it('gives a scene with a picture under the favorites a foot, as if that much were free past the rows', () => {
    const sidebar = (rows: number, icons = false): void => {
      document.body.replaceChildren()
      const make = (cls: string, parent: Element, y: number, h: number): HTMLElement => {
        const el = document.createElement('div')
        el.className = cls
        el.getBoundingClientRect = () => new DOMRect(0, y, 330, h)
        parent.append(el)
        return el
      }
      const bar = make('bar', document.body, 0, 66)
      make('search-wrap', bar, 8, 50)
      const side = make(icons ? 'sidebar sidebar--icons' : 'sidebar', document.body, 66, 900)
      // The list runs to the sidebar's bottom: 600 px at a zoom of 1.5.
      const list = make('sidebar-list', side, 66, 900)
      for (let i = 0; i < rows; i++) {
        const el = make('fav', list, 0, 90)
        Object.defineProperty(el, 'offsetTop', { value: i * 60 })
        Object.defineProperty(el, 'offsetHeight', { value: 60 })
      }
    }
    const side = (foot: boolean): ThemeLayout['side'] =>
      measureLayout(document, { w: 1920, h: 990 }, 1.5, null, foot).side
    // Twelve rows (720) are taller than the list (600): the foot follows them.
    sidebar(12)
    expect(side(true)).toMatchObject({ end: 720, inner: 720 + FOOT, tail: FOOT, foot: FOOT })
    expect(side(false)).toMatchObject({ end: 720, inner: 720, tail: 0, foot: 0 })
    // Nine rows leave 60 px free: the foot needs the rest.
    sidebar(9)
    expect(side(true)).toMatchObject({ end: 540, inner: 600 + FOOT - 60, tail: FOOT, foot: FOOT })
    expect(side(false)).toMatchObject({ inner: 600, tail: 60, foot: 0 })
    // Three rows leave more free than the foot: nothing changes.
    sidebar(3)
    expect(side(true)).toMatchObject({ end: 180, inner: 600, tail: 420, foot: FOOT })
    sidebar(12, true)
    expect(side(true)).toMatchObject({ icons: true, inner: 720 + FOOT_ICONS, tail: FOOT_ICONS, foot: FOOT_ICONS })
  })
})

describe('the active row’s field', () => {
  const at = (active: number, over = layout()): ThemeLayout => ({
    ...over,
    side: { ...over.side!, rows: over.side!.rows.map((r, i) => ({ ...r, active: i === active })) },
  })
  /** The outline in the row's own px: along the top, then back along the bottom. */
  const fieldOf = (art: LayerArt): number[][] =>
    [...(art.field ?? '').matchAll(/(-?[\d.]+)px (-?[\d.]+)px/g)].map((m) => [Number(m[1]), Number(m[2]) - MARKER_RISE])

  const RAISED = ['bloom', 'caustics', 'chladni', 'coast', 'current', 'drift', 'eclipse', 'plasma', 'sheen']
  const OWN = ['contour', 'equalizer', 'fireworks', 'gliders', 'lanterns', 'petals']

  for (const name of [...RAISED, ...OWN]) {
    it(`${name}: runs from the line above to its own`, async () => {
      const scene = await layerScene(name as ThemeMotion)!()
      for (const l of [at(1), at(0, iconRail)]) {
        const { w, rows } = l.side!
        const active = rows.find((r) => r.active)!
        const field = fieldOf(scene.draw(l))
        const back = field.findIndex(([x], i) => i > 0 && x === field[i - 1][0])
        const top = field.slice(0, back)
        const bottom = field.slice(back)
        for (const edge of [top, bottom]) {
          expect(Math.min(...edge.map(([x]) => x))).toBe(0)
          expect(Math.max(...edge.map(([x]) => x))).toBe(w)
        }
        // The first row has no line above it.
        const first = active === rows[0]
        for (const [, y] of top) expect(first ? y === 0 : y >= -MARKER_RISE && y <= 5).toBe(true)
        for (const [, y] of bottom) expect(y > active.h - 13 && y <= active.h + 5).toBe(true)
      }
    })
  }

  it('is straight where the row is offline', async () => {
    for (const name of RAISED) {
      const scene = await layerScene(name as ThemeMotion)!()
      const ys = new Set(fieldOf(scene.draw(at(3))).map(([, y]) => y))
      expect([...ys], name).toEqual([0, 45])
    }
  })

  it('is left to the row without an active channel, and where the lines are its edges', async () => {
    expect((await layerScene('drift')!()).draw(at(-1)).field).toBeUndefined()
    expect((await layerScene('night')!()).draw(at(1)).field).toBeUndefined()
  })

  it('contour: begins at the ridge of the hills above and holds its own', async () => {
    const field = fieldOf((await layerScene('contour')!()).draw(at(1)))
    const { h } = layout().side!.rows[1]
    const ys = field.map(([, y]) => y)
    expect(Math.min(...ys)).toBeLessThan(-4)
    expect(Math.min(...ys.filter((y) => y > h / 2))).toBeGreaterThan(h - 4)
  })

  it('tide: ends on the waves and goes along with them', async () => {
    const l = at(1)
    const { w, rows } = l.side!
    const art = (await layerScene('tide')!()).draw(l)
    const field = fieldOf(art)
    // One wave more than the row is long: that much passes by per round.
    expect(Math.max(...field.map(([x]) => x))).toBe(w + WAVE.w)
    const bottom = field.slice(field.length / 2).map(([, y]) => y)
    expect(Math.min(...bottom)).toBeCloseTo(rows[1].h - 1 - 3.6 + 4 - 2.5, 0)
    expect(Math.max(...bottom)).toBeCloseTo(rows[1].h - 1 - 3.6 + 4 + 2.5, 0)
    // The line itself, and no water left where the field ends on it.
    const d: string[] = []
    walk(art.rows ?? [], (s) => {
      if (s.tag === 'path') d.push(s.attrs!.d)
    })
    const live = rows.filter((r) => r.live).length
    expect(d.filter((p) => p.startsWith('M0 ') && !p.endsWith('z'))).toHaveLength(live)
    expect(d.filter((p) => p.startsWith('M0 ') && p.endsWith('H0z'))).toHaveLength(live - 2)
    for (const rule of [
      `inset: 0 0 0 -${WAVE.w}px;`,
      `inset: 0 0 0 ${WAVE.w}px;`,
      `animation: tl-wave ${WAVE.T}s linear infinite;`,
      `animation: tl-wave-back ${WAVE.T}s linear infinite;`,
      `transform: translateX(${WAVE.w}px);`,
      `transform: translateX(-${WAVE.w}px);`,
    ])
      expect(css).toContain(rule)
  })

  const mean = (edge: number[][]): number => edge.reduce((sum, [, y]) => sum + y, 0) / edge.length

  for (const name of [...RAISED, ...OWN, 'tide']) {
    it(`${name}: has the row in its middle`, async () => {
      const scene = await layerScene(name as ThemeMotion)!()
      const l = at(1)
      const { w, rows } = l.side!
      const field = fieldOf(scene.draw(l))
      // Straight stretches only have their ends, so each edge is read at even steps.
      const back = field.findIndex(([x], i) => i > 0 && x === field[i - 1][0])
      const along = (edge: number[][]): number[][] =>
        Array.from({ length: 40 }, (_, k) => {
          const x = ((k + 0.5) * w) / 40
          const i = Math.max(
            1,
            edge.findIndex(([px]) => px >= x),
          )
          const [a, b] = [edge[i - 1], edge[i]]
          return [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1)]
        })
      const middle = (mean(along(field.slice(0, back))) + mean(along(field.slice(back).reverse()))) / 2
      expect(Math.abs(middle - rows[1].h / 2)).toBeLessThan(2.5)
    })
  }

  it('lets no line down past a list that ends with its row', async () => {
    const scene = await layerScene('current')!()
    const over = layout()
    over.side!.rows = over.side!.rows.slice(0, 2)
    const low = (room: number): number | undefined =>
      scene.draw({ ...over, side: { ...over.side!, end: 122, room } }).low
    expect(low(0)).toBe(0)
    const sunk = (room: number): number => {
      const ys = fieldOf(scene.draw({ ...over, side: { ...over.side!, end: 122, room } })).map(([, y]) => y)
      return Math.max(...ys)
    }
    expect(sunk(300)).toBeGreaterThan(sunk(0) + 2)
  })

  it('reaches as far below the row as its marker does', async () => {
    const art = (await layerScene('gliders')!()).draw(at(1))
    const { h } = layout().side!.rows[1]
    const deepest = Math.max(...fieldOf(art).map(([, y]) => y)) - h
    expect(art.low).toBe(Math.max(0, Math.ceil(deepest)))
    expect(css).toContain('bottom: calc(-1 * var(--fav-low, 0px));')
  })

  it('has the room above the row that the stylesheet gives the marker', () => {
    expect(css).toContain(`top: -${MARKER_RISE}px;`)
    expect(css).toContain(`clip-path: var(--fav-field, inset(${MARKER_RISE}px 0 0));`)
  })
})

describe('Orchid Bloom', () => {
  it('has no blossoms on the corners of the picture', async () => {
    const l = layout({ video: { x: 400, y: 200, w: 320, h: 180 } })
    const stage = l.stage!
    const art = (await layerScene('bloom')!()).draw(l)
    const at: number[] = []
    walk(art.stage!({ x: 0, y: 0, w: stage.w, h: stage.h }), (s) => {
      if (/(?:^|;)width:0(?:px)?;/.test(s.style ?? '')) at.push(Number(/left:(-?[\d.]+)px/.exec(s.style!)![1]))
    })
    expect(at.length).toBeGreaterThan(0)
    for (const x of at) expect(x < 0 || x > stage.w).toBe(true)
  })
})

describe('Abyss Current', () => {
  const framesOf = (sheet: string | undefined): Map<string, number[][]> =>
    new Map(
      [...(sheet ?? '').matchAll(/@keyframes ([\w-]+)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].map((m) => [
        m[1],
        [
          ...m[2].matchAll(
            /([\d.]+)%\{transform:translate\((-?[\d.]+)px,(-?[\d.]+)px\) rotate\((-?[\d.]+)deg\)(?: scaleX\(([\d.]+)\))?\}/g,
          ),
        ].map((k) => k.slice(1).map((n) => (n === undefined ? 1 : Number(n)))),
      ]),
    )

  const small = layout({ video: { x: 400, y: 200, w: 320, h: 180 } })

  /** Every piece of a streak: its name, its length and its keyframes. */
  const piecesOf = (art: LayerArt): { name: string; long: number; kf: number[][] }[] => {
    const frames = framesOf(art.css)
    const list: { name: string; long: number; kf: number[][] }[] = []
    walk(art.free ?? [], (s) => {
      const name = /animation:([\w-]+)/.exec(s.style ?? '')?.[1] ?? ''
      const kf = frames.get(name)
      if (kf?.length) list.push({ name, kf, long: Number(/width:([\d.]+)px/.exec(s.kids?.[0]?.style ?? '')?.[1]) })
    })
    return list
  }
  /** Points along a piece at moments of its round, between keyframes too. */
  function* along({ long, kf }: { long: number; kf: number[][] }): Generator<[number, number]> {
    for (let i = 0; i + 1 < kf.length; i++) {
      const [, x0, y0, a0, k0] = kf[i]
      const [, x1, y1, a1, k1] = kf[i + 1]
      for (let t = 0; t <= 1; t += 0.25) {
        const x = x0 + (x1 - x0) * t
        const y = y0 + (y1 - y0) * t
        const r = ((a0 + (a1 - a0) * t) * Math.PI) / 180
        const len = long * (k0 + (k1 - k0) * t)
        if (len < 1) continue
        for (const d of [0, 0.5, 1]) yield [x + Math.cos(r) * len * d, y + Math.sin(r) * len * d]
      }
    }
  }

  it('keeps its streaks on the lines, tails and bends included', async () => {
    const scene = await layerScene('current')!()
    for (const l of [layout(), iconRail, idle, small]) {
      const art = scene.draw(l, true)
      const lines: number[][][] = []
      walk(art.back!({ x: 0, y: 0, w: l.w, h: l.h }), (s) => {
        for (const d of (s.attrs?.d ?? '').split('M').filter(Boolean))
          lines.push(d.split('L').map((q) => q.trim().split(/[ ,]/).map(Number)))
      })
      expect(lines.length).toBe(16)
      // The lines' steps by where they are, for they are many.
      const near = new Map<number, number[][]>()
      for (const line of lines)
        for (let i = 1; i < line.length; i++) {
          const step = [...line[i - 1], ...line[i]]
          const cells = [step[0], step[2]].map((x) => Math.floor(x / 10))
          for (let c = Math.min(...cells) - 1; c <= Math.max(...cells) + 1; c++)
            near.set(c, [...(near.get(c) ?? []), step])
        }
      const away = (x: number, y: number): number => {
        let best = Infinity
        for (const [ax, ay, bx, by] of near.get(Math.floor(x / 10)) ?? []) {
          const q = (bx - ax) ** 2 + (by - ay) ** 2 || 1
          const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / q))
          best = Math.min(best, Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y))
        }
        return best
      }
      const pieces = piecesOf(art)
      expect(pieces.length).toBeGreaterThan(8)
      expect(pieces.length).toBeLessThan(50)
      for (const name of new Set(pieces.map((q) => q.name))) {
        let worst = 0
        for (const [x, y] of along(pieces.find((q) => q.name === name)!)) worst = Math.max(worst, away(x, y))
        expect(worst, name).toBeLessThan(1.5)
      }
    }
  })

  it('keeps its streaks off the picture', async () => {
    const scene = await layerScene('current')!()
    for (const l of [layout(), iconRail, small]) {
      for (const native of [false, true]) {
        const v = l.video
        for (const piece of piecesOf(scene.draw(l, native))) {
          let deepest = -Infinity
          for (const [x, y] of along(piece))
            deepest = Math.max(deepest, Math.min(x - v.x, v.x + v.w - x, y - v.y, v.y + v.h - y))
          expect(deepest, `${piece.name} ${native ? 'native' : 'page'}`).toBeLessThanOrEqual(0)
        }
      }
    }
  })

  it('cuts a way where it goes behind the picture', () => {
    const v = { x: 100, y: 100, w: 200, h: 100 }
    const runs = outside(
      [
        [40, 150],
        [90, 150],
        [110, 150],
        [290, 150],
        [310, 150],
        [350, 150],
      ],
      v,
    )
    expect(runs).toEqual([
      [
        [40, 150],
        [90, 150],
        [98, 150],
      ],
      [
        [302, 150],
        [310, 150],
        [350, 150],
      ],
    ])
  })
})

describe('the foot of the sidebar', () => {
  const names = readdirSync('src/lib/theme-layers/art')
    .map((f) => f.replace('.ts', ''))
    .filter((f) => f !== 'kit' && f !== 'types')
  // The scenes whose picture under the favorites needs free room there.
  const PICTURES = [
    'cascade',
    'curtains',
    'fireflies',
    'fireworks',
    'gliders',
    'jellies',
    'koi',
    'lava',
    'petals',
    'radar',
    'rise',
    'sand',
    'snow',
  ]
  // Fourteen favorites: taller than the list, which scrolls.
  const long = (foot: number): ThemeLayout => {
    const rows = Array.from({ length: 14 }, (_, i) => row(i * 45, 45, i % 3 === 0, i === 1))
    return layout({
      side: { ...layout().side!, h: 616, rows, end: 630, inner: 630 + foot, scrolls: true, tail: foot, foot },
    })
  }

  it('is kept by the scenes that draw a picture there', async () => {
    const keep: string[] = []
    for (const name of [...names, 'rain', 'contour']) {
      if ((await layerScene(name as ThemeMotion)!()).foot) keep.push(name)
    }
    expect(keep.sort()).toEqual(PICTURES)
  })

  for (const name of PICTURES) {
    it(`${name} draws its picture in the foot however long the list is`, async () => {
      const s = await layerScene(name as ThemeMotion)!()
      const art = s.draw(long(112))
      expect(art.foot?.length).toBeGreaterThan(0)
      // What lies wholly in the foot and stands still is not drawn in the list too.
      for (const r of art.rows ?? []) {
        const b = boxIn(r, 220, 742)
        if (b && !/animation:(?!none)/.test(JSON.stringify(r)))
          expect(b.y, JSON.stringify(r).slice(0, 120)).toBeLessThan(630)
      }
      // Without a foot there is no room under a long list, as before.
      expect(s.draw(long(0)).foot ?? []).toEqual([])
    })
  }
})
