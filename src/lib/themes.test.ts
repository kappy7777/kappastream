/// <reference types="node" />
import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { THEMES } from './settings.svelte'
import { glassOpacityOf } from './theme-fx'
import { CUSTOM_THEME_PROPS, DERIVED_THEME_PROPS } from './custom-themes.svelte'

/*
 * Built-in theme contract, cross-checked against the compile-time source of
 * truth (src/app.css): every solid theme block defines EXACTLY the 20 stored
 * properties plus the two derived ink tokens (a missing one would inherit
 * from whatever was set last — a broken theme), every gradient palette those
 * plus its four recipe colours, the CSS blocks and the THEMES array list the
 * same ids, and the five saturated themes (v1.1:
 * Riptide/Toxin/Redline/Hazard/Blacklight) keep genuinely coloured
 * backgrounds (real chroma, not near-neutral tints).
 */

const css = readFileSync('src/app.css', 'utf8')
const fxCss = readFileSync('src/theme-fx.css', 'utf8')

/** The recipe colours every gradient palette adds (theme-fx.css reads them). */
const GRADIENT_PROPS = ['--accent-2', '--glow-1', '--glow-2', '--glow-deep']

/** Theme id -> the properties its block declares. A block's selector may
 *  list several ids (an animated theme shares its gradient twin's palette),
 *  and each listed id maps to that one body. */
function parseThemeBlocks(): Map<string, string[]> {
  const blocks = new Map<string, string[]>()
  const re = /((?::root\[data-theme='[\w-]+'\]\s*,\s*)*:root\[data-theme='[\w-]+'\])\s*\{([^}]*)\}/g
  for (const m of css.matchAll(re)) {
    const props = [...m[2]!.matchAll(/(--[\w-]+)\s*:/g)].map((p) => p[1]!)
    for (const id of m[1]!.matchAll(/data-theme='([\w-]+)'/g)) blocks.set(id[1]!, props)
  }
  return blocks
}

/** Channel spread (max-min of R/G/B, 0–255) — a rough chroma measure. */
function channelSpread(hex: string): number {
  const h = hex.replace('#', '')
  const channels = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  return Math.max(...channels) - Math.min(...channels)
}

describe('built-in themes (app.css ↔ THEMES parity)', () => {
  const blocks = parseThemeBlocks()

  it('every theme block defines EXACTLY the 20 stored + 2 derived properties (+4 recipe colours if gradient)', () => {
    expect(blocks.size).toBeGreaterThanOrEqual(34)
    for (const [id, props] of blocks) {
      const group = THEMES.find((t) => t.id === id)?.group
      const extra = group === 'solid' ? [] : GRADIENT_PROPS
      expect([...props].sort(), `theme ${id}`).toEqual([...CUSTOM_THEME_PROPS, ...DERIVED_THEME_PROPS, ...extra].sort())
    }
  })

  it('the CSS blocks and the THEMES array list exactly the same ids', () => {
    const cssIds = [...blocks.keys()].sort()
    const arrayIds = THEMES.map((t) => t.id as string).sort()
    expect(cssIds).toEqual(arrayIds)
  })

  it('every THEMES entry has a label and a hex swatch', () => {
    for (const t of THEMES) {
      expect(t.label.length).toBeGreaterThan(0)
      expect(t.swatch).toMatch(/^#[0-9a-fA-F]{6}$/)
    }
  })
})

describe('gradient and animated themes', () => {
  const blocks = parseThemeBlocks()
  const byGroup = (g: string) => THEMES.filter((t) => t.group === g)

  it('keeps the 34 solid themes and adds 29 gradient + 36 animated ones', () => {
    expect(byGroup('solid')).toHaveLength(34)
    expect(byGroup('gradient')).toHaveLength(29)
    expect(byGroup('animated')).toHaveLength(36)
  })

  it('solid themes carry no preview or motion; the others a gradient preview', () => {
    for (const t of byGroup('solid')) {
      expect(t.preview, t.id).toBeUndefined()
      expect(t.motion, t.id).toBeUndefined()
    }
    for (const t of [...byGroup('gradient'), ...byGroup('animated')]) {
      expect(t.preview, t.id).toMatch(/^linear-gradient\(/)
    }
    for (const t of byGroup('gradient')) expect(t.motion, t.id).toBeUndefined()
    for (const t of byGroup('animated')) expect(t.motion, t.id).toBeDefined()
  })

  it('each animated theme shares its palette block with a gradient twin or has one of its own', () => {
    const OWN = new Set<string>([
      ...['christmas', 'new-year', 'sakura', 'neon-coast'],
      ...['chladni', 'kintsugi', 'silver-snowfall'],
    ])
    const gradientBodies = byGroup('gradient').map((g) => blocks.get(g.id))
    for (const t of byGroup('animated')) {
      const own = blocks.get(t.id)
      expect(own, t.id).toBeDefined()
      if (OWN.has(t.id)) expect(gradientBodies, t.id).not.toContain(own)
      else expect(gradientBodies, t.id).toContain(own)
    }
  })

  it('every animated swatch shows the colours of its palette block', () => {
    for (const t of byGroup('animated')) {
      const at = css.indexOf(`[data-theme='${t.id}']`)
      const body = css.slice(at, css.indexOf('}', at)).toLowerCase()
      expect(body, t.id).toContain(`--accent: ${t.swatch.toLowerCase()};`)
      const [, accent2, deep] = /\(135deg, (#\w+) 0%, #\w+ 45%, (#\w+) 100%\)/.exec(t.preview!.toLowerCase())!
      expect(body, t.id).toContain(`--accent-2: ${accent2};`)
      expect(body, t.id).toContain(`--glow-deep: ${deep};`)
    }
  })

  // What makes the compositor draw a moving layer into a surface of its own,
  // every frame: a mask, a clip-path, a filter, a blend mode, or an opacity on
  // a parent of moving layers. And a bitmap alone in its layer is drawn from
  // the source every frame.
  it('the newer scenes cost the compositor only finished plates', () => {
    const at = fxCss.indexOf('/* Chladni, Kintsugi and Neon Coast ----')
    expect(at).toBeGreaterThan(0)
    const scenes = fxCss.slice(at).replace(/\/\*[\s\S]*?\*\//g, '')
    expect(scenes).toContain('.theme-backdrop')
    expect(scenes).not.toMatch(/mask|clip-path|filter|mix-blend/)
    for (const m of scenes.matchAll(/([^;{]*)url\('\/scenes\/[\w-]+\.webp'\)/g))
      expect(m[1], m[0]).toMatch(/var\(--plate\),\s*$/)
    const fades = new Set<string>()
    for (const m of scenes.matchAll(/@keyframes (amb-[\w-]+) \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g))
      for (const [, prop] of m[2]!.matchAll(/([\w-]+):/g)) {
        expect(['transform', 'opacity'], m[1]).toContain(prop)
        if (prop === 'opacity') fades.add(m[1]!)
      }
    for (const m of scenes.matchAll(/> i(?::nth-child\([^)]*\))*(?:,[^{]*)?\s*\{([^}]*)\}/g)) {
      expect(m[1], m[0]).not.toMatch(/(?:^|\s)opacity:/)
      for (const [, name] of m[1]!.matchAll(/(amb-[\w-]+)/g)) expect([...fades], m[0]).not.toContain(name)
    }
  })

  it('only the older scenes mask their art', () => {
    const rules = fxCss
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@keyframes [\w-]+ \{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
    const masked = new Set<string>()
    for (const m of rules.matchAll(/([^{}]*\.theme-backdrop[^{}]*)\{([^{}]*)\}/g))
      if (/mask:/.test(m[2]!)) for (const x of m[1]!.matchAll(/data-motion='(\w+)'/g)) masked.add(x[1]!)
    const OLDER =
      'bloom cascade caustics contour eclipse equalizer fireworks gliders grid hive jellies koi lanterns petals prism radar rain rise sand skyline tide'
    for (const motion of masked) expect(OLDER.split(' ')).toContain(motion)
  })

  it('a scene’s art stays small, and none is left over', () => {
    const sizes = new Map<string, number>()
    for (const file of readdirSync('public/scenes')) {
      expect(fxCss, file).toContain(`/scenes/${file}`)
      const bytes = statSync(`public/scenes/${file}`).size
      expect(bytes, file).toBeLessThan(160_000)
      const scene = file.split(/[-.]/)[0]!
      sizes.set(scene, (sizes.get(scene) ?? 0) + bytes)
    }
    for (const [scene, bytes] of sizes) expect(bytes, scene).toBeLessThan(600_000)
  })

  it('a gradient theme wears the frame of the animated theme that shares its palette block', () => {
    for (const t of byGroup('animated')) expect(t.frameArt, t.id).toBe(t.motion)
    for (const t of byGroup('solid')) expect(t.frameArt, t.id).toBeUndefined()
    for (const g of byGroup('gradient')) {
      const twin = byGroup('animated').find((a) => blocks.get(a.id) === blocks.get(g.id))
      expect(twin, g.id).toBeDefined()
      expect(g.frameArt, g.id).toBe(twin!.motion)
    }
  })

  it('Christmas is animated only, falling snow', () => {
    const christmas = THEMES.filter((t) => /christmas/i.test(t.id + t.label))
    expect(christmas).toHaveLength(1)
    expect(christmas[0]!.group).toBe('animated')
    expect(christmas[0]!.motion).toBe('snow')
  })

  it('every motion has a backdrop block in theme-fx.css, and every block a theme', () => {
    const cssMotions = new Set([...fxCss.matchAll(/\[data-motion='([\w-]+)'\]/g)].map((m) => m[1]!))
    const themeMotions = new Set(byGroup('animated').map((t) => t.motion!))
    expect([...cssMotions].sort()).toEqual([...themeMotions].sort())
  })

  it('every motion flavours the button sweep, the seek bar and the LIVE glow', () => {
    for (const t of byGroup('animated')) {
      const start = fxCss.indexOf(`:root[data-motion='${t.motion!}'] {`)
      expect(start, t.motion).toBeGreaterThanOrEqual(0)
      const body = fxCss.slice(start, fxCss.indexOf('}', start))
      for (const prop of [
        '--fx-button:',
        '--fx-button-motion:',
        '--fx-progress:',
        '--fx-progress-motion:',
        '--fx-live-pulse:',
      ])
        expect(body, `${t.motion} ${prop}`).toContain(prop)
    }
  })

  it('every art tile theme-fx.css references exists in public/', () => {
    const urls = [...fxCss.matchAll(/url\('\/([\w./-]+)'\)/g)].map((m) => m[1]!)
    expect(urls.length).toBeGreaterThan(0)
    for (const file of new Set(urls)) expect(existsSync(`public/${file}`), file).toBe(true)
  })

  it('animated themes tint the content areas with the chrome glass', () => {
    expect(fxCss).toMatch(/:root\[data-motion\] \{\s*--stage-fill:[^;]*var\(--glass-panel\);\s*\}/)
    for (const [file, sel, fill] of [
      ['src/App.svelte', '.player-fold::before', 'var(--stage-fill)'],
      ['src/App.svelte', '.main--stacked:not(:has(> .chat))::after', 'var(--glass-panel)'],
      ['src/lib/ChannelContent.svelte', '.channel-content', 'var(--glass-panel)'],
      ['src/lib/MultiView.svelte', '.mv-empty', 'var(--stage-fill)'],
    ] as const) {
      const source = readFileSync(file, 'utf8')
      const at = source.indexOf(`:global(:root[data-motion]) ${sel} {`)
      expect(at, `${file} ${sel}`).toBeGreaterThanOrEqual(0)
      expect(source.slice(at, source.indexOf('}', at)), `${file} ${sel}`).toContain(`background: ${fill};`)
    }
    // The fold is the fill's containing block; without it the pseudo-element
    // would resolve against the stage and tint the status bar as well.
    expect(readFileSync('src/App.svelte', 'utf8')).toMatch(
      /:global\(:root\[data-motion\]\) \.player-fold \{\s*position: relative;\s*\}/,
    )
  })

  it('the chrome keeps one glass under gradient and animated themes', () => {
    const base = fxCss.slice(fxCss.indexOf(':root[data-gradient] {'), fxCss.indexOf(":root[data-theme='opal']"))
    expect(base).toContain('--glass-panel: color-mix(in srgb, var(--bg-panel) var(--glass-opacity, 70%), transparent);')
    expect(base).toContain('--glass-app: color-mix(in srgb, var(--bg-app) var(--glass-opacity, 70%), transparent);')
    for (const [file, sel, fill] of [
      ['src/App.svelte', '.bar', 'var(--bar-image), var(--glass-panel)'],
      ['src/App.svelte', '.stream-info', 'var(--glass-app)'],
      ['src/App.svelte', '.chat', 'var(--panel-image), var(--glass-panel)'],
      ['src/lib/Sidebar.svelte', '.sidebar', 'var(--rail-image), var(--glass-panel)'],
      ['src/lib/MultiView.svelte', '.mv-statusbar-hoverzone', 'var(--glass-app)'],
      ['src/lib/MultiView.svelte', '.mv-chat', 'var(--panel-image), var(--glass-panel)'],
    ] as const) {
      const source = readFileSync(file, 'utf8')
      const at = source.indexOf(`:global(:root[data-gradient]) ${sel} {`)
      expect(at, `${file} ${sel}`).toBeGreaterThanOrEqual(0)
      expect(source.slice(at, source.indexOf('}', at)), `${file} ${sel}`).toContain(`background: ${fill};`)
      expect(source, `${file} ${sel}`).not.toMatch(
        new RegExp(String.raw`\[data-motion\]\) ${sel.replace('.', String.raw`\.`)}(?=\s*[,{])`),
      )
    }
  })

  it('every glass fill takes the opacity setting, and the script knows each theme’s own', () => {
    const fills = [...fxCss.matchAll(/--glass-(panel|app|strip): ([^;]+);/g)]
    expect(fills).toHaveLength(9)
    for (const [, name, value] of fills) {
      expect(value).toContain(name === 'strip' ? 'var(--glass-strip-opacity, ' : 'var(--glass-opacity, ')
    }
    const own = (selector: string): number | undefined => {
      const at = fxCss.search(new RegExp(String.raw`${selector}(?:,\s*:root\[[^\]]+\])* \{[^}]*--glass-panel`))
      return at < 0 ? undefined : Number(fxCss.slice(at).match(/--glass-panel:[^;]*, (\d+)%\)/)?.[1])
    }
    const base = own(String.raw`:root\[data-gradient\]`)
    expect(base).toBe(70)
    for (const t of [...byGroup('gradient'), ...byGroup('animated')]) {
      const styled =
        own(String.raw`:root\[data-theme='${t.id}'\]`) ??
        (t.motion && own(String.raw`:root\[data-motion='${t.motion}'\]`)) ??
        base
      expect(glassOpacityOf(t), t.id).toBe(styled)
    }
  })

  it('theme-fx.css sizes the backdrop in container units, never viewport units', () => {
    // WKWebView scales the UI-zoomed tree's paint without rescaling viewport
    // units (lib/ui-zoom.ts), so a vw/vh term would misplace the motion on
    // macOS; container units resolve against the layer's own box.
    const code = fxCss.replace(/\/\*[\s\S]*?\*\//g, ' ')
    expect(code).not.toMatch(/\d(?:dvh|dvw|lvh|lvw|svh|svw|vh|vw|vmin|vmax)\b/)
    expect(code).toMatch(/container-type:\s*size/)
  })

  it('the chat-side strip is measured by App, never derived from container units minus px', () => {
    // Under the UI-scale zoom, container units and the px focus rect need
    // not share a space, so 100cqw minus the rect put the chat-side art
    // off-screen. App publishes the gap as --focus-r and that art anchors
    // with `right:` on it.
    const code = fxCss.replace(/\/\*[\s\S]*?\*\//g, ' ')
    expect(code).not.toMatch(/\d+cqw\s*-\s*var\(--(?:focus|side|col)-/)
    expect(code).toMatch(/--side-r:\s*max\(0px,\s*var\(--focus-r\)\)/)
    expect(readFileSync('src/App.svelte', 'utf8')).toMatch(/--focus-r: \$\{/)
  })
})

describe('derived ink tokens (--on-accent / --on-live)', () => {
  /** WCAG relative luminance of a #rrggbb token. */
  function luminance(hex: string): number {
    const h = hex.replace('#', '')
    const ch = [0, 2, 4].map((i) => {
      const s = parseInt(h.slice(i, i + 2), 16) / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!
  }

  function contrast(a: string, b: string): number {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }

  function blockBody(id: string): string {
    const start = css.indexOf(`[data-theme='${id}']`)
    const block = css.slice(start)
    return block.slice(0, block.indexOf('}'))
  }

  it('every theme ink pair meets at least 4.3:1 on its fill', () => {
    for (const t of THEMES) {
      const body = blockBody(t.id)
      for (const [bgProp, inkProp] of [
        ['--accent', '--on-accent'],
        ['--live', '--on-live'],
      ] as const) {
        const bg = new RegExp(bgProp + String.raw`:\s*(#[0-9a-fA-F]{6})`).exec(body)?.[1]
        const ink = new RegExp(inkProp + String.raw`:\s*(#[0-9a-fA-F]{6})`).exec(body)?.[1]
        expect(bg, `${t.id} ${bgProp}`).toBeDefined()
        expect(ink, `${t.id} ${inkProp}`).toBeDefined()
        const ratio = contrast(ink!, bg!)
        expect(ratio, `${t.id} ${inkProp} (${ink!}) on ${bgProp} (${bg!})`).toBeGreaterThanOrEqual(4.3)
      }
    }
  })

  it('redline keeps a saturated --live usable as text on its own background', () => {
    // Redline's LIVE colour doubles as badge background AND as text/dot
    // colour on the deep-red surfaces, so it must carry real chroma and
    // still read on --bg-app (the old pale pink managed one but not the
    // other, leaving a 1.3:1 badge).
    const body = blockBody('redline')
    const live = /--live:\s*(#[0-9a-fA-F]{6})/.exec(body)![1]!
    const bgApp = /--bg-app:\s*(#[0-9a-fA-F]{6})/.exec(body)![1]!
    expect(channelSpread(live)).toBeGreaterThanOrEqual(60)
    expect(contrast(live, bgApp)).toBeGreaterThanOrEqual(4)
  })
})

describe('the five saturated themes (v1.1)', () => {
  const SATURATED = ['riptide', 'toxin', 'redline', 'hazard', 'blacklight'] as const

  it('all five are registered with distinct, non-colliding labels', () => {
    const labels = THEMES.map((t) => t.label)
    expect(new Set(labels).size).toBe(labels.length)
    for (const id of SATURATED) {
      expect(THEMES.some((t) => t.id === id)).toBe(true)
    }
  })

  it('backgrounds carry real chroma (not near-neutral tints)', () => {
    const blocks = parseThemeBlocks()
    for (const id of SATURATED) {
      const block = css.slice(css.indexOf(`[data-theme='${id}']`))
      const body = block.slice(0, block.indexOf('}'))
      for (const prop of ['--bg-app', '--bg-panel', '--bg-chat', '--bg-input', '--bg-hover', '--bg-deep'] as const) {
        const m = new RegExp(prop + String.raw`:\s*(#[0-9a-fA-F]{6})`).exec(body)
        expect(m, `${id} ${prop}`).not.toBeNull()
        // A channel spread >= 24/255 reads as clearly coloured at these depths;
        // the pre-existing dark themes sit far below this (near-neutral).
        expect(channelSpread(m![1]), `${id} ${prop} ${m![1]}`).toBeGreaterThanOrEqual(24)
      }
      expect(blocks.get(id)).toBeDefined()
    }
  })

  it('overlay colours are derived from the app background, not copied from another theme', () => {
    for (const id of SATURATED) {
      const block = css.slice(css.indexOf(`[data-theme='${id}']`))
      const body = block.slice(0, block.indexOf('}'))
      const app = /--bg-app:\s*(#[0-9a-fA-F]{6})/.exec(body)![1]!
      const overlay = /--bg-overlay:\s*rgba\((\d+),\s*(\d+),\s*(\d+),/.exec(body)!
      const overlayStrong = /--bg-overlay-strong:\s*rgba\((\d+),\s*(\d+),\s*(\d+),/.exec(body)!
      const a = app.replace('#', '')
      const rgb = [0, 2, 4].map((i) => parseInt(a.slice(i, i + 2), 16))
      for (const m of [overlay, overlayStrong]) {
        for (let i = 0; i < 3; i++) {
          expect(Math.abs(parseInt(m[i + 1]!, 10) - rgb[i]!), `${id} overlay channel ${i}`).toBeLessThanOrEqual(2)
        }
      }
    }
  })
})
