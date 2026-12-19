// Pins the reconnect contract: the session retries FOREVER at the 30 s cap (a
// fixed budget of attempts would leave the pane frozen after a longer outage),
// the status tells "connecting" from "lost, retrying" so the pane can say
// which, and the window 'online' event reconnects at once. Noticing that an
// open connection went silent is the host's part (net/twitch_chat.rs).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('./emotes', async (importOriginal) => {
  const orig = await importOriginal<typeof import('./emotes')>()
  return {
    ...orig,
    loadChannelEmotes: vi.fn(async () => ({ emotes: [], allFailed: false })),
    loadGlobalEmotes: vi.fn(async () => ({ emotes: [], allFailed: false })),
  }
})

vi.mock('@tauri-apps/api/core', async () => (await import('./chat-host-stub')).core)

import { closed, connections, latest } from './chat-host-stub'
import { ChatSession } from './chat-session.svelte'

const DELAYS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000, 30_000, 30_000]

const settle = () => vi.advanceTimersByTimeAsync(0)

describe('ChatSession reconnect', () => {
  let s: ChatSession

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    connections.length = 0
    closed.length = 0
    s = new ChatSession('chan1')
    s.start()
    await settle()
  })
  afterEach(() => {
    s.dispose()
    vi.useRealTimers()
  })

  it('retries forever at the 30 s cap, reporting lost after ~3 minutes', async () => {
    expect(s.status).toBe('connecting')
    for (let attempt = 1; attempt <= 14; attempt++) {
      latest().fail()
      expect(s.status, `attempt ${attempt}`).toBe(attempt >= 10 ? 'disconnected' : 'connecting')
      await vi.advanceTimersByTimeAsync(DELAYS[Math.min(attempt, DELAYS.length) - 1]! + 1)
    }
    expect(connections).toHaveLength(15) // one for every retry

    latest().open()
    expect(s.status).toBe('connected')
  })

  it('the online event short-circuits a pending backoff', async () => {
    latest().fail() // 1 s backoff now pending
    expect(s.status).toBe('connecting')
    window.dispatchEvent(new Event('online'))
    await settle()
    expect(connections).toHaveLength(2)
    latest().open()
    expect(s.status).toBe('connected')

    // The superseded backoff timer is gone: waiting out the old delay must
    // not open another connection behind the healthy one.
    await vi.advanceTimersByTimeAsync(5_000)
    expect(connections).toHaveLength(2)
  })

  it('the online event replaces a connection that looks open', async () => {
    const old = latest()
    old.open()
    window.dispatchEvent(new Event('online'))
    await settle()
    expect(closed).toHaveLength(1)
    expect(connections).toHaveLength(2)
    expect(s.status).toBe('connecting')

    latest().open()
    old.fail() // what still comes from the old one means nothing
    expect(s.status).toBe('connected')
  })

  it('the online event leaves an attempt under way alone', async () => {
    window.dispatchEvent(new Event('online'))
    await settle()
    expect(connections).toHaveLength(1)
  })

  it('an idle session (socket closed for a VOD takeover) stays down on online', async () => {
    latest().open()
    s.closeSocket()
    expect(s.status).toBe('idle')

    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(s.status).toBe('idle')
    expect(connections).toHaveLength(1)
  })
})
