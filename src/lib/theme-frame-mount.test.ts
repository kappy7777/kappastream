// ThemeFrame's state: the pause it reads from the backend, and when it flares.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import ThemeFrame from './ThemeFrame.svelte'
import { frameProps } from './theme-frame-test-props.svelte'
import { noteChatRaid } from './chat-pulse.svelte'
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
})
