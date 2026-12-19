import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

/*
 * Unit tests for the pinned-chat controller + pure helpers
 * (src/lib/pinned-chat.svelte.ts). The GQL fetch, the toggle, the login→id
 * fallback and the clock are all injected deps, so these tests never touch
 * the network, Tauri, or the settings singleton.
 *
 * Core rules under test (mirroring the feature contract):
 *   - toggle OFF ⇒ NO query is issued at all (not fetched-and-hidden);
 *   - toggle ON  ⇒ exactly ONE request per poll cycle for the ACTIVE
 *     channel only;
 *   - dismissal is keyed to the PIN id and persists; a NEW pin id still
 *     appears;
 *   - a failed login→id resolution is retried at most once per retry TTL
 *     window, never per poll, and a success is memoized for the run;
 *   - an endsAt that lapses between polls hides the pin locally;
 *   - unknown `type` values are kept and render generically (never dropped);
 *   - empty is a success and a transport failure degrades to no pin without
 *     throwing into the chat path;
 *   - the render path contains no raw-HTML injection.
 */

import { PinnedChatStore, toDisplayPin, isPinExpired, type PinnedChatPin } from './pinned-chat.svelte'
import { defaultNameColor } from './name-color'
import type { PinnedChatMessageData } from './gql'

function fixturePin(over: Partial<PinnedChatMessageData> = {}): PinnedChatMessageData {
  return {
    pinId: 'pin-1',
    messageId: 'msg-1', // deliberately distinct from the pin id
    type: 'MOD',
    startsAt: '2020-01-01T12:00:21Z',
    updatedAt: '2020-01-01T12:00:23Z',
    endsAt: '',
    pinnedBy: { login: 'pinmod1', displayName: 'Pinmod1' },
    message: {
      sentAt: '2020-01-01T12:00:18Z',
      text: 'check this https://bit.ly/x',
      fragments: [{ text: 'check this https://bit.ly/x', emoteId: null }],
      sender: { login: 'chatbot1', displayName: 'Chatbot1', chatColor: '#9146FF', badges: [] },
    },
    ...over,
  }
}

interface Harness {
  store: PinnedChatStore
  fetch: ReturnType<typeof vi.fn>
  resolveUserId: ReturnType<typeof vi.fn>
  setEnabled(v: boolean): void
  advance(ms: number): void
}

// Build a store with spy deps + a controlled clock. `now` is a plain holder
// the deps' now() closes over, so tests can move time deterministically.
function makeHarness(initial: PinnedChatMessageData[][] = []): Harness {
  let enabled = true
  let now = 1_000_000
  const queue = [...initial]
  const fetch = vi.fn(async () => queue.shift() ?? [])
  const resolveUserId = vi.fn(async () => '999')
  const store = new PinnedChatStore({
    fetch: fetch as unknown as (id: string) => Promise<PinnedChatMessageData[]>,
    enabled: () => enabled,
    resolveUserId: resolveUserId as unknown as (login: string) => Promise<string | null>,
    now: () => now,
    intervalMs: 150_000,
    userIdRetryMs: 300_000,
  })
  return {
    store,
    fetch,
    resolveUserId,
    setEnabled(v: boolean) {
      enabled = v
    },
    advance(ms: number) {
      now += ms
    },
  }
}

/** Let the void-refresh() chain settle (fetch + assignment microtasks). */
async function flush(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0))
  await new Promise((r) => setTimeout(r, 0))
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('pinned chat: fetch gating', () => {
  it('issues NO query while the toggle is off (not fetched-and-hidden)', async () => {
    const h = makeHarness()
    h.setEnabled(false)
    h.store.setTarget('chan9', '100000001')
    h.store.tick()
    h.store.tick()
    await flush()
    expect(h.fetch).not.toHaveBeenCalled()
    expect(h.store.visiblePin).toBeNull()
  })

  it('hides an already-shown pin the moment the toggle turns off', async () => {
    const h = makeHarness([[fixturePin()]])
    h.store.setTarget('chan9', '100000001')
    await flush()
    expect(h.store.visiblePin).not.toBeNull()
    h.setEnabled(false)
    h.store.tick()
    await flush()
    expect(h.store.visiblePin).toBeNull()
    expect(h.fetch).toHaveBeenCalledTimes(1) // no extra request to hide it
  })

  it('issues exactly one request per poll cycle for the active channel only', async () => {
    const h = makeHarness([[fixturePin()]])
    h.store.setTarget('chan9', '100000001')
    await flush()
    expect(h.fetch).toHaveBeenCalledTimes(1)
    expect(h.fetch).toHaveBeenCalledWith('100000001', 'chan9')

    // Extra notify() bursts within the same cycle window stay at one request.
    h.store.tick()
    h.store.tick()
    h.store.tick()
    await flush()
    expect(h.fetch).toHaveBeenCalledTimes(1)

    // Past the cycle length the next tick fetches again.
    h.advance(150_001)
    h.store.tick()
    await flush()
    expect(h.fetch).toHaveBeenCalledTimes(2)
  })

  it('a channel switch bypasses the throttle (returning to a channel re-fetches)', async () => {
    const h = makeHarness([[fixturePin()]])
    h.store.setTarget('chan9', '1')
    await flush()
    h.store.setTarget(null, null)
    h.store.setTarget('chan9', '1')
    await flush()
    expect(h.fetch).toHaveBeenCalledTimes(2)
  })

  it('switching to a failing channel shows NO pin from the previous channel', async () => {
    // A shows a pin → setTarget(B) with B's fetch failing: A's banner must
    // not linger (it used to stay until the next good poll — 150 s single
    // view, longer in multi-view through the id-resolution retry window).
    const h = makeHarness([[fixturePin()]])
    h.store.setTarget('chana', '1')
    await flush()
    expect(h.store.visiblePin).not.toBeNull()
    h.fetch.mockRejectedValue(new Error('HTTP 503'))
    h.store.setTarget('chanb', '2')
    await flush()
    expect(h.store.visiblePin).toBeNull()
  })

  it('a channel switch during an in-flight fetch re-fetches for the new target', async () => {
    // The switch returns early on inFlight; when the stale pass settles, its
    // result is dropped AND the current target is finally fetched — the old
    // code never re-ran, leaving the new channel pinless until the next tick.
    let releaseA: (() => void) | null = null
    const h = makeHarness()
    h.fetch.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseA = () => resolve([fixturePin({ pinId: 'pin-a' })])
        }),
    )
    h.store.setTarget('chana', '1')
    await flush()
    expect(h.fetch).toHaveBeenCalledTimes(1)

    h.store.setTarget('chanb', '2') // returns early (inFlight)
    await flush()
    expect(h.fetch).toHaveBeenCalledTimes(1)

    releaseA!() // A settles — superseded, dropped
    await flush()
    await flush()
    // B was fetched as soon as A settled (its own promise stays pending in
    // this test — only the re-fetch matters).
    expect(h.fetch).toHaveBeenCalledTimes(2)
    expect(h.fetch).toHaveBeenLastCalledWith('2', 'chanb')
    expect(h.store.pins).toEqual([]) // A's result never landed
  })

  it('falls back to one memoized login→id resolution for callers without a userId', async () => {
    const h = makeHarness([[fixturePin()]])
    h.resolveUserId.mockClear()
    h.store.setTarget('chan10', null) // multi-view path: no status batch
    await flush()
    expect(h.resolveUserId).toHaveBeenCalledTimes(1)
    expect(h.fetch).toHaveBeenCalledWith('999', 'chan10')

    // Next cycle + a channel round-trip reuse the memo — never re-resolve.
    h.advance(150_001)
    h.store.tick()
    h.store.setTarget(null, null)
    h.store.setTarget('chan10', null)
    await flush()
    expect(h.resolveUserId).toHaveBeenCalledTimes(1)
    expect(h.fetch).toHaveBeenCalledTimes(2)
  })

  it('a failed login→id resolution is retried only after the retry TTL, then sticks', async () => {
    const h = makeHarness([[fixturePin()]])
    h.resolveUserId.mockResolvedValueOnce(null) // first attempt: transient blip
    h.store.setTarget('chan10', null)
    await flush()
    expect(h.resolveUserId).toHaveBeenCalledTimes(1)
    expect(h.fetch).not.toHaveBeenCalled() // no id resolved → no pin fetch

    // Within the TTL the failure stays memoized — ticks do not re-resolve.
    h.advance(150_001)
    h.store.tick()
    await flush()
    expect(h.resolveUserId).toHaveBeenCalledTimes(1)

    // Past the TTL the next tick retries once; the success fetches the pin
    // and is then memoized for the rest of the run.
    h.advance(300_001)
    h.store.tick()
    await flush()
    expect(h.resolveUserId).toHaveBeenCalledTimes(2)
    expect(h.fetch).toHaveBeenCalledWith('999', 'chan10')
    expect(h.store.visiblePin).not.toBeNull()

    h.advance(300_001)
    h.store.tick()
    await flush()
    expect(h.resolveUserId).toHaveBeenCalledTimes(2) // success never re-resolves
  })
})

describe('pinned chat: response handling', () => {
  it('an empty pin list is a success, not an error', async () => {
    const h = makeHarness([[]])
    h.store.setTarget('chan', '1')
    await flush()
    expect(h.store.pins).toEqual([])
    expect(h.store.visiblePin).toBeNull()
  })

  it('a poll that returns an empty list UN-PINS (a removed pin stops showing)', async () => {
    // The moderator un-pinned (or the pin expired server-side): the next
    // poll's empty list must clear the banner. A store that ignored empty
    // responses would keep the stale pin on screen indefinitely.
    const h = makeHarness([[fixturePin()], []])
    h.store.setTarget('chan', '1')
    await flush()
    expect(h.store.visiblePin).not.toBeNull()

    h.advance(150_001)
    h.store.tick()
    await flush()
    expect(h.store.pins).toEqual([])
    expect(h.store.visiblePin).toBeNull()
  })

  it('a transport failure degrades to no pin without breaking chat', async () => {
    const h = makeHarness([])
    h.fetch.mockRejectedValue(new Error('HTTP 503'))
    h.store.setTarget('chan', '1')
    await expect(flush()).resolves.toBeUndefined()
    expect(h.store.pins).toEqual([])

    // And it never wipes a pin that was already shown (last-known survives).
    h.fetch.mockResolvedValue([fixturePin()])
    h.advance(150_001)
    h.store.tick()
    await flush()
    expect(h.store.visiblePin).not.toBeNull()
    h.fetch.mockRejectedValue(new Error('HTTP 503'))
    h.advance(150_001)
    h.store.tick()
    await expect(flush()).resolves.toBeUndefined()
    expect(h.store.visiblePin).not.toBeNull()
  })

  it('keeps unknown `type` values (generic rendering, never dropped)', async () => {
    const h = makeHarness([[fixturePin({ type: 'SOME_FUTURE_PAID_TYPE' })]])
    h.store.setTarget('chan', '1')
    await flush()
    const pin = h.store.visiblePin
    expect(pin).not.toBeNull()
    expect(pin!.type).toBe('SOME_FUTURE_PAID_TYPE')
  })
})

describe('pinned chat: expiry between polls', () => {
  it('hides a pin the moment its endsAt passes, without a new fetch', async () => {
    // endsAt is relative to the injected clock (now starts at 1_000_000).
    const endsAt = new Date(1_000_000 + 5 * 60_000).toISOString()
    const h = makeHarness([[fixturePin({ endsAt })]])
    h.store.setTarget('chan', '1')
    await flush()
    const pin = h.store.visiblePin
    expect(pin).not.toBeNull()
    expect(isPinExpired(pin!, h.store.nowMs)).toBe(false)

    // Clock passes endsAt → the visible pin vanishes with no new request.
    const before = h.fetch.mock.calls.length
    h.advance(10 * 60 * 1000)
    h.store.refreshNow()
    expect(h.store.visiblePin).toBeNull()
    expect(h.fetch.mock.calls.length).toBe(before)
  })

  it('a null endsAt (no expiry) never hides the pin', async () => {
    const h = makeHarness([[fixturePin({ endsAt: '' })]])
    h.store.setTarget('chan', '1')
    await flush()
    h.advance(365 * 24 * 60 * 60 * 1000)
    h.store.refreshNow()
    expect(h.store.visiblePin).not.toBeNull()
  })
})

describe('pinned chat: dismissal', () => {
  it('is keyed to the PIN id and survives the next poll', async () => {
    const h = makeHarness([[fixturePin({ pinId: 'pin-a', messageId: 'msg-a' })]])
    h.store.setTarget('chan', '1')
    await flush()
    expect(h.store.visiblePin?.pinId).toBe('pin-a')

    h.store.dismiss('pin-a')
    expect(h.store.visiblePin).toBeNull()

    // Same pin re-served by the next poll stays dismissed…
    h.fetch.mockResolvedValue([fixturePin({ pinId: 'pin-a', messageId: 'msg-a' })])
    h.advance(150_001)
    h.store.tick()
    await flush()
    expect(h.store.visiblePin).toBeNull()

    // …but a NEW pin id appears normally.
    h.fetch.mockResolvedValue([
      fixturePin({ pinId: 'pin-a', messageId: 'msg-a' }),
      fixturePin({ pinId: 'pin-b', messageId: 'msg-b' }),
    ])
    h.advance(150_001)
    h.store.tick()
    await flush()
    expect(h.store.visiblePin?.pinId).toBe('pin-b')
  })

  it('dismissal survives an app restart (persisted, bounded)', async () => {
    const h = makeHarness([[fixturePin({ pinId: 'pin-a' })]])
    h.store.setTarget('chan', '1')
    await flush()
    h.store.dismiss('pin-a')

    // A fresh instance (same localStorage) keeps the dismissal.
    const h2 = makeHarness([])
    expect(h2.store.isDismissed('pin-a')).toBe(true)

    // The persisted store is bounded: MAX_DISMISSED_PINS ids, oldest evicted.
    for (let i = 0; i < 25; i++) h2.store.dismiss('pin-' + i)
    expect(h2.store.isDismissed('pin-a')).toBe(false)
    expect(h2.store.isDismissed('pin-24')).toBe(true)
  })
})

describe('pinned chat: display model', () => {
  it('toDisplayPin keeps pin/message ids distinct and normalizes sender + emote offsets', () => {
    const data = fixturePin({
      pinId: 'pin-1',
      messageId: 'msg-1',
      message: {
        sentAt: '2020-01-01T12:00:18Z',
        text: 'check this Kappa https://bit.ly/x',
        fragments: [
          { text: 'check this ', emoteId: null },
          { text: 'Kappa', emoteId: '1712' },
          { text: ' https://bit.ly/x', emoteId: null },
        ],
        sender: {
          login: 'chatbot1',
          displayName: 'Chatbot1',
          chatColor: 'not-a-color',
          badges: [{ setID: 'moderator', version: '1' }],
        },
      },
    })
    const pin = toDisplayPin(data)
    expect(pin.pinId).toBe('pin-1')
    expect(pin.messageId).toBe('msg-1')
    // Invalid color -> the deterministic per-login palette default.
    expect(pin.sender.color).toBe(defaultNameColor('chatbot1'))
    expect(pin.sender.color).not.toBe('#ffffff')
    expect(pin.emoteRanges).toEqual([{ start: 11, end: 15, id: '1712' }])
    // displayBadges go through the IRC badge path (setID/version keys).
    expect(pin.badges.map((b) => b.id + '/' + b.version)).toEqual(['moderator/1'])
    expect(pin.endsAtMs).toBeNull()
    expect(pin.sentAtMs).toBe(Date.parse('2020-01-01T12:00:18Z'))
  })

  it('isPinExpired only fires for a lapsed endsAt', () => {
    const base: PinnedChatPin = {
      pinId: 'p',
      messageId: 'm',
      type: 'MOD',
      startsAtMs: null,
      endsAtMs: null,
      updatedAtMs: null,
      sentAtMs: null,
      pinnedBy: { login: 'a', displayName: 'A' },
      sender: { login: 's', displayName: 'S', color: '#ffffff' },
      badges: [],
      text: 'x',
      emoteRanges: [],
    }
    expect(isPinExpired(base, 1000)).toBe(false)
    expect(isPinExpired({ ...base, endsAtMs: 999 }, 1000)).toBe(true)
    expect(isPinExpired({ ...base, endsAtMs: 1001 }, 1000)).toBe(false)
  })
})

// The store's own refresh cadence: the favorites poll that usually drives
// tick() never fires for an EMPTY favorites list, so a target set with no
// favorites (multi-view over non-favorited channels, a favorites-less
// single view) would never see a pin update. The store keeps its own
// interval while a target is set; its internal throttle dedupes that
// against favorites-driven ticks.
describe('pinned chat: self-owned refresh interval', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  // Let the void-refresh() chain settle under fake timers (fetch + assignment
  // microtasks) without touching the interval clock.
  const settle = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(0)
  }

  it('refreshes on its own interval while a target is set (no tick() needed)', async () => {
    const h = makeHarness([[fixturePin()]])
    h.store.setTarget('chan', '1')
    await settle()
    expect(h.fetch).toHaveBeenCalledTimes(1)

    // First interval fire lands within the throttle window (the injected
    // clock has not moved) — nothing yet. Push the clock past the window so
    // the SECOND fire fetches: the interval alone drives the refresh.
    await vi.advanceTimersByTimeAsync(150_000)
    h.advance(150_001)
    await vi.advanceTimersByTimeAsync(150_000)
    await settle()
    expect(h.fetch).toHaveBeenCalledTimes(2)
  })

  it('stops the interval when the target clears', async () => {
    const h = makeHarness([[fixturePin()]])
    h.store.setTarget('chan', '1')
    await settle()
    h.store.setTarget(null, null)
    h.advance(150_001)
    await vi.advanceTimersByTimeAsync(600_000)
    await settle()
    expect(h.fetch).toHaveBeenCalledTimes(1)
  })

  it('stops the interval while the toggle is off and restarts it when on', async () => {
    const h = makeHarness([[fixturePin()]])
    h.setEnabled(false)
    h.store.setTarget('chan', '1')
    await settle()
    expect(h.fetch).not.toHaveBeenCalled()

    h.setEnabled(true)
    h.store.tick() // any driver observes the flip; refresh re-arms the timer
    await settle()
    expect(h.fetch).toHaveBeenCalledTimes(1)
    h.advance(150_001)
    await vi.advanceTimersByTimeAsync(150_000)
    await settle()
    expect(h.fetch).toHaveBeenCalledTimes(2)
  })
})

describe('pinned chat: render path hardening', () => {
  it('contains no raw-HTML sinks anywhere in src/', () => {
    // Zero Svelte `{@html` AND zero direct HTML-assignment sinks
    // (innerHTML / insertAdjacentHTML / outerHTML / document.write) is a
    // repo-wide invariant (the pin text is remote content); assert it over
    // the whole source tree so a future regression anywhere fails here, not
    // in review. Test files are skipped (this assertion's own source
    // contains the literals).
    const sinks = ['{@' + 'html', 'innerHTML', 'insertAdjacentHTML', 'outerHTML', 'document.write']
    const offenders: string[] = []
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`
        if (entry.isDirectory()) {
          // A stray vitest/vite cache (node_modules) can appear under src/
          // after an odd-cwd run; it is not source and its sourcemaps false-
          // positive the needles.
          if (entry.name === 'node_modules' || entry.name === '.vite') continue
          walk(full)
          continue
        }
        if (!/\.(svelte|ts|js)$/.test(entry.name) || entry.name.includes('.test.')) continue
        const src = readFileSync(full, 'utf8')
        for (const needle of sinks) {
          if (src.includes(needle)) offenders.push(`${full}: ${needle}`)
        }
      }
    }
    walk('src')
    expect(offenders).toEqual([])
  })
})
