import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/* Which channels the realtime connections cover, and since when
 * (src/lib/kick-live.ts). */

interface Connection {
  session: number
  channelIds: number[]
  send: (frame: object) => void
}
const host = vi.hoisted(() => ({ connections: [] as Connection[], closed: [] as number[] }))

vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {
    onmessage: (frame: object) => void = () => {}
  },
  invoke: async (
    cmd: string,
    args: { session: number; channelIds: number[]; onFrame: { onmessage: (f: object) => void } },
  ) => {
    if (cmd === 'kick_realtime_close') host.closed.push(args.session)
    else host.connections.push({ ...args, send: (frame) => args.onFrame.onmessage(frame) })
  },
}))

import { KickLive, parseKickLiveEvent, type KickLiveEvent } from './kick-live'

const ids = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
const settle = () => vi.advanceTimersByTimeAsync(0)
const open = (c: Connection, refused: string[] = []) => c.send({ type: 'open', refused })
const close = (c: Connection) => c.send({ type: 'closed', error: 'x' })

let live: KickLive
let events: [number, KickLiveEvent][]

beforeEach(() => {
  vi.useFakeTimers()
  host.connections.length = 0
  host.closed.length = 0
  events = []
  live = new KickLive((id, event) => events.push([id, event]))
})

afterEach(() => {
  live.dispose()
  vi.useRealTimers()
})

describe('kick live connections', () => {
  it('takes 128 channels each and stops at four', async () => {
    live.watch(ids(1, 600))
    await settle()
    expect(host.connections.map((c) => c.channelIds.length)).toEqual([128, 128, 128, 128])
    host.connections.forEach((c) => open(c))
    expect(live.coveredSince(512)).not.toBeNull()
    expect(live.coveredSince(513)).toBeNull()
  })

  it('adds a channel without a gap for the others', async () => {
    live.watch([1])
    await settle()
    open(host.connections[0])
    const since = live.coveredSince(1)
    await vi.advanceTimersByTimeAsync(5_000)
    live.watch([1, 2])
    await settle()
    expect(host.closed).toEqual([])
    open(host.connections[1])
    expect(host.closed).toEqual([host.connections[0].session])
    expect(live.coveredSince(1)).toBe(since)
    expect(live.coveredSince(2)).toBe(since! + 5_000)
  })

  it('keeps the old connection when its replacement fails', async () => {
    live.watch([1])
    await settle()
    open(host.connections[0])
    live.watch([1, 2])
    await settle()
    close(host.connections[1])
    expect(live.coveredSince(1)).not.toBeNull()
    expect(live.coveredSince(2)).toBeNull()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(host.connections[2].channelIds).toEqual([1, 2])
  })

  it('does not count refused channels as covered', async () => {
    live.watch([1, 2])
    await settle()
    open(host.connections[0], ['channel.2'])
    expect(live.coveredSince(1)).not.toBeNull()
    expect(live.coveredSince(2)).toBeNull()
  })

  it('waits longer each time while connections do not last', async () => {
    live.watch([1])
    await settle()
    for (const delay of [5_000, 10_000, 20_000]) {
      const count = host.connections.length
      open(host.connections.at(-1)!)
      close(host.connections.at(-1)!)
      expect(live.coveredSince(1)).toBeNull()
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(host.connections).toHaveLength(count)
      await vi.advanceTimersByTimeAsync(1)
      expect(host.connections).toHaveLength(count + 1)
    }
    // One that held resets the delay.
    open(host.connections.at(-1)!)
    await vi.advanceTimersByTimeAsync(60_000)
    close(host.connections.at(-1)!)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(host.connections).toHaveLength(5)
  })

  it('drops events of channels no longer wanted and disconnects without any', async () => {
    live.watch([1, 2])
    await settle()
    open(host.connections[0])
    live.watch([1])
    const stop = (id: number) => ({ type: 'event', topic: `channel.${id}`, name: 'StopStreamBroadcast', data: '{}' })
    host.connections[0].send(stop(2))
    host.connections[0].send(stop(1))
    expect(events).toEqual([[1, { type: 'offline', livestreamId: null }]])
    live.watch([])
    expect(host.closed).toEqual([host.connections[0].session])
  })
})

describe('kick live events', () => {
  it('reads the three kinds', () => {
    expect(
      parseKickLiveEvent(
        'StreamerIsLive',
        '{"livestream":{"id":5,"channel_id":1,"session_title":"t","created_at":"2026-01-01T00:00:00.000000Z"}}',
      ),
    ).toEqual({ type: 'live', title: 't', startedAt: '2026-01-01T00:00:00.000000Z', livestreamId: 5 })
    expect(parseKickLiveEvent('StopStreamBroadcast', '{"livestream":{"id":5,"channel":{"id":1}}}')).toEqual({
      type: 'offline',
      livestreamId: 5,
    })
    expect(
      parseKickLiveEvent('LivestreamUpdated', '{"livestream":{"session_title":"t","categories":[{"name":"g"}]}}'),
    ).toEqual({ type: 'updated', title: 't', game: 'g' })
  })

  it('survives anything else', () => {
    for (const data of ['', 'null', '3', '{}']) {
      expect(parseKickLiveEvent('LivestreamUpdated', data)).toBeNull()
      expect(parseKickLiveEvent('SomethingNew', data)).toBeNull()
    }
  })
})
