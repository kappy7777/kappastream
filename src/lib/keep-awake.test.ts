import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { VideoBackend, VideoBackendEvent } from './video-backend'

const invoke = vi.fn(async () => undefined)
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }))

type Player = VideoBackend & { set: (paused: boolean, event: VideoBackendEvent) => void; listeners: () => number }

function player(paused = true): Player {
  const subs = new Map<string, Set<() => void>>()
  const state = { paused }
  return {
    get paused() {
      return state.paused
    },
    on(event: VideoBackendEvent, cb: () => void) {
      const set = subs.get(event) ?? new Set()
      subs.set(event, set.add(cb))
      return () => set.delete(cb)
    },
    set(next: boolean, event: VideoBackendEvent) {
      state.paused = next
      for (const cb of subs.get(event) ?? []) cb()
    },
    listeners: () => [...subs.values()].reduce((n, s) => n + s.size, 0),
  } as unknown as Player
}

const reports = (): unknown[] => invoke.mock.calls.map((c) => (c as unknown[])[1])

let K: typeof import('./keep-awake')
beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  invoke.mockClear()
  K = await import('./keep-awake')
})
afterEach(() => {
  vi.useRealTimers()
})

describe('what this window plays', () => {
  it('reports playing at once and a pause only after a while', () => {
    const p = player()
    K.trackPlayback(p)
    expect(reports()).toEqual([])
    p.set(false, 'playing')
    expect(reports()).toEqual([{ playing: true }])
    p.set(true, 'pause')
    vi.advanceTimersByTime(K.RELEASE_DELAY_MS - 1)
    expect(reports()).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(reports()).toEqual([{ playing: true }, { playing: false }])
  })

  it('a stall and a change of player report nothing', () => {
    const p = player()
    const stop = K.trackPlayback(p)
    p.set(false, 'playing')
    p.set(true, 'pause')
    vi.advanceTimersByTime(1500)
    p.set(false, 'playing')
    stop()
    expect(p.listeners()).toBe(0)
    vi.advanceTimersByTime(1500)
    const next = player(false)
    K.trackPlayback(next)
    next.set(false, 'timeupdate')
    vi.advanceTimersByTime(60_000)
    expect(reports()).toEqual([{ playing: true }])
  })

  it('a player that never starts does not count, and a failed one no longer does', () => {
    const empty = player()
    K.trackPlayback(empty)
    empty.set(false, 'play')
    empty.set(false, 'waiting')
    vi.advanceTimersByTime(60_000)
    expect(reports()).toEqual([])
    const clip = player()
    K.trackPlayback(clip)
    clip.set(false, 'playing')
    clip.set(false, 'error')
    vi.advanceTimersByTime(60_000)
    expect(reports()).toEqual([{ playing: true }, { playing: false }])
  })

  it('a seek while paused does not count', () => {
    const p = player()
    K.trackPlayback(p)
    p.set(true, 'timeupdate')
    vi.advanceTimersByTime(60_000)
    expect(reports()).toEqual([])
  })

  it('lets go when the last of several players stops', () => {
    const a = player()
    const b = player()
    K.trackPlayback(a)
    K.trackPlayback(b)
    a.set(false, 'playing')
    b.set(false, 'playing')
    a.set(true, 'ended')
    vi.advanceTimersByTime(60_000)
    expect(reports()).toEqual([{ playing: true }])
    b.set(true, 'emptied')
    vi.advanceTimersByTime(60_000)
    expect(reports()).toEqual([{ playing: true }, { playing: false }])
  })
})
