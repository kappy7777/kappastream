import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GQL_REFRESH_INTERVAL_MS } from './gql'

/*
 * Kick favorites (src/lib/favorites.svelte.ts): polled on the Twitch cadence
 * but apart from the Twitch batch, so neither site can hold up the other.
 */

const host = vi.hoisted(() => ({
  live: new Set<string>(),
  fail: false,
  asked: [] as string[],
  gqlLogins: [] as string[],
}))
const settings = vi.hoisted(() => ({ sortMode: 'manual', kickEnabled: true }))
const notified = vi.hoisted(() => [] as string[])

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args: { request?: { slug?: string }; body?: string }): Promise<string> => {
    if (cmd === 'gql_fetch') {
      const logins = (JSON.parse(args.body ?? '{}') as { variables: { logins: string[] } }).variables.logins
      host.gqlLogins.push(...logins)
      return JSON.stringify({ data: { users: logins.map((login) => ({ id: login, login, stream: null })) } })
    }
    if (cmd !== 'kick_fetch') throw new Error('unexpected invoke: ' + cmd)
    const slug = args.request?.slug ?? ''
    host.asked.push(slug)
    if (host.fail) throw new Error('HTTP 500')
    return JSON.stringify({
      id: 1,
      slug,
      livestream: host.live.has(slug) ? { session_title: 't', viewer_count: 5, categories: [] } : null,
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

  it('limits one refresh to 60 channels and takes the others next time', async () => {
    await open(Array.from({ length: 80 }, (_, i) => `kick:chan${i}`))
    expect(host.asked).toHaveLength(60)
    host.asked.length = 0
    await nextPoll()
    expect(host.asked).toHaveLength(60)
    expect(host.asked.slice(0, 20)).toEqual(Array.from({ length: 20 }, (_, i) => `chan${60 + i}`))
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
