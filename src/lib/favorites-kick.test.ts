import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GQL_REFRESH_INTERVAL_MS } from './gql'

/*
 * Kick favorites (src/lib/kick-favorites.ts behind favorites.svelte.ts): looked
 * up once, then followed through the realtime connection, and apart from the
 * Twitch batch, so neither site can hold up the other.
 */

interface Connection {
  session: number
  channelIds: number[]
  send: (frame: object) => void
}

const host = vi.hoisted(() => ({
  live: new Set<string>(),
  fail: false,
  asked: [] as string[],
  gqlLogins: [] as string[],
  viewers: [] as number[][],
  /** The live list, most watched first, in pages. */
  livePages: [] as string[][],
  pagesAsked: 0,
  /** Whether the realtime server can be reached. */
  realtime: false,
  connections: [] as Connection[],
  closed: [] as number[],
}))
/** A channel's number is the one in its name, its broadcast's is 1000 more. */
const idOf = vi.hoisted(() => (name: string) => Number(name.replace(/\D/g, '')))
const settings = vi.hoisted(() => ({ sortMode: 'manual', kickEnabled: true }))
const notified = vi.hoisted(() => [] as string[])

vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {
    onmessage: (frame: object) => void = () => {}
  },
  invoke: async (
    cmd: string,
    args: {
      request?: { route?: string; slug?: string; livestreamIds?: number[]; after?: string }
      body?: string
      session?: number
      channelIds?: number[]
      onFrame?: { onmessage: (frame: object) => void }
    },
  ): Promise<string> => {
    if (cmd === 'kick_live_open') {
      if (!host.realtime) throw new Error('unreachable')
      const { session = 0, channelIds = [], onFrame } = args
      host.connections.push({ session, channelIds, send: (frame) => onFrame?.onmessage(frame) })
      setTimeout(() => onFrame?.onmessage({ type: 'open', refused: [] }), 10)
      return ''
    }
    if (cmd === 'kick_realtime_close') {
      host.closed.push(args.session ?? 0)
      return ''
    }
    if (cmd === 'gql_fetch') {
      const logins = (JSON.parse(args.body ?? '{}') as { variables: { logins: string[] } }).variables.logins
      host.gqlLogins.push(...logins)
      return JSON.stringify({ data: { users: logins.map((login) => ({ id: login, login, stream: null })) } })
    }
    if (cmd !== 'kick_fetch') throw new Error('unexpected invoke: ' + cmd)
    if (args.request?.route === 'viewers') {
      const ids = args.request.livestreamIds ?? []
      host.viewers.push(ids)
      return JSON.stringify(ids.map((id) => ({ livestream_id: id, viewers: 77 })))
    }
    if (args.request?.route === 'livestreams') {
      host.pagesAsked++
      if (host.fail) throw new Error('HTTP 500')
      const page = Number(args.request.after ?? 0)
      return JSON.stringify({
        data: {
          livestreams: (host.livePages[page] ?? []).map((slug) => ({
            id: 'a-uuid',
            title: 'from the list',
            viewer_count: 900,
            start_time: '2026-01-01T00:00:00Z',
            channel: { id: idOf(slug), slug, username: slug },
            category: { name: 'Chess' },
          })),
          pagination: { next_cursor: page + 1 < host.livePages.length ? String(page + 1) : null },
        },
      })
    }
    const slug = args.request?.slug ?? ''
    host.asked.push(slug)
    if (host.fail) throw new Error('HTTP 500')
    return JSON.stringify({
      id: idOf(slug),
      slug,
      livestream: host.live.has(slug)
        ? { id: 1000 + idOf(slug), session_title: 't', viewer_count: 5, categories: [] }
        : null,
    })
  },
  convertFileSrc: (path: string, scheme: string) => `${scheme}://localhost/${path}`,
  isTauri: () => false,
}))
vi.mock('./notifications.svelte.ts', () => ({
  notifications: { record: (_kind: string, _title: string, _body: string, channel: string) => notified.push(channel) },
}))
vi.mock('./settings.svelte.ts', () => ({ settings }))

type Store = InstanceType<(typeof import('./favorites.svelte'))['FavoritesStore']>
let store: Store

async function open(names: string[], notify: string[] = []): Promise<void> {
  localStorage.setItem(
    'twitch-favorites-v1',
    JSON.stringify(names.map((name, i) => ({ name, addedAt: i, order: i + 1 }))),
  )
  localStorage.setItem('fav-notif-channels-v1', JSON.stringify(notify))
  const { FavoritesStore } = await import('./favorites.svelte')
  store = new FavoritesStore()
  store.start()
  await vi.advanceTimersByTimeAsync(1_000)
}

const nextPoll = () => vi.advanceTimersByTimeAsync(GQL_REFRESH_INTERVAL_MS)
const stateOf = (name: string) => store.getStatus(name)?.status.state

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  localStorage.clear()
  host.live.clear()
  host.fail = false
  host.asked.length = 0
  host.gqlLogins.length = 0
  host.viewers.length = 0
  host.livePages.length = 0
  host.pagesAsked = 0
  host.realtime = false
  host.connections.length = 0
  host.closed.length = 0
  notified.length = 0
  settings.kickEnabled = true
})

afterEach(() => {
  store.dispose()
  vi.useRealTimers()
})

describe('kick favorites', () => {
  it('asks each site only for its own channels', async () => {
    host.live.add('chan1')
    await open(['kick:chan1', 'chan2'])
    expect(host.asked).toEqual(['chan1'])
    expect(host.gqlLogins).toEqual(['chan2'])
    expect(stateOf('kick:chan1')).toBe('live')
    expect(stateOf('chan2')).toBe('offline')
  })

  it('announces a channel that goes live, not one found live', async () => {
    host.live.add('chan1')
    await open(['kick:chan1', 'kick:chan2'], ['kick:chan1', 'kick:chan2'])
    expect(notified).toEqual([])
    host.live.add('chan2')
    await nextPoll()
    expect(notified).toEqual(['kick:chan2'])
  })

  it('keeps the last status through an outage and reports the second lost poll', async () => {
    host.live.add('chan1')
    await open(['kick:chan1', 'chan2'])
    host.fail = true
    await nextPoll()
    expect(store.kickUnreachable).toBe(false)
    await nextPoll()
    expect(store.kickUnreachable).toBe(true)
    expect(store.rateLimited).toBe(false)
    expect(stateOf('kick:chan1')).toBe('live')
    host.fail = false
    await nextPoll()
    expect(store.kickUnreachable).toBe(false)
  })

  it('spreads a long list over minutes of 60 requests', async () => {
    await open(Array.from({ length: 130 }, (_, i) => `kick:chan${i}`))
    expect(host.pagesAsked + host.asked.length).toBe(60)
    await vi.advanceTimersByTimeAsync(58_000)
    expect(host.pagesAsked + host.asked.length).toBe(60)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(host.pagesAsked + host.asked.length).toBe(120)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(host.asked).toEqual(Array.from({ length: 130 }, (_, i) => `chan${i}`))
  })

  it('finds the live channels of a long list in the live list first', async () => {
    host.livePages.push(['other1', 'chan129'], ['Chan128', 'other2'])
    host.live.add('chan129').add('chan128')
    const names = Array.from({ length: 130 }, (_, i) => `kick:chan${i}`)
    await open(names, names)
    expect(host.pagesAsked).toBe(2)
    expect(host.asked).toHaveLength(58)
    expect(store.getStatus('kick:chan129')?.status).toMatchObject({ state: 'live', title: 'from the list' })
    expect(stateOf('kick:chan128')).toBe('live')
    expect(stateOf('kick:chan100')).toBe('unknown')
    expect(store.getStatus('other1')).toBeUndefined()

    // Looked up last, for the number their viewer counts are listed under.
    await vi.advanceTimersByTimeAsync(125_000)
    expect(host.asked.slice(-2).sort()).toEqual(['chan128', 'chan129'])
    expect(host.asked).toHaveLength(130)
    expect(notified).toEqual([])
    await nextPoll()
    expect(host.viewers.flat()).toContain(1129)
    expect(host.pagesAsked).toBe(2)
  })

  it('stops in the live list after 20 pages', async () => {
    host.livePages.push(...Array.from({ length: 30 }, (_, i) => [`other${i}`]))
    await open(Array.from({ length: 61 }, (_, i) => `kick:chan${i}`))
    expect(host.pagesAsked).toBe(20)
    expect(host.asked).toHaveLength(40)
  })

  it('searches the live list once, even when the lookups take longer than a refresh', async () => {
    await open(Array.from({ length: 400 }, (_, i) => `kick:chan${i}`))
    await nextPoll()
    expect(stateOf('kick:chan399')).toBe('unknown')
    expect(host.pagesAsked).toBe(1)
  })

  it('does not need the live list for a short list', async () => {
    await open(Array.from({ length: 60 }, (_, i) => `kick:chan${i}`))
    expect(host.pagesAsked).toBe(0)
    expect(host.asked).toHaveLength(60)
  })

  it('looks a new favorite up at once, however long the list', async () => {
    await open(Array.from({ length: 130 }, (_, i) => `kick:chan${i}`))
    host.asked.length = 0
    store.add('kick:chan500')
    await vi.advanceTimersByTimeAsync(100)
    expect(host.asked).toEqual(['chan500'])
  })

  it('asks nothing and shows nothing while Kick is off, but keeps the favorites', async () => {
    settings.kickEnabled = false
    await open(['kick:chan1', 'chan2'])
    await nextPoll()
    expect(host.asked).toEqual([])
    expect(store.snapshot().map((f) => f.name)).toEqual(['chan2'])
    expect(localStorage.getItem('twitch-favorites-v1')).toContain('kick:chan1')

    settings.kickEnabled = true
    store.kickToggled()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(host.asked).toEqual(['chan1'])
    expect(store.snapshot()).toHaveLength(2)
  })

  it('does not announce channels that went live while Kick was off', async () => {
    await open(['kick:chan1'], ['kick:chan1'])
    expect(stateOf('kick:chan1')).toBe('offline')
    settings.kickEnabled = false
    store.kickToggled()
    host.live.add('chan1')
    await nextPoll()
    settings.kickEnabled = true
    store.kickToggled()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(stateOf('kick:chan1')).toBe('live')
    expect(notified).toEqual([])
  })
})

describe('kick favorites on the realtime connection', () => {
  const event = (id: number, name: string, livestream: object) =>
    host.connections.at(-1)!.send({
      type: 'event',
      topic: `channel.${id}`,
      name,
      data: JSON.stringify({ livestream }),
    })
  const goLive = (id: number, stream?: number) =>
    event(id, 'StreamerIsLive', { id: stream, session_title: 'from the event', created_at: '2026-01-01T00:00:00Z' })
  const goOffline = (id: number, stream?: number) => event(id, 'StopStreamBroadcast', { id: stream, channel: { id } })
  const wait = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)
  const live = (name: string) => {
    const status = store.getStatus(name)?.status
    return status?.state === 'live' ? status : null
  }

  beforeEach(() => {
    host.realtime = true
  })

  it('announces a channel right away and completes it once the lookup has caught up', async () => {
    await open(['kick:chan1'], ['kick:chan1'])
    expect(host.connections.map((c) => c.channelIds)).toEqual([[1]])
    host.asked.length = 0
    goLive(1)
    goLive(1, 1001)
    await wait(2)
    expect(notified).toEqual(['kick:chan1'])
    expect(live('kick:chan1')).toMatchObject({ title: 'from the event', viewers: 0 })
    expect(host.asked).toEqual([])
    host.live.add('chan1')
    await wait(15)
    expect(host.asked).toEqual(['chan1'])
    expect(live('kick:chan1')).toMatchObject({ title: 't', viewers: 5 })
    expect(notified).toEqual(['kick:chan1'])
  })

  it('does not believe a lookup that still shows the state before the event', async () => {
    await open(['kick:chan1'], ['kick:chan1'])
    goLive(1)
    await wait(3)
    // The lookup is behind and says offline.
    store.retryFetch('kick:chan1')
    await wait(1)
    expect(stateOf('kick:chan1')).toBe('live')
    host.live.add('chan1')
    await wait(20)
    expect(stateOf('kick:chan1')).toBe('live')
    expect(notified).toEqual(['kick:chan1'])
  })

  it('corrects an event the later lookup contradicts', async () => {
    await open(['kick:chan1'])
    goLive(1)
    await wait(3)
    expect(stateOf('kick:chan1')).toBe('live')
    await wait(15)
    expect(stateOf('kick:chan1')).toBe('offline')
  })

  it('does not announce a restarted broadcast again', async () => {
    host.live.add('chan1')
    await open(['kick:chan1'], ['kick:chan1'])
    goOffline(1)
    await wait(0.5)
    goLive(1, 2001)
    await wait(3)
    expect(live('kick:chan1')).toMatchObject({ title: 'from the event', viewers: 5 })
    await wait(20)
    expect(stateOf('kick:chan1')).toBe('live')
    expect(notified).toEqual([])
  })

  it('tells the end of the previous broadcast from the end of the new one', async () => {
    host.live.add('chan1')
    await open(['kick:chan1'], ['kick:chan1'])
    goLive(1)
    await wait(3)
    goOffline(1, 1001)
    await wait(3)
    expect(stateOf('kick:chan1')).toBe('live')
    goLive(1, 2001)
    await wait(3)
    expect(notified).toEqual([])
    goOffline(1, 2001)
    await wait(3)
    expect(stateOf('kick:chan1')).toBe('offline')
  })

  it('shows the end of a broadcast and its new title', async () => {
    host.live.add('chan1')
    await open(['kick:chan1'])
    event(1, 'LivestreamUpdated', { session_title: 'new title', categories: [{ name: 'Chess' }] })
    expect(live('kick:chan1')).toMatchObject({ title: 'new title', game: 'Chess', viewers: 5 })
    goOffline(1)
    await wait(2)
    expect(stateOf('kick:chan1')).toBe('offline')
  })

  it('stops asking about quiet channels and keeps the viewers of live ones current', async () => {
    host.live.add('chan1')
    await open(['kick:chan1', 'kick:chan2'])
    // Something may have happened between the first lookup and the connection.
    await nextPoll()
    expect(host.asked).toEqual(['chan1', 'chan2', 'chan1', 'chan2'])
    host.asked.length = 0
    host.viewers.length = 0
    await nextPoll()
    await nextPoll()
    expect(host.asked).toEqual([])
    expect(host.viewers).toEqual([[1001], [1001]])
    expect(live('kick:chan1')?.viewers).toBe(77)
    // The second look, in case an event got lost.
    await wait(30 * 60)
    expect(host.asked).toEqual(['chan1', 'chan2'])
  })

  it('polls again while the connection is down', async () => {
    await open(['kick:chan1'])
    await nextPoll()
    host.asked.length = 0
    host.realtime = false
    host.connections[0].send({ type: 'closed', error: 'x' })
    await nextPoll()
    await nextPoll()
    expect(host.asked).toEqual(['chan1', 'chan1'])
    host.realtime = true
    window.dispatchEvent(new Event('online'))
    await wait(1)
    expect(host.connections).toHaveLength(2)
    host.asked.length = 0
    await nextPoll()
    await nextPoll()
    expect(host.asked).toEqual(['chan1'])
  })

  it('disconnects when Kick is turned off', async () => {
    await open(['kick:chan1'], ['kick:chan1'])
    settings.kickEnabled = false
    store.kickToggled()
    expect(host.closed).toEqual([host.connections[0].session])
    goLive(1)
    await wait(20)
    expect(notified).toEqual([])
  })
})
