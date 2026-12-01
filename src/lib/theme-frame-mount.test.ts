// ThemeFrame's state: the pause it reads from the backend, when it flares and
// when it holds still.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import ThemeFrame from './ThemeFrame.svelte'
import { frameProps } from './theme-frame-test-props.svelte'
import { noteChatMessage, noteChatRaid } from './chat-pulse.svelte'
import { settings } from './settings.svelte'
import type { VideoBackend } from './video-backend'

// A class: $state would clone a plain object into a proxy of its own.
class FakeBackend {
  private readonly subs = new Map<string, Set<() => void>>()
  constructor(public paused: boolean) {}
  on(event: string, cb: () => void): () => void {
    const cbs = this.subs.get(event) ?? new Set()
    this.subs.set(event, cbs.add(cb))
    return () => cbs.delete(cb)
  }
  set(paused: boolean): void {
    this.paused = paused
    for (const cb of this.subs.get(paused ? 'pause' : 'playing') ?? []) cb()
    flushSync()
  }
}

let app: Record<string, unknown>
let props: ReturnType<typeof frameProps>
const frame = (): HTMLElement => document.querySelector<HTMLElement>('.tf')!
const flares = (): string[] => [...document.querySelectorAll('.tf-flare')].map((e) => e.className)

function set(patch: Partial<typeof props>): void {
  Object.assign(props, patch)
  flushSync()
}

beforeEach(() => {
  vi.useFakeTimers()
  settings.setTheme('magma-lamp')
  props = frameProps({ state: 'idle', channel: 'chan1' })
  app = mount(ThemeFrame, { target: document.body, props })
  flushSync()
})
afterEach(() => {
  void unmount(app)
  document.body.replaceChildren()
  settings.setTheme('amethyst')
  vi.useRealTimers()
})

describe('ThemeFrame', () => {
  it('shows a pause, and a resume at once', () => {
    const b = new FakeBackend(false)
    set({ state: 'live', backend: b as unknown as VideoBackend })
    expect(frame().classList.contains('tf--live')).toBe(true)
    b.set(true)
    vi.advanceTimersByTime(700)
    flushSync()
    expect(frame().classList.contains('tf--paused')).toBe(true)
    b.set(false)
    expect(frame().classList.contains('tf--live')).toBe(true)
  })

  it('rides out the short pause of a stall', () => {
    const b = new FakeBackend(false)
    set({ state: 'live', backend: b as unknown as VideoBackend })
    b.set(true)
    vi.advanceTimersByTime(300)
    b.set(false)
    vi.advanceTimersByTime(1000)
    flushSync()
    expect(frame().classList.contains('tf--live')).toBe(true)
  })

  it('a blocked autoplay status clears once the backend plays', () => {
    const b = new FakeBackend(true)
    set({ state: 'paused', backend: b as unknown as VideoBackend })
    vi.advanceTimersByTime(700)
    flushSync()
    expect(frame().classList.contains('tf--paused')).toBe(true)
    b.set(false)
    expect(frame().classList.contains('tf--live')).toBe(true)
  })

  it('flares once when a stream starts, not when it rebuffers', () => {
    set({ state: 'loading' })
    expect(flares()).toEqual([])
    set({ state: 'live' })
    expect(flares()).toHaveLength(1)
    const first = document.querySelector('.tf-flare')
    set({ state: 'loading' })
    set({ state: 'live' })
    expect(document.querySelector('.tf-flare')).toBe(first)
  })

  it('does not flare when it moves from a loading channel to a playing one', () => {
    set({ state: 'loading' })
    set({ state: 'live', channel: 'chan2' })
    expect(flares()).toEqual([])
  })

  it('flares for a raid on its channel only, and respects the notice setting', () => {
    set({ state: 'live' })
    noteChatRaid('chan2')
    flushSync()
    expect(flares()).toEqual([])
    noteChatRaid('chan1')
    flushSync()
    expect(flares()[0]).toContain('tf-flare--raid')
    const first = document.querySelector('.tf-flare')
    settings.toggleChatNoticesRaid()
    flushSync()
    noteChatRaid('chan1')
    flushSync()
    expect(document.querySelector('.tf-flare')).toBe(first)
    settings.toggleChatNoticesRaid()
  })

  it('a still frame neither flares nor claims to move', () => {
    const still = (): boolean => frame().classList.contains('tf--still')
    expect(still()).toBe(false)
    settings.toggleThemeFrameMotion()
    flushSync()
    expect(still()).toBe(true)
    set({ state: 'loading' })
    set({ state: 'live' })
    noteChatRaid('chan1')
    flushSync()
    expect(flares()).toEqual([])
    settings.toggleThemeFrameMotion()
    flushSync()
    expect(still()).toBe(false)
    expect(flares()).toEqual([])
  })

  it('only the lead among several moves', () => {
    for (const rank of ['dim', 'thin'] as const) {
      set({ rank })
      expect(frame().classList.contains('tf--still')).toBe(true)
      expect(frame().classList.contains(`tf--${rank}`)).toBe(true)
    }
    set({ state: 'loading' })
    set({ state: 'live' })
    noteChatRaid('chan1')
    flushSync()
    set({ rank: 'lead' })
    expect(frame().classList.contains('tf--still')).toBe(false)
    expect(flares()).toEqual([])
  })

  it('does not replay an old flare when it moves again', () => {
    set({ state: 'loading' })
    set({ state: 'live' })
    expect(flares()).toHaveLength(1)
    settings.toggleThemeFrameMotion()
    flushSync()
    settings.toggleThemeFrameMotion()
    flushSync()
    expect(flares()).toEqual([])
  })

  it('is still under a gradient theme, whatever the setting', () => {
    settings.setTheme('magma')
    flushSync()
    expect(frame().classList.contains('tf--still')).toBe(true)
    expect(settings.themeFrameMotion).toBe(true)
  })

  it('does not replay an old flare in another theme', () => {
    set({ state: 'loading' })
    set({ state: 'live' })
    const before = frame()
    expect(flares()).toHaveLength(1)
    settings.setTheme('neon')
    flushSync()
    expect(frame()).not.toBe(before)
    expect(flares()).toEqual([])
    settings.setTheme('magma-lamp')
    flushSync()
    expect(flares()).toEqual([])
  })
})

describe('the frame’s pace', () => {
  const OWN = 40_000
  let lap: Animation & { animationName: string }
  let speeds: number[]
  beforeEach(() => {
    speeds = []
    let duration = OWN
    lap = {
      animationName: 'tf-lap',
      currentTime: 10_000,
      effect: {
        getComputedTiming: () => ({ duration, delay: 0 }),
        updateTiming: (t: EffectTiming) => {
          duration = Number(t.duration)
          speeds.push(OWN / duration)
        },
      },
    } as unknown as typeof lap
    const el = Element.prototype as unknown as { getAnimations?: () => Animation[] }
    el.getAnimations = () => [lap]
  })
  afterEach(() => {
    delete (Element.prototype as unknown as { getAnimations?: unknown }).getAnimations
  })
  /** Seconds of a chat at `rate` messages per second. */
  function chat(seconds: number, rate: number): void {
    for (let s = 0; s < seconds; s++) {
      for (let n = 0; n < rate; n++) noteChatMessage('chan1')
      vi.advanceTimersByTime(1000)
    }
  }
  const steps = (): number[] => speeds.slice(1).map((v, i) => Math.max(v / speeds[i]!, speeds[i]! / v))

  it('follows the chat in steps too small to see', () => {
    set({ state: 'live' })
    chat(90, 12)
    const busy = speeds.at(-1)!
    expect(busy).toBeGreaterThan(1.8)
    chat(120, 0)
    expect(speeds.at(-1)).toBeLessThan(1)
    expect(Math.max(...steps())).toBeLessThanOrEqual(1.0151)
  })

  it('takes no notice of one burst', () => {
    set({ state: 'live' })
    chat(60, 1)
    const calm = speeds.at(-1)!
    chat(2, 30)
    chat(1, 1)
    expect(speeds.at(-1)! / calm).toBeLessThan(1.06)
  })

  it('starts over when it moves again: no connect or chat from before', () => {
    set({ state: 'loading' })
    vi.advanceTimersByTime(3000)
    expect(speeds.at(-1)).toBeCloseTo(5)
    set({ rank: 'dim' })
    set({ state: 'live' })
    vi.advanceTimersByTime(5000)
    speeds.length = 0
    set({ rank: 'lead' })
    vi.advanceTimersByTime(3000)
    expect(Math.max(...speeds)).toBeLessThanOrEqual(1.001)
  })

  it('eases back to its own pace without a channel', () => {
    set({ state: 'live' })
    chat(60, 12)
    expect(speeds.at(-1)).toBeGreaterThan(1.5)
    set({ channel: null })
    vi.advanceTimersByTime(90_000)
    expect(speeds.at(-1)).toBeCloseTo(1, 1)
  })

  it('ramps up to connecting and back within seconds', () => {
    set({ state: 'loading' })
    vi.advanceTimersByTime(3000)
    expect(speeds.at(-1)).toBeCloseTo(5)
    set({ state: 'live' })
    vi.advanceTimersByTime(3000)
    expect(speeds.at(-1)).toBeCloseTo(1, 1)
    expect(Math.max(...steps())).toBeLessThanOrEqual(1.1201)
  })
})
