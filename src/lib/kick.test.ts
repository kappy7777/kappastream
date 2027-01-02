import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

/*
 * Kick's data layer (src/lib/kick.ts) and the platform dispatcher above it
 * (src/lib/channel-data.ts). Only the two host commands are mocked: every
 * `kick_fetch` goes to `host.kick`, every `gql_fetch` to `host.gql`.
 */

type Request = { route: string } & Record<string, unknown>

const host = vi.hoisted(() => ({
  kick: (_request: { route: string } & Record<string, unknown>): unknown => {
    throw new Error('no Kick answer configured')
  },
  gql: (_body: string): unknown => {
    throw new Error('no GQL answer configured')
  },
  requests: [] as ({ route: string } & Record<string, unknown>)[],
}))
const settings = vi.hoisted(() => ({ kickEnabled: true }))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args: { request?: Request; body?: string }): Promise<string> => {
    if (cmd === 'kick_fetch') {
      host.requests.push(args.request!)
      return JSON.stringify(await host.kick(args.request!))
    }
    if (cmd === 'gql_fetch') return JSON.stringify(await host.gql(args.body ?? ''))
    throw new Error('unexpected invoke: ' + cmd)
  },
  convertFileSrc: (path: string, scheme: string) => `${scheme}://localhost/${path}`,
  isTauri: () => false,
}))
vi.mock('./settings.svelte.ts', () => ({ settings }))

import * as kick from './kick'
import * as data from './channel-data'

const UUID = '01234567-89ab-cdef-0123-456789abcdef'

function channelRecord(slug: string, live = true): Record<string, unknown> {
  return {
    id: 11,
    user_id: 22,
    slug,
    followers_count: 4321,
    chatroom: { id: 33, slow_mode: true, message_interval: 5 },
    user: { username: slug.toUpperCase(), bio: 'about', profile_pic: 'https://files.kick.com/images/user/22/a.webp' },
    livestream: live
      ? {
          id: 99,
          session_title: 'a title',
          start_time: '2026-01-02 03:04:05',
          viewer_count: 77,
          categories: [{ id: 1, name: 'Just Chatting' }],
        }
      : null,
  }
}

beforeEach(() => {
  kick.resetKickState()
  settings.kickEnabled = true
  host.requests.length = 0
  host.kick = () => {
    throw new Error('no Kick answer configured')
  }
  host.gql = () => {
    throw new Error('no GQL answer configured')
  }
})

afterEach(() => {
  vi.useRealTimers()
})

describe('kick: viewer counts', () => {
  it('asks for ten broadcasts at a time', async () => {
    host.kick = (request) => (request.livestreamIds as number[]).map((id) => ({ livestream_id: id, viewers: id * 2 }))
    const viewers = await kick.fetchKickViewers(Array.from({ length: 23 }, (_, i) => i + 1))
    expect(host.requests.map((r) => (r.livestreamIds as number[]).length)).toEqual([10, 10, 3])
    expect(viewers.get(23)).toBe(46)
  })
})

describe('kick: when requests are made', () => {
  it('sends nothing while the setting is off', async () => {
    settings.kickEnabled = false
    await expect(kick.fetchKickStatuses(['kick:chan1'])).rejects.toThrow()
    await expect(kick.searchKickChannels('chan')).rejects.toThrow()
    expect(host.requests).toEqual([])
  })

  it.each(['HTTP 403', 'HTTP 429'])('pauses every request for a minute after %s', async (refusal) => {
    vi.useFakeTimers()
    host.kick = () => {
      throw new Error(refusal)
    }
    await expect(kick.searchKickChannels('chan')).rejects.toThrow()
    expect(host.requests).toHaveLength(1)

    host.kick = () => ({ channels: [] })
    await expect(kick.searchKickChannels('chan')).rejects.toThrow()
    expect(host.requests).toHaveLength(1)

    vi.advanceTimersByTime(60_001)
    await expect(kick.searchKickChannels('chan')).resolves.toEqual([])
    expect(host.requests).toHaveLength(2)
  })

  it('does not pause after other errors', async () => {
    host.kick = () => {
      throw new Error('HTTP 500')
    }
    await expect(kick.searchKickChannels('chan')).rejects.toThrow()
    host.kick = () => ({ channels: [] })
    await expect(kick.searchKickChannels('chan')).resolves.toEqual([])
  })

  it('asks once when several parts of the app want the same channel', async () => {
    host.kick = () => channelRecord('chan1')
    await Promise.all([
      kick.fetchKickStatuses(['kick:chan1']),
      kick.fetchKickBadges('kick:chan1'),
      kick.fetchKickChatroom('kick:chan1'),
      kick.kickIdentity('kick:chan1'),
    ])
    expect(host.requests).toEqual([{ route: 'channel', slug: 'chan1' }])
  })
})

describe('kick: channel status', () => {
  it('maps a live channel onto the shared status', async () => {
    host.kick = () => channelRecord('chan1')
    expect(await kick.fetchKickStatuses(['kick:chan1'])).toEqual([
      {
        livestreamId: 99,
        login: 'kick:chan1',
        userId: '11',
        displayName: 'CHAN1',
        live: true,
        title: 'a title',
        game: 'Just Chatting',
        viewersCount: 77,
        // Kick leaves the time zone out; the value is UTC.
        startedAt: '2026-01-02T03:04:05Z',
        thumbnailUrl: 'ksimg://localhost/kick/thumbnail/11',
        avatarUrl: 'https://files.kick.com/images/user/22/a.webp',
        collabViewers: null,
        collabOthers: 0,
        collabAvatar: '',
        followers: 4321,
      },
    ])
  })

  it('reads a missing channel as offline without an id', async () => {
    host.kick = () => {
      throw new Error('HTTP 404')
    }
    const [status] = await kick.fetchKickStatuses(['kick:chan1'])
    expect(status).toMatchObject({ login: 'kick:chan1', userId: '', live: false, displayName: 'chan1' })
  })

  it('leaves failed channels out and keeps the order of the rest', async () => {
    host.kick = ({ slug }) => {
      if (slug === 'chan2') throw new Error('HTTP 500')
      return channelRecord(String(slug), false)
    }
    const out = await kick.fetchKickStatuses(['kick:chan1', 'kick:chan2', 'kick:chan3'])
    expect(out.map((s) => s.login)).toEqual(['kick:chan1', 'kick:chan3'])
  })

  it('gives up on a long list when nothing gets through', async () => {
    host.kick = () => {
      throw new Error('HTTP 500')
    }
    const keys = Array.from({ length: 50 }, (_, i) => `kick:chan${i}`)
    await expect(kick.fetchKickStatuses(keys)).rejects.toThrow('HTTP 500')
    expect(host.requests.length).toBeLessThanOrEqual(5)
  })

  it('drops pictures from any host but the file hosts', async () => {
    const record = channelRecord('chan1')
    record.user = { username: 'x', profile_pic: 'https://kick.com/img/default.webp' }
    host.kick = () => record
    expect((await kick.fetchKickStatuses(['kick:chan1']))[0].avatarUrl).toBe('')
  })
})

describe('kick: badges', () => {
  it('spreads the subscriber steps over every month between them', async () => {
    const art = (n: number) => `https://files.kick.com/channel_subscriber_badges/${n}/original`
    host.kick = () => ({
      ...channelRecord('chan1'),
      subscriber_badges: [
        { months: 3, badge_image: { src: art(3) } },
        { months: 1, badge_image: { src: art(1) } },
        { months: 6, badge_image: { src: 'https://elsewhere.example/6.png' } },
      ],
    })
    const badges = await kick.fetchKickBadges('kick:chan1')
    expect(badges?.subscriber['1']).toBe(art(1))
    expect(badges?.subscriber['2']).toBe(art(1))
    expect(badges?.subscriber['3']).toBe(art(3))
    expect(badges?.subscriber['48']).toBe(art(3))
  })

  it('routes level badges through the cookie-free image scheme and refuses other hosts', () => {
    expect(kick.kickBadgeImage('https://ext.cdn.kick.com/chat/badges/level-12.png')).toBe(
      'ksimg://localhost/kick/badge/level-12.png',
    )
    expect(kick.kickBadgeImage('https://content.kick.com/public/chat/badges/01a19acd-2f26.png')).toBe(
      'ksimg://localhost/kick/public-badge/01a19acd-2f26.png',
    )
    expect(kick.kickBadgeImage('https://content.kick.com/chat/badges/a.png')).toBeNull()
    expect(kick.kickBadgeImage('https://elsewhere.example/chat/badges/a.png')).toBeNull()
    expect(kick.kickBadgeImage('https://ext.cdn.kick.com/chat/badges/../../a.png')).toBeNull()
    expect(kick.kickBadgeImage(null)).toBeNull()
  })
})

describe('kick: videos and clips', () => {
  it('lists recordings without the running broadcast', async () => {
    host.kick = ({ route }) =>
      route === 'channel'
        ? channelRecord('chan1')
        : {
            data: [
              { id: 'live', is_live: true },
              { id: UUID, title: 'yesterday', duration: 60, viewer_count: 5, start_time: '2026-01-01T00:00:00Z' },
            ],
          }
    const videos = await kick.fetchKickVideos('kick:chan1')
    expect(videos).toHaveLength(1)
    expect(videos[0]).toMatchObject({ id: `kick:11/${UUID}`, title: 'yesterday', broadcastType: 'ARCHIVE' })
  })

  it('follows the clip cursor once and drops repeats', async () => {
    host.kick = ({ cursor }) =>
      cursor === undefined
        ? { clips: [{ id: 'clip_a' }, { id: 'clip_b' }], nextCursor: 'next' }
        : { clips: [{ id: 'clip_b' }, { id: 'clip_c' }], nextCursor: 'more' }
    const clips = await kick.fetchKickClips('kick:chan1', 'LAST_WEEK')
    expect(clips.map((c) => c.slug)).toEqual(['kick:chan1/clip_a', 'kick:chan1/clip_b', 'kick:chan1/clip_c'])
    expect(host.requests).toHaveLength(2)
    expect(host.requests[0]).toMatchObject({ route: 'clips', slug: 'chan1', period: 'week' })
  })

  it('looks up one linked clip', async () => {
    host.kick = () => ({ clip: { id: 'clip_a', title: 'hi', views: 9 } })
    expect(await kick.fetchKickClip('kick:chan1/clip_a')).toMatchObject({ title: 'hi', viewCount: 9 })
    expect(host.requests).toEqual([{ route: 'clip', id: 'clip_a' }])
    expect(await kick.fetchKickClip('not a key')).toBeNull()
    expect(host.requests).toHaveLength(1)
  })

  it('loads chat history relative to the start of the broadcast', async () => {
    const start = Date.parse('2026-01-01T00:00:00Z') / 1000
    host.kick = (r) => {
      if (r.route === 'video') return { data: { start_time: '2026-01-01T00:00:00Z' } }
      const at = new Date(Number(r.startTime) * 1000 + 1000).toISOString()
      return { data: { messages: [{ id: 'm' + String(r.startTime), created_at: at }] } }
    }
    const rows = await kick.fetchKickHistory(`kick:11/${UUID}`, 100, 2)
    expect(rows.map((r) => r.offset)).toEqual([101, 106])
    expect(host.requests.filter((r) => r.route === 'messages').map((r) => r.startTime)).toEqual([
      start + 100,
      start + 105,
    ])
  })
})

describe('kick: pinned message', () => {
  it('splits emotes out of the text', async () => {
    host.kick = () => ({
      pinned_message: {
        message: { id: 'p1', content: 'hi [emote:5:wave] all', sender: { slug: 'mod1', username: 'Mod1' } },
        pinned_by: { slug: 'mod1', username: 'Mod1' },
      },
    })
    const [pin] = await kick.fetchKickPin('kick:chan1')
    expect(pin.message!.text).toBe('hi wave all')
    expect(pin.message!.fragments.map((f) => f.emoteId)).toEqual([null, '5|kick', null])
    expect(pin.pinnedBy.displayName).toBe('Mod1')
  })

  it('is empty when nothing is pinned', async () => {
    host.kick = () => ({ pinned_message: null })
    expect(await kick.fetchKickPin('kick:chan1')).toEqual([])
  })
})

describe('channel data: streams by language', () => {
  const category = { id: '15', name: 'Game A', displayName: 'Game A', boxArtUrl: '' }

  it('passes the languages on to Kick', async () => {
    host.kick = () => ({ data: { livestreams: [] } })
    await data.fetchTopStreams('kick')
    await data.fetchTopStreams('kick', ['de', 'fil'])
    await data.fetchCategoryStreams('kick', category, ['de'])
    expect(host.requests).toEqual([
      { route: 'livestreams', limit: 30 },
      { route: 'livestreams', limit: 30, languages: ['de', 'fil'] },
      { route: 'livestreams', limit: 100, categoryId: 15, languages: ['de'] },
    ])
  })

  it('passes them on to Twitch', async () => {
    const sent: unknown[] = []
    host.gql = (body) => {
      sent.push((JSON.parse(body) as { variables: { languages?: string[] } }).variables.languages)
      return { data: { streams: { edges: [] }, game: { streams: { edges: [] } } } }
    }
    await data.fetchTopStreams('twitch', ['de'])
    await data.fetchCategoryStreams('twitch', category, ['fr'])
    expect(sent).toEqual([['DE'], ['FR']])
    expect(host.requests).toEqual([])
  })
})

describe('channel data: search', () => {
  beforeEach(() => {
    const node = { id: '1', login: 'chan1', displayName: 'Chan1', profileImageURL: '', stream: null }
    host.gql = () => ({ data: { searchUsers: { edges: [{ node }] } } })
    host.kick = () => ({ channels: [{ slug: 'chan2' }] })
  })

  it('asks the one platform it is for', async () => {
    expect(await data.searchChannels('twitch', 'chan')).toMatchObject([{ login: 'chan1' }])
    expect(host.requests).toEqual([])
    host.gql = () => {
      throw new Error('Twitch was asked')
    }
    expect(await data.searchChannels('kick', 'chan')).toMatchObject([{ login: 'kick:chan2' }])
  })

  it('sends Kick three letters only once no more follow', async () => {
    vi.useFakeTimers()
    const typing = new AbortController()
    const dropped = expect(data.searchChannels('kick', 'cha', typing.signal)).rejects.toThrow()
    typing.abort()
    await vi.runAllTimersAsync()
    await dropped
    expect(host.requests).toEqual([])

    const found = data.searchChannels('kick', 'cha')
    await vi.runAllTimersAsync()
    expect(await found).toHaveLength(1)
  })
})
