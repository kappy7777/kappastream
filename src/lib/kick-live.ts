/*
 * Tells when Kick channels go live or offline, without asking about them: the
 * realtime server reports it for up to 128 channels per connection.
 *
 * It reports changes only. Whatever happened before a connection opened or
 * while it was down has to be looked up, so `coveredSince` says from when on
 * nothing about a channel can have been missed.
 */

import { connectKick, type KickConnection } from './kick-realtime'

export type KickLiveEvent =
  | { type: 'live'; title: string; startedAt: string; livestreamId: number | null }
  /** `livestreamId` is the broadcast that ended, when the event names it. */
  | { type: 'offline'; livestreamId: number | null }
  /** New title or category of a running broadcast. */
  | { type: 'updated'; title: string; game: string }

interface RawLiveEvent {
  livestream?: {
    id?: number
    session_title?: string | null
    created_at?: string | null
    categories?: { name?: string | null }[] | null
  } | null
}

export function parseKickLiveEvent(name: string, data: string): KickLiveEvent | null {
  let raw: RawLiveEvent | null
  try {
    raw = JSON.parse(data) as RawLiveEvent | null
  } catch {
    return null
  }
  const stream = raw?.livestream
  switch (name) {
    case 'StreamerIsLive':
      return {
        type: 'live',
        title: stream?.session_title ?? '',
        startedAt: stream?.created_at ?? '',
        livestreamId: stream?.id ?? null,
      }
    case 'StopStreamBroadcast':
      return { type: 'offline', livestreamId: stream?.id ?? null }
    case 'LivestreamUpdated':
      return stream
        ? { type: 'updated', title: stream.session_title ?? '', game: stream.categories?.[0]?.name ?? '' }
        : null
    default:
      return null
  }
}

const CHANNELS_PER_CONNECTION = 128
/** Enough for 512 favorites; the ones beyond keep being polled. */
const MAX_CONNECTIONS = 4
const RETRY_BASE_MS = 5_000
const RETRY_MAX_MS = 5 * 60_000
/** A connection that held this long was a good one: start over with the delays. */
const STABLE_MS = 60_000

/** One group of channels and the connection that reports on them. */
interface Group {
  /** What the group should cover. */
  wanted: Set<number>
  /** What the open connection does cover. */
  covered: Set<number>
  open: KickConnection | null
  openedAt: number
  /** A connection on its way, to replace `open` if there is one. */
  opening: KickConnection | null
  attempts: number
  retry: ReturnType<typeof setTimeout> | null
}

export class KickLive {
  private groups: Group[] = []
  private since = new Map<number, number>()

  constructor(private readonly onevent: (channelId: number, event: KickLiveEvent) => void) {
    if (typeof window !== 'undefined') window.addEventListener('online', this.retryNow)
  }

  /** From when on every change of this channel has arrived; null = not covered. */
  coveredSince(channelId: number): number | null {
    return this.since.get(channelId) ?? null
  }

  /** Cover exactly these channels, as far as the connections reach. */
  watch(channelIds: number[]): void {
    const wanted = new Set(channelIds)
    for (const group of [...this.groups]) {
      for (const id of group.wanted) {
        // Its place is free again. The server keeps reporting the channel
        // until the next reconnect, which costs nothing.
        if (!wanted.delete(id)) {
          group.wanted.delete(id)
          this.since.delete(id)
        }
      }
      if (group.wanted.size === 0) this.drop(group)
    }
    const rest = [...wanted]
    while (rest.length > 0) {
      let group = this.groups.find((g) => g.wanted.size < CHANNELS_PER_CONNECTION)
      if (!group) {
        if (this.groups.length >= MAX_CONNECTIONS) break
        group = {
          wanted: new Set(),
          covered: new Set(),
          open: null,
          openedAt: 0,
          opening: null,
          attempts: 0,
          retry: null,
        }
        this.groups.push(group)
      }
      for (const id of rest.splice(0, CHANNELS_PER_CONNECTION - group.wanted.size)) group.wanted.add(id)
      // A group waiting to reconnect takes the new channels along then.
      if (!group.retry) this.connect(group)
    }
  }

  close(): void {
    for (const group of [...this.groups]) this.drop(group)
  }

  dispose(): void {
    this.close()
    if (typeof window !== 'undefined') window.removeEventListener('online', this.retryNow)
  }

  private drop(group: Group): void {
    if (group.retry) clearTimeout(group.retry)
    group.open?.close()
    group.opening?.close()
    for (const id of group.covered) this.since.delete(id)
    this.groups = this.groups.filter((g) => g !== group)
  }

  /** The connection in use stays until the new one is open, so channels that
   *  are in both are covered without a gap. */
  private connect(group: Group): void {
    group.opening?.close()
    const channelIds = [...group.wanted]
    const connection = connectKick('kick_live_open', () => ({ channelIds }), {
      onopen: (refused) => {
        const now = Date.now()
        const before = group.covered
        group.open?.close()
        group.open = connection
        group.openedAt = now
        group.opening = null
        group.covered = new Set(channelIds.filter((id) => group.wanted.has(id) && !refused.includes(topicOf(id))))
        for (const id of before) if (!group.covered.has(id)) this.since.delete(id)
        for (const id of group.covered) if (!this.since.has(id)) this.since.set(id, now)
      },
      onevent: (name, data, topic) => {
        const id = Number(topic.slice(TOPIC_PREFIX.length))
        // Until the new connection has taken over, the old one reports.
        if (group.open !== connection || !group.wanted.has(id)) return
        const event = parseKickLiveEvent(name, data)
        if (event) this.onevent(id, event)
      },
      onclose: () => {
        if (group.open === connection) {
          group.open = null
          for (const id of group.covered) this.since.delete(id)
          group.covered = new Set()
          if (Date.now() - group.openedAt >= STABLE_MS) group.attempts = 0
          // Its replacement is already on the way.
          if (group.opening) return
        } else if (group.opening === connection) {
          group.opening = null
        } else return
        const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** group.attempts++)
        if (group.retry) clearTimeout(group.retry)
        group.retry = setTimeout(() => {
          group.retry = null
          this.connect(group)
        }, delay)
      },
    })
    group.opening = connection
  }

  private readonly retryNow = (): void => {
    for (const group of this.groups) {
      if (!group.retry) continue
      clearTimeout(group.retry)
      group.retry = null
      group.attempts = 0
      this.connect(group)
    }
  }
}

const TOPIC_PREFIX = 'channel.'
const topicOf = (channelId: number): string => TOPIC_PREFIX + channelId
