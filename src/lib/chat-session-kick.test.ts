import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/* ChatSession on a Kick channel: the host holds the connection and passes its
 * events through a Tauri channel. */

interface Frame {
  type: string
  name?: string
  data?: string
  error?: string
  refused?: string[]
}
const host = vi.hoisted(() => ({
  opened: [] as {
    session: number
    clientId: string
    channelId: number
    chatroomId: number
    send: (f: Frame) => void
  }[],
  closed: [] as number[],
}))

vi.mock('./emotes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./emotes')>()),
  loadChannelEmotes: vi.fn(async () => ({ emotes: [], allFailed: false })),
  loadGlobalEmotes: vi.fn(async () => ({ emotes: [], allFailed: false })),
}))
vi.mock('./settings.svelte.ts', () => ({ settings: { kickEnabled: true } }))
vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {
    onmessage: ((f: Frame) => void) | null = null
  },
  invoke: async (cmd: string, args: Record<string, unknown>) => {
    if (cmd === 'kick_fetch') {
      return JSON.stringify({ id: 11, user_id: 22, slug: 'chan1', chatroom: { id: 33, followers_mode: true } })
    }
    if (cmd === 'kick_chat_open') {
      const channel = args.onFrame as { onmessage: (f: Frame) => void }
      host.opened.push({ ...(args as never as (typeof host.opened)[0]), send: (f) => channel.onmessage(f) })
      return undefined
    }
    if (cmd === 'kick_realtime_close') {
      host.closed.push(args.session as number)
      return undefined
    }
    throw new Error('unexpected invoke: ' + cmd)
  },
  convertFileSrc: (path: string, scheme: string) => `${scheme}://localhost/${path}`,
  isTauri: () => false,
}))

import { ChatSession } from './chat-session.svelte.ts'
import { resetKickState } from './kick'

const event = (name: string, body: unknown): Frame => ({ type: 'event', name, data: JSON.stringify(body) })
const message = (id: string, userId = 7) =>
  event('ChatMessageEvent', { id, content: 'hi', sender: { id: userId, username: 'User1', slug: 'user1' } })

let session: ChatSession

beforeEach(async () => {
  vi.useFakeTimers()
  resetKickState()
  host.opened.length = 0
  host.closed.length = 0
  session = new ChatSession('kick:chan1')
  session.start()
  await vi.advanceTimersByTimeAsync(0)
})

afterEach(() => {
  session.dispose()
  vi.useRealTimers()
})

describe('ChatSession on Kick', () => {
  it('connects with the chatroom number and asks for the chat modes', async () => {
    expect(host.opened).toHaveLength(1)
    expect(host.opened[0]).toMatchObject({ channelId: 11, chatroomId: 33 })
    host.opened[0].send({ type: 'open', refused: [] })
    await vi.advanceTimersByTimeAsync(0)
    expect(session.status).toBe('connected')
    expect(session.roomState?.followersOnly).toBe(0)
  })

  it('stores messages and strikes the deleted and timed-out ones', () => {
    const { send } = host.opened[0]
    send({ type: 'open', refused: [] })
    send(message('m1', 1))
    send(message('m2', 2))
    send(message('m3', 3))
    send(event('MessageDeletedEvent', { message: { id: 'm1' } }))
    send(event('UserBannedEvent', { user: { id: 2 }, duration: 5 }))
    expect(session.messages.map((m) => Boolean((m as { deleted?: unknown }).deleted))).toEqual([true, true, false])
  })

  it('shows a notice once although Kick sends it on two channels', () => {
    const { send } = host.opened[0]
    send({ type: 'open', refused: [] })
    const gift = event('GiftedSubscriptionsEvent', {
      correlation_id: 'c1',
      gifter_username: 'a',
      gifted_usernames: ['b'],
    })
    send(gift)
    send(gift)
    expect(session.messages).toHaveLength(1)
  })

  it('reconnects under a new client id after the connection ends', async () => {
    host.opened[0].send({ type: 'open', refused: [] })
    host.opened[0].send({ type: 'closed', error: 'gone' })
    expect(session.status).not.toBe('connected')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(host.opened).toHaveLength(2)
    expect(host.opened[1].clientId).not.toBe(host.opened[0].clientId)
  })

  it('closes the connection on dispose and ignores what still arrives', () => {
    const { send, session: id } = host.opened[0]
    send({ type: 'open', refused: [] })
    session.dispose()
    expect(host.closed).toEqual([id])
    send(message('late'))
    expect(session.messages).toHaveLength(0)
  })
})
