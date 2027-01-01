import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

/* Kick's drawings of its standard chat badges: when they are fetched, what is
 * kept, and that messages already in the chat get them. */

const host = vi.hoisted(() => ({
  asked: [] as string[][],
  answer: (): unknown => null,
}))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args: { known: string[] }) => {
    if (cmd !== 'kick_badge_art') throw new Error('unexpected invoke: ' + cmd)
    host.asked.push([...args.known])
    return host.answer()
  },
  Channel: class {},
  convertFileSrc: (path: string, scheme: string) => `${scheme}://localhost/${path}`,
  isTauri: () => false,
}))

import ChatPane from './ChatPane.svelte'
import { resetKickState } from './kick'
import {
  KICK_BADGE_CHECK_MS,
  KICK_BADGE_RETRY_MS,
  kickBadgePicture,
  refreshKickBadges,
  resetKickBadges,
} from './kick-badges.svelte.ts'
import { parseKickMessage } from './kick-chat'
import type { ChatMessage } from './chat-session.svelte'
import { singleChatEntries } from './merged-chat'
import { settings } from './settings.svelte.ts'
import { STORAGE_KEYS } from './storage-keys'

const svg = (name: string): string => `<svg viewBox="0 0 1 1"><path id="${name}" fill="#fff"/></svg>`
const address = (name: string): string => 'data:image/svg+xml,' + encodeURIComponent(svg(name))

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2027-01-01T00:00:00Z') })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  localStorage.clear()
  settings.setKickEnabled(true)
  resetKickState()
  resetKickBadges()
  host.asked.length = 0
  host.answer = () => ({ files: ['a.js'], drawings: { vip: svg('vip'), moderator: svg('moderator') } })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  settings.setKickEnabled(false)
})

describe('kick badges: fetching', () => {
  it('asks once, then not again for a week', async () => {
    expect(kickBadgePicture('vip')).toBeNull()
    await Promise.all([refreshKickBadges(), refreshKickBadges()])
    await refreshKickBadges()
    expect(host.asked).toEqual([[]])
    expect(kickBadgePicture('vip')).toBe(address('vip'))
    expect(kickBadgePicture('og')).toBeNull()
    expect(kickBadgePicture(undefined)).toBeNull()

    vi.advanceTimersByTime(KICK_BADGE_CHECK_MS - 1)
    await refreshKickBadges()
    expect(host.asked).toHaveLength(1)
  })

  it('keeps the drawings over a restart', async () => {
    await refreshKickBadges()
    resetKickBadges()
    expect(kickBadgePicture('moderator')).toBe(address('moderator'))
    await refreshKickBadges()
    expect(host.asked).toHaveLength(1)
  })

  it('names the known files after a week and keeps everything when nothing changed', async () => {
    await refreshKickBadges()
    vi.advanceTimersByTime(KICK_BADGE_CHECK_MS)
    host.answer = () => null
    await refreshKickBadges()
    await refreshKickBadges()
    expect(host.asked).toEqual([[], ['a.js']])
    expect(kickBadgePicture('vip')).toBe(address('vip'))
  })

  it('takes new drawings over and keeps those the site no longer has', async () => {
    await refreshKickBadges()
    vi.advanceTimersByTime(KICK_BADGE_CHECK_MS)
    host.answer = () => ({ files: ['b.js'], drawings: { vip: svg('vip2') } })
    await refreshKickBadges()
    expect(kickBadgePicture('vip')).toBe(address('vip2'))
    expect(kickBadgePicture('moderator')).toBe(address('moderator'))
  })

  it('keeps what it has after a failure and tries again an hour later', async () => {
    await refreshKickBadges()
    vi.advanceTimersByTime(KICK_BADGE_CHECK_MS)
    host.answer = () => {
      throw new Error('HTTP 500')
    }
    await refreshKickBadges()
    await refreshKickBadges()
    expect(host.asked).toHaveLength(2)
    expect(kickBadgePicture('vip')).toBe(address('vip'))

    vi.advanceTimersByTime(KICK_BADGE_RETRY_MS)
    await refreshKickBadges()
    expect(host.asked).toEqual([[], ['a.js'], ['a.js']])
  })

  it('asks for nothing while Kick is off', async () => {
    settings.setKickEnabled(false)
    await refreshKickBadges()
    expect(host.asked).toEqual([])
  })

  it('does not wait for years after the clock was set back', async () => {
    await refreshKickBadges()
    vi.setSystemTime(Date.parse('2020-01-01T00:00:00Z'))
    await refreshKickBadges()
    expect(host.asked).toHaveLength(2)
  })

  it.each(['{broken', '[]', '{"v":1}', '{"v":1,"next":1,"files":[1],"drawings":{}}', '{"v":0}'])(
    'starts over from unreadable storage: %s',
    async (stored) => {
      localStorage.setItem(STORAGE_KEYS.kickBadgeCache, stored)
      resetKickBadges()
      expect(kickBadgePicture('vip')).toBeNull()
      await refreshKickBadges()
      expect(host.asked).toEqual([[]])
    },
  )
})

describe('kick badges: in the chat', () => {
  function message(badges: { type: string; count?: number }[]): ChatMessage {
    const pm = parseKickMessage(
      {
        id: 'm1',
        content: 'hello',
        type: 'message',
        created_at: '2027-01-01T00:00:00Z',
        sender: { id: 7, username: 'Someone', slug: 'someone', identity: { color: '#FF0000', badges } },
      },
      'kick:chan1',
    )!
    return {
      kind: 'message',
      id: pm.id,
      username: pm.displayName,
      login: pm.username,
      color: '#ff0000',
      raw: pm.message,
      parts: [{ type: 'text', text: pm.message }],
      badges: pm.badges,
      isAction: false,
      emoteOnly: false,
      timestamp: 0,
      bits: null,
      userId: '7',
      deleted: false,
      deletedReason: null,
      systemText: null,
      noticeMsgId: null,
    } as ChatMessage
  }

  it('shows them in messages that were there first, the channel’s own art before them', async () => {
    host.answer = () => ({ files: ['a.js'], drawings: { vip: svg('vip'), subscriber: svg('subscriber') } })
    const own = 'https://files.kick.com/channel_subscriber_badges/1/original'
    const target = document.body.appendChild(document.createElement('div'))
    const view = mount(ChatPane, {
      target,
      props: {
        entries: [
          ...singleChatEntries([message([{ type: 'vip' }, { type: 'og' }, { type: 'subscriber', count: 2 }])], null),
          ...singleChatEntries([{ ...message([{ type: 'subscriber', count: 2 }]), id: 'm2' }], {
            subscriber: { '2': own },
          }),
        ],
        placeholder: '',
        onlink: () => {},
        resetKey: 'test',
      },
    })
    const shown = (): (string | null)[] => [...target.querySelectorAll('img.badge')].map((i) => i.getAttribute('src'))
    flushSync()
    expect(shown()).toEqual(['ksimg://localhost/files.kick.com/channel_subscriber_badges/1/original'])

    await refreshKickBadges()
    flushSync()
    expect(shown()).toEqual([
      address('vip'),
      address('subscriber'),
      'ksimg://localhost/files.kick.com/channel_subscriber_badges/1/original',
    ])
    void unmount(view)
    target.remove()
  })
})
