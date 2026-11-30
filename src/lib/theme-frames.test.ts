// The animated themes' extras (theme-frames.css): every motion has its frame
// and its trim, everything stays behind the opt-ins, and the sizes the script
// side reserves match the stylesheet's.

import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { THEMES } from './settings.svelte'
import { applyThemeExtras, THEME_FRAME_INSET } from './theme-fx'
import { frameRectIn, frameStateFor, tileGutter } from './theme-frame'
import { frameRateFor } from './chat-pulse.svelte'
import { previewImage } from './preview-image'

const css = readFileSync('src/theme-frames.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const motions = THEMES.flatMap((t) => (t.motion ? [t.motion] : []))
const read = (file: string): string => readFileSync(file, 'utf8')

/** Every selector of the stylesheet that is not a keyframe step. */
function selectors(source: string): string[] {
  const flat = source.replace(/@keyframes [\w-]+ \{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
  return [...flat.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => !s.startsWith('@'))
}

describe('theme frames', () => {
  it('every motion draws a frame, and no block names an unknown motion', () => {
    const framed = new Set(
      [...css.matchAll(/:root\[data-motion='([a-z]+)'\](?:\[[^\]]+\])? (?:\.tf|:is\(\.tf)/g)].map((m) => m[1]),
    )
    expect([...framed].sort()).toEqual([...new Set(motions)].sort())
  })

  it('every motion has a trim of its own', () => {
    const trims = [...css.matchAll(/:root\[data-motion='([a-z]+)'\]\[data-bar-lines='trim'\]/g)].map((m) => m[1])
    expect([...new Set(trims)].sort()).toEqual([...new Set(motions)].sort())
  })

  it('every art tile it references exists in public/', () => {
    for (const [, file] of css.matchAll(/url\('\/([^']+)'\)/g)) expect(existsSync(`public/${file}`), file).toBe(true)
  })

  it('nothing shows without an animated theme', () => {
    // The shells start hidden; only [data-motion] selectors turn them on.
    for (const shell of ['.tf', '.bar-edge', '.fav-marker']) {
      const rule = css.match(new RegExp(`(?:^|\\n)\\${shell} \\{([^}]*)\\}`))
      expect(rule?.[1], shell).toMatch(/display: none/)
    }
    for (const sel of selectors(css)) {
      for (const part of sel.split(/,(?![^(]*\))/)) {
        if (/\[data-(frame|bar-lines|theme)/.test(part)) expect(part).toMatch(/\[data-motion/)
      }
    }
  })

  it('the bar lines leave the bars’ own fills alone', () => {
    for (const m of css.matchAll(/([^{}]*\.edge-host[^{}]*)\{([^{}]*)\}/g)) {
      expect(m[2], m[1].trim()).not.toMatch(/background|opacity|filter/)
    }
  })

  it('a name-less animation shorthand is minified away, so none is used', () => {
    for (const [, value] of css.matchAll(/\banimation: ([^;]+);/g)) {
      for (const part of value.split(/,(?![^(]*\))/)) expect(part.trim()).toMatch(/^(tf|bl|fm)-[a-z]|^none/)
    }
  })

  it('what moves animates transform and opacity only', () => {
    for (const m of css.matchAll(/@keyframes ([\w-]+) \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)) {
      const props = [...m[2].matchAll(/([\w-]+):/g)].map((p) => p[1])
      for (const p of props) expect(['transform', 'opacity'], `${m[1]}: ${p}`).toContain(p)
    }
  })

  it('the script reserves the room the stylesheet gives the frame', () => {
    const px = (block: string, name: string): number =>
      Number(css.match(new RegExp(`${block} \\{[^}]*--${name}: (\\d+)px`))?.[1])
    expect(px(':root\\[data-motion\\]', 'tf-f') + px(':root\\[data-motion\\]', 'tf-g')).toBe(THEME_FRAME_INSET.full)
    const slim = ":root\\[data-motion\\]\\[data-frame='slim'\\]"
    expect(px(slim, 'tf-f') + px(slim, 'tf-g')).toBe(THEME_FRAME_INSET.slim)
  })

  it('the player frame lives in a layer that carries the native hole', () => {
    expect(css).toMatch(/\.tf-layer \{[^}]*clip-path: var\(--stage-fill-clip, none\)/)
    const app = read('src/App.svelte')
    // Before .player in the DOM: the picture paints over the frame's glow.
    expect(app.indexOf('class="tf-layer"')).toBeGreaterThan(0)
    expect(app.indexOf('class="tf-layer"')).toBeLessThan(app.indexOf('class="player"\n'))
    expect(read('src/lib/MultiView.svelte')).toMatch(/class="mv-gutter" style:clip-path=\{gutterClip\}/)
  })

  it('the start screen and fullscreen carry no frame; theater mode does', () => {
    const gate = read('src/App.svelte').match(/const playerFramed = \$derived\(([\s\S]*?)\n {2}\)/)?.[1] ?? ''
    expect(gate).toContain("channelJoined !== null || playback.kind !== 'live'")
    expect(gate).toContain('!isFullscreen')
    expect(gate).not.toContain('theaterMode')
  })

  it('the player makes room with margins, never with padding on the fold', () => {
    const app = read('src/App.svelte')
    expect(app).toMatch(/\.player-fold--framed \.player \{[^}]*margin: auto/)
    expect(app).not.toMatch(/\.player-fold--framed \{[^}]*padding/)
  })
})

describe('theme extras attributes', () => {
  it('are written only for what is on', () => {
    const d = document.documentElement.dataset
    applyThemeExtras('full', 'trim', true)
    expect([d.frame, d.barLines, d.barMotion]).toEqual(['full', 'trim', ''])
    applyThemeExtras('slim', 'line', false)
    expect([d.frame, d.barLines, d.barMotion]).toEqual(['slim', 'line', undefined])
    applyThemeExtras('off', 'off', true)
    expect([d.frame, d.barLines, d.barMotion]).toEqual([undefined, undefined, undefined])
  })
})

describe('theme frame geometry and state', () => {
  it('places a visual-px rect in a layer’s css px', () => {
    expect(frameRectIn({ x: 300, y: 127, w: 1024, h: 576 }, { x: 275, y: 54 }, 1.25)).toEqual({
      x: 20,
      y: 58.4,
      w: 819.2,
      h: 460.8,
    })
    expect(frameRectIn({ x: 10.6, y: 0.4, w: 99.5, h: 50 }, { x: 0, y: 0 }, 0)).toEqual({ x: 11, y: 0, w: 100, h: 50 })
  })

  it('maps the playback status', () => {
    expect(['resolving', 'loading', 'playing', 'paused', 'offline', 'error', 'idle'].map(frameStateFor)).toEqual([
      'loading',
      'loading',
      'live',
      'paused',
      'down',
      'down',
      'idle',
    ])
  })

  it('gives a tile the full room on the grid’s edges and half on a seam', () => {
    expect(tileGutter({ top: 0, right: 1, bottom: 1, left: 0 })).toBe(
      'var(--tf-room) var(--tf-seam) var(--tf-seam) var(--tf-room)',
    )
  })

  it('paces with the chat within bounds', () => {
    expect(frameRateFor(0)).toBe(0.85)
    expect(frameRateFor(Number.NaN)).toBe(0.85)
    expect(frameRateFor(2)).toBeGreaterThan(frameRateFor(0.5))
    expect(frameRateFor(500)).toBe(2.2)
  })
})

describe('preview images', () => {
  it('fills the size template and adds the tick', () => {
    const tpl = 'https://example.test/live_user_somechannel-{width}x{height}.jpg'
    expect(previewImage(tpl, 640, 360)).toBe('https://example.test/live_user_somechannel-640x360.jpg')
    expect(previewImage(tpl, 640, 360, 7)).toBe('https://example.test/live_user_somechannel-640x360.jpg?t=7')
    expect(previewImage(undefined, 1, 1)).toBe('')
  })
})
