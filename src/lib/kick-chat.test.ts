import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

/* Translation of Kick's chat events into the app's own (src/lib/kick-chat.ts). */

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async () => {
    throw new Error('unexpected invoke')
  },
  Channel: class {},
  convertFileSrc: (path: string, scheme: string) => `${scheme}://localhost/${path}`,
  isTauri: () => false,
}))

import { kickRoomState, parseKickEvent, parseKickMessage } from './kick-chat'
import type { RawKickMessage } from './kick'

const base: RawKickMessage = {
  id: 'm1',
  content: 'hello',
  type: 'message',
  created_at: '2026-01-01T00:00:00Z',
  sender: { id: 7, username: 'User_One', slug: 'user-one', identity: { color: '#FF0000', badges: [] } },
}

const withBadges = (badges: { type: string; count?: number; text?: string }[]): RawKickMessage => ({
  ...base,
  sender: { ...base.sender, identity: { color: '#FF0000', badges } },
})

describe('kick chat: messages', () => {
  it('carries name, colour, time and user id over', () => {
    expect(parseKickMessage(base, 'kick:chan1')).toMatchObject({
      id: 'm1',
      channel: 'kick:chan1',
      username: 'user-one',
      displayName: 'User_One',
      message: 'hello',
      userId: '7',
      timestamp: Date.parse('2026-01-01T00:00:00Z'),
    })
  })

  it('turns emote codes into text with matching ranges', () => {
    const pm = parseKickMessage({ ...base, content: 'a [emote:12:wave][emote:34:clap] b' }, 'kick:chan1')!
    expect(pm.message).toBe('a waveclap b')
    const named = pm.twitchEmotes.map((r) => [pm.message.slice(r.start, r.end + 1), r.id])
    expect(named).toEqual([
      ['wave', '12|kick'],
      ['clap', '34|kick'],
    ])
  })

  it('names the addressed person of a reply, from either metadata shape', () => {
    const metadata = { original_sender: { username: 'Other' } }
    for (const m of [metadata, JSON.stringify(metadata)]) {
      const pm = parseKickMessage({ ...base, type: 'reply', metadata: m, content: '[emote:1:hey]' }, 'kick:chan1')!
      expect(pm.message).toBe('@Other hey')
      expect(pm.twitchEmotes).toEqual([{ start: 7, end: 9, id: '1|kick' }])
    }
    expect(parseKickMessage({ ...base, type: 'reply', metadata: '{broken' }, 'kick:chan1')!.message).toBe('hello')
  })

  it('ignores messages without an id or a sender', () => {
    expect(parseKickMessage({ ...base, id: undefined }, 'kick:chan1')).toBeNull()
    expect(parseKickMessage({ ...base, sender: null }, 'kick:chan1')).toBeNull()
  })
})

describe('kick chat: badges', () => {
  const artOf = (type: string, count?: number) =>
    parseKickMessage(withBadges([{ type, count }]), 'kick:chan1')!.badges.map((b) => b.art)

  it('names the drawing of every standard kind and drops the others', () => {
    const kinds = ['broadcaster', 'moderator', 'vip', 'og', 'founder', 'subscriber', 'verified', 'staff', 'sidekick']
    for (const kind of [...kinds, 'bot']) expect(artOf(kind)).toEqual([kind])
    expect(artOf('something-new')).toEqual([])
  })

  it('picks the gifter badge by the number of gifts', () => {
    expect(artOf('sub_gifter', 1)).toEqual(['sub_gifter-1'])
    expect(artOf('sub_gifter', 27)).toEqual(['sub_gifter-25'])
    expect(artOf('sub_gifter', 99999)).toEqual(['sub_gifter-5000'])
  })

  it('names only drawings the host looks for', () => {
    const host = readFileSync('src-tauri/src/net/kick_badges.rs', 'utf8')
    const list = (name: string) => new RegExp(`const ${name}: [^=]*= \\[([^;]*)\\];`).exec(host)![1]
    const kinds = [...list('BADGES').matchAll(/, "(\w+)"\)/g)].map((m) => m[1])
    const tiers = list('GIFT_TIERS').match(/\d+/g)!.map(Number)
    for (const kind of kinds) expect(artOf(kind)).toEqual([kind])
    const named = new Set(Array.from({ length: 5000 }, (_, i) => artOf('sub_gifter', i + 1)[0]))
    expect([...named]).toEqual(tiers.map((n) => `sub_gifter-${n}`))
  })
})

describe('kick chat: events', () => {
  const parse = (name: string, body: unknown) => parseKickEvent(name, JSON.stringify(body), 'kick:chan1')

  it('reads deletions, timeouts, bans and a cleared chat', () => {
    expect(parse('MessageDeletedEvent', { message: { id: 'm1' } })).toEqual({ type: 'deleted', messageId: 'm1' })
    // Kick counts timeouts in minutes.
    expect(parse('UserBannedEvent', { user: { id: 7 }, permanent: false, duration: 10 })).toEqual({
      type: 'banned',
      userId: '7',
      seconds: 600,
    })
    expect(parse('UserBannedEvent', { user: { id: 7 }, permanent: true })).toMatchObject({ seconds: null })
    expect(parse('ChatroomClearEvent', {})).toEqual({ type: 'cleared' })
  })

  it('maps subscriptions, gifts and hosts onto the notice groups', () => {
    const msgId = (name: string, body: unknown) => {
      const ev = parse(name, body)
      return ev?.type === 'notice' ? ev.notice.msgId : null
    }
    expect(msgId('SubscriptionEvent', { username: 'a', months: 1 })).toBe('sub')
    expect(msgId('SubscriptionEvent', { username: 'a', months: 4 })).toBe('resub')
    expect(msgId('GiftedSubscriptionsEvent', { gifter_username: 'a', gifted_usernames: ['b'] })).toBe('subgift')
    expect(msgId('GiftedSubscriptionsEvent', { gifter_username: 'a', gifted_usernames: ['b', 'c'] })).toBe(
      'submysterygift',
    )
    expect(msgId('StreamHostEvent', { host_username: 'a', number_viewers: 5 })).toBe('raid')
    expect(msgId('KicksGifted', { sender: { username: 'a' }, gift: { name: 'Gift', amount: 5 } })).toBe('kicksgifted')
  })

  it('returns null for junk and for events it does not know', () => {
    expect(parseKickEvent('ChatMessageEvent', '{broken', 'kick:chan1')).toBeNull()
    expect(parseKickEvent('ChatMessageEvent', 'null', 'kick:chan1')).toBeNull()
    expect(parse('PollUpdateEvent', {})).toBeNull()
  })

  it('reads chat modes from both shapes and leaves absent ones alone', () => {
    expect(kickRoomState({ slow_mode: true, message_interval: 5, followers_mode: false }, 'kick:chan1')).toMatchObject({
      slow: 5,
      followersOnly: -1,
      subsOnly: null,
      emoteOnly: null,
    })
    expect(
      kickRoomState(
        {
          slow_mode: { enabled: false, message_interval: 5 },
          followers_mode: { enabled: true, min_duration: 10 },
          subscribers_mode: { enabled: true },
        },
        'kick:chan1',
      ),
    ).toMatchObject({ slow: 0, followersOnly: 10, subsOnly: true })
  })
})
