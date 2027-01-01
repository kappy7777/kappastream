// The theme extras (theme-frames.css): every motion has its frame and its
// trim, everything stays behind the opt-ins, and the sizes the script side
// reserves match the stylesheet's.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { THEMES } from './settings.svelte'
import { applyThemeExtras, BAR_LINES, FRAME_SPEED_MAX, FRAME_SPEED_MIN, THEME_FRAME_INSET } from './theme-fx'
import {
  easePace,
  frameAnimationRate,
  FRAME_LOADING_PACE,
  frameRectIn,
  frameStateFor,
  setAnimationSpeed,
  tileGutter,
  unionRect,
} from './theme-frame'
import { chatSpeedMeter, frameRateFor, noteChatMessage } from './chat-pulse.svelte'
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
      [...css.matchAll(/:root\[data-frame-art='([a-z]+)'\](?:\[[^\]]+\])? (?:\.tf|:is\(\.tf)/g)].map((m) => m[1]),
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

  it('nothing shows without a theme that has it', () => {
    // The shells start hidden; only the frame-art and motion attributes turn
    // them on: the frame by the first, the rest by the second.
    for (const shell of ['.tf', '.bar-edge', '.fav-marker']) {
      const rule = css.match(new RegExp(`(?:^|\\n)\\${shell} \\{([^}]*)\\}`))
      expect(rule?.[1], shell).toMatch(/display: none/)
    }
    for (const sel of selectors(css)) {
      for (const part of sel.split(/,(?![^(]*\))/)) {
        if (/\[data-(bar-lines|theme)/.test(part)) expect(part).toMatch(/\[data-motion/)
        if (/\[data-frame=/.test(part)) expect(part).toMatch(/\[data-frame-art/)
        if (/\.tf\b/.test(part)) expect(part).not.toMatch(/\[data-motion/)
      }
    }
  })

  it('the bar lines leave the bars’ own fills alone', () => {
    for (const m of css.matchAll(/([^{}]*\.edge-host[^{}]*)\{([^{}]*)\}/g)) {
      expect(m[2], m[1].trim()).not.toMatch(/background|opacity|filter/)
    }
  })

  it('the bar lines all change together and none runs past the video', () => {
    const lines = css.slice(css.indexOf('.bar-edge {'), css.indexOf('.fav-marker {'))
    for (const bar of ['title', 'side', 'chat', 'status'])
      for (const m of lines.matchAll(new RegExp(`[^{}]*bar-edge--${bar}[^{}]*\\{([^{}]*)\\}`, 'g')))
        expect(m[1], m[0].trim()).not.toMatch(/animation-(name|delay|duration)/)
    const used = [...lines.matchAll(/animation: (bl-[\w-]+) (\S+)/g)].map((m) => [m[1], m[2]])
    expect(new Set(used.map(([name]) => name))).toEqual(new Set(['bl-breathe', 'bl-hue-x', 'bl-hue-y']))
    for (const [name, duration] of used)
      if (duration!.endsWith('s')) expect(parseFloat(duration!), name).toBeGreaterThan(15)
  })

  it('every bar line style has its block', () => {
    for (const style of BAR_LINES.filter((l) => l !== 'off')) expect(css).toContain(`[data-bar-lines='${style}']`)
  })

  it('a still frame runs no animation, and shows no runner of its own accord', () => {
    const still = css.match(/\.tf--still,[^{]*\{([^}]*)\}/)
    expect(still?.[0]).toContain('.tf--still *::before')
    expect(still?.[1]).toContain('animation: none !important')
    // After every theme's own block, which it has the specificity of.
    const off = css.indexOf(':root[data-frame-art] .tf--still {')
    expect(css.slice(off)).toMatch(/^[^}]*--tf-run-on: none;\s*--tf-run2-on: none;/)
    expect(off).toBeGreaterThan(css.lastIndexOf("'] .tf {"))
  })

  it('a runner’s long tail is drawn in whenever the runner turns', () => {
    const tails = [...css.matchAll(/data-frame-art='(\w+)'\] \.tf-run > b::(?:before|after) \{([^}]*)\}/g)].filter(
      ([, , rule]) => parseFloat(rule!.match(/\bheight: (\d+)px/)?.[1] ?? '0') > 50,
    )
    expect(tails.map(([, art]) => art).sort()).toEqual(['drift', 'fireworks', 'gliders', 'night'])
    // The shooting star is only ever seen between two corners.
    for (const [, art, rule] of tails)
      if (art !== 'night') expect(rule, art).toMatch(/animation: tf-tail var\(--tf-lap\) linear infinite/)
    // In step with the lap at any speed the chat or the setting asks for.
    for (const pace of [0.85, 1.6, FRAME_LOADING_PACE])
      expect(frameAnimationRate('tf-tail', pace, 1.5)).toBe(frameAnimationRate('tf-lap', pace, 1.5))
    const drawnIn = css.match(/@keyframes tf-tail \{\s*([^{]*)\{\s*transform: scaleY\(0\.06\)/)?.[1]
    for (const turn of css.match(/@keyframes tf-turn \{((?:[^{}]*\{[^{}]*\})*)/)![1]!.matchAll(/(3|5|4|8)[\d.]+%/g))
      expect(drawnIn, turn[0]).toContain(turn[0])
  })

  // Anything else, or a playback rate other than 1 (setAnimationSpeed), has
  // the page draw each step, and the frame stutters along with it.
  it('moves on the compositor: transform and opacity only, never by playback rate', () => {
    const steps = [...css.matchAll(/@keyframes tf-[\w-]+ \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)]
    expect(steps.length).toBeGreaterThan(10)
    for (const [, body] of steps)
      for (const [, prop] of body!.matchAll(/([\w-]+):/g)) expect(['transform', 'opacity']).toContain(prop)
    for (const file of ['src/lib/ThemeFrame.svelte', 'src/lib/theme-frame.ts'])
      expect(read(file)).not.toMatch(/playbackRate|updatePlaybackRate/)
  })

  it('nothing runs in reverse, which takes it off the compositor too', () => {
    for (const source of [css, read('src/theme-fx.css').replace(/\/\*[\s\S]*?\*\//g, '')])
      expect(source.match(/animation[\w-]*:[^;]*\breverse\b[^;]*/g)).toBeNull()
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
    expect(px(':root\\[data-frame-art\\]', 'tf-f') + px(':root\\[data-frame-art\\]', 'tf-g')).toBe(
      THEME_FRAME_INSET.full,
    )
    const slim = ":root\\[data-frame-art\\]\\[data-frame='slim'\\]"
    expect(px(slim, 'tf-f') + px(slim, 'tf-g')).toBe(THEME_FRAME_INSET.slim)
  })

  it('the player frame lives in a layer that carries the native hole', () => {
    expect(css).toMatch(/\.tf-layer \{[^}]*clip-path: var\(--stage-fill-clip, none\)/)
    // Frames and the ring carry z-indexes, which must not rise above the video.
    expect(css).toMatch(/\.tf-layer \{[^}]*isolation: isolate/)
    expect(read('src/lib/MultiView.svelte')).toMatch(/\.mv-gutter \{[^}]*isolation: isolate/)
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
    expect(gate).toContain('settings.themeFrameArt !== undefined')
    expect(gate).not.toContain('theaterMode')
  })

  it('the player makes room with margins, never with padding on the fold', () => {
    const app = read('src/App.svelte')
    expect(app).toMatch(/:global\(:root\[data-frame-art\]\) \.player-fold--framed \.player \{[^}]*margin: auto/)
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

  it('gives a tile the full room on the grid’s edges and its frame’s or the ring’s on a seam', () => {
    const seams = { top: 0, right: 1, bottom: 1, left: 0 }
    const own = 'var(--tf-room) var(--tf-seam) var(--tf-seam) var(--tf-room)'
    expect(tileGutter(seams, 'gallery')).toBe(own)
    expect(tileGutter(seams, 'thin')).toBe(own)
    expect(tileGutter(seams, 'grid')).toBe(own.replaceAll('--tf-seam', '--tf-seam-grid'))
  })

  it('finds the rect around all tiles', () => {
    expect(unionRect([])).toBeNull()
    expect(
      unionRect([
        { x: 20, y: 20, w: 300.4, h: 160 },
        { x: 337.2, y: 20, w: 300.4, h: 160 },
        { x: 170, y: 197, w: 320, h: 160 },
      ]),
    ).toEqual({ x: 20, y: 20, w: 617.6, h: 337 })
  })

  it('paces with the chat within bounds', () => {
    expect(frameRateFor(0)).toBe(0.85)
    expect(frameRateFor(Number.NaN)).toBe(0.85)
    expect(frameRateFor(2)).toBeGreaterThan(frameRateFor(0.5))
    expect(frameRateFor(500)).toBe(2.2)
  })
})

describe('frame animation rates', () => {
  const rates = (pace: number, speed: number): (number | null)[] =>
    ['tf-flow', 'tf-lap', 'tf-vu-side', 'tf-breathe', 'tf-flare'].map((n) => frameAnimationRate(n, pace, speed))

  it('the chat drives what travels; the setting drives everything but the flare', () => {
    expect(rates(1, 1)).toEqual([1, 1, 1, 1, null])
    expect(rates(1.6, 1)).toEqual([1.6, 1.6, 1.6, 1, null])
    expect(rates(1.6, 0.5)).toEqual([0.8, 0.8, 0.8, 0.5, null])
    expect(frameAnimationRate('fx-shimmer', 2, 1)).toBeNull()
  })

  it('the fastest setting in the busiest chat stays within the ceiling', () => {
    const fastest = rates(frameRateFor(500), FRAME_SPEED_MAX / 100)
    expect(fastest).toEqual([3, 3, 2, 2, null])
    expect(rates(FRAME_LOADING_PACE, FRAME_SPEED_MAX / 100)[0]).toBe(FRAME_LOADING_PACE)
    expect(rates(frameRateFor(0), FRAME_SPEED_MIN / 100)[0]).toBeGreaterThan(0.2)
  })
})

describe('setting an animation’s speed', () => {
  const animation = (delay = 0) => {
    const timing = { duration: 8000, delay }
    const updateTiming = vi.fn((t: EffectTiming) => Object.assign(timing, t))
    const a = { currentTime: 3000, effect: { getComputedTiming: () => ({ ...timing }), updateTiming } }
    const progress = (): number => (a.currentTime - timing.delay) / timing.duration
    return { a: a as unknown as Animation, timing, updateTiming, progress }
  }

  it('scales the timing and stays where it is', () => {
    const { a, timing, progress } = animation(-2000)
    const at = progress()
    for (const speed of [2, 0.5, 1.7, 1]) {
      setAnimationSpeed(a, speed)
      expect(timing.duration).toBeCloseTo(8000 / speed)
      expect(timing.delay).toBeCloseTo(-2000 / speed)
      expect(progress()).toBeCloseTo(at)
    }
  })

  it('leaves an animation at its own speed to CSS', () => {
    const { a, updateTiming } = animation()
    setAnimationSpeed(a, 1)
    setAnimationSpeed(a, 1.5)
    setAnimationSpeed(a, 1.5)
    expect(updateTiming).toHaveBeenCalledTimes(1)
  })
})

describe('the pace’s steps', () => {
  it('are limited both ways and land on the goal', () => {
    expect(easePace(1, 5, 1.1)).toBeCloseTo(1.1)
    expect(easePace(5, 1, 1.25)).toBe(4)
    expect(easePace(1, 1.05, 1.1)).toBe(1.05)
  })
})

describe('the chat’s speed', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  it('is a rolling average from the first call on', () => {
    vi.useFakeTimers()
    const speed = chatSpeedMeter('avg-chan')
    const second = (n: number): number => {
      for (let i = 0; i < n; i++) noteChatMessage('avg-chan')
      vi.advanceTimersByTime(1000)
      return speed()
    }
    expect(second(4)).toBeCloseTo(4)
    expect(second(0)).toBeCloseTo(2)
    expect(speed()).toBeCloseTo(2) // no time passed
    for (let i = 0; i < 60; i++) second(2)
    expect(second(2)).toBeCloseTo(2, 1)
    expect(second(32)).toBeCloseTo(3, 1)
  })
})

describe('corner bar lines', () => {
  const frames = readFileSync('src/theme-frames.css', 'utf8')
  const rule = (selector: string): string =>
    frames.slice(frames.indexOf(`:root[data-motion][data-bar-lines='corners'] ${selector} {`)).split('}')[0]

  it('end the chat messages at the upper line, not above it', () => {
    const inset = Number(/inset: (\d+)px/.exec(rule('.bar-edge'))![1])
    const line = Number(/border-width: (\d+)px/.exec(rule('.bar-edge > .be-t'))![1])
    expect(rule('.chat.edge-host')).toContain(`padding-block: ${inset + line}px`)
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
