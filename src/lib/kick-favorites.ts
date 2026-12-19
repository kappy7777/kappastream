/*
 * Keeps the status of Kick favorites current. Kick has no route for several
 * channels at once, so each is looked up once and from then on the realtime
 * server says what changed (kick-live.ts). A list too long for that to be quick
 * is compared with the most watched live channels first. What is left for
 * polling:
 *  - viewer counts of live channels, ten per request
 *  - channels without a connection, on the Twitch cadence
 *  - a rare second look at everything, should an event have been lost
 */

import type { ChannelStatus } from './gql'
import { fetchKickLivePage, fetchKickStatuses, fetchKickViewers, liveThumbnail, type KickStatus } from './kick'
import { KickLive, type KickLiveEvent } from './kick-live'

/** Kick answers 429 from about 100 requests a minute on, whatever they are for;
 *  the rest is left to chat, browsing and joining. */
const REQUESTS_PER_MINUTE = 60
/** Pages of 100 live channels to search a long list's favorites in. They reach
 *  down to about 40 viewers. */
const LIVE_PAGES = 20
const MINUTE_MS = 60_000
const RECHECK_MS = 30 * MINUTE_MS

// Every change is reported twice, and a quick restart as "offline" and "live"
// in one go. The last word counts.
const SETTLE_MS = 2_000
// Lookups keep returning the old state for up to seven seconds after an event.
// Until LOOKUP_LAG_MS has passed, the event is right and the lookup is not.
const LOOKUP_LAG_MS = 15_000

interface Channel {
  /** As last shown; null before the first answer. */
  status: KickStatus | null
  /** When the last request whose answer counted was sent. */
  checkedAt: number | null
  /** Known from the live list only, which lacks what viewer counts need. */
  listed: boolean
  /** Already searched among the most watched live channels. */
  searched: boolean
  /** The latest event, until a lookup has confirmed it. */
  event: { live: boolean; at: number } | null
  /** The latest "live" event. */
  started: { livestreamId: number | null; at: number } | null
  settling: { event: KickLiveEvent; timer: ReturnType<typeof setTimeout> } | null
}

export interface KickFavoritesHooks {
  /** The Kick favorites to keep current; none while Kick is off. */
  names: () => string[]
  apply: (statuses: ChannelStatus[]) => void
  /** Whether lookups have kept failing. */
  onunreachable: (unreachable: boolean) => void
}

export class KickFavorites {
  private channels = new Map<string, Channel>()
  private readonly live = new KickLive((id, event) => this.onEvent(id, event))
  private running = false
  /** Asked for while running. */
  private again: 'all' | 'urgent' | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  /** When the requests of the last minute were sent. */
  private sent: number[] = []
  /** Looked up on the user's behalf: ahead of all others, limit or not. */
  private asked = new Set<string>()
  /** Failed since the last refresh; they wait for the next one. */
  private failed = new Set<string>()
  private failures = 0

  constructor(private readonly hooks: KickFavoritesHooks) {}

  /** The regular refresh. */
  refresh(): void {
    this.failed.clear()
    void this.run(true)
  }

  /** Look one channel up now. */
  lookUp(name: string): void {
    this.failed.delete(name)
    this.asked.add(name)
    void this.run(false)
  }

  /** Forget everything and disconnect. */
  reset(): void {
    this.live.close()
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    for (const name of [...this.channels.keys()]) this.forget(name)
    this.failed.clear()
    this.asked.clear()
    this.failures = 0
    this.hooks.onunreachable(false)
  }

  dispose(): void {
    this.reset()
    this.live.dispose()
  }

  private forget(name: string): void {
    const channel = this.channels.get(name)
    if (channel?.settling) clearTimeout(channel.settling.timer)
    this.channels.delete(name)
  }

  /** Follow the favorites list. */
  private sync(): void {
    const names = new Set(this.hooks.names())
    for (const name of [...this.channels.keys()]) if (!names.has(name)) this.forget(name)
    for (const name of names) {
      if (!this.channels.has(name)) {
        this.channels.set(name, {
          status: null,
          checkedAt: null,
          listed: false,
          searched: false,
          event: null,
          started: null,
          settling: null,
        })
      }
    }
  }

  private async run(all: boolean): Promise<void> {
    if (this.running) {
      this.again = all ? 'all' : (this.again ?? 'urgent')
      return
    }
    this.sync()
    this.running = true
    try {
      if (all) await this.searchLive()
      await this.lookUpDue(all)
    } finally {
      this.running = false
    }
    this.sync()
    this.live.watch([...this.channels.values()].flatMap((c) => channelId(c) ?? []))
    const again = this.again
    this.again = null
    if (again) void this.run(again === 'all')
    else this.plan()
  }

  /** Find the live ones of many unknown channels without asking for each. */
  private async searchLive(): Promise<void> {
    const unknown = [...this.channels.values()].filter((c) => c.checkedAt === null && !c.searched)
    if (unknown.length <= REQUESTS_PER_MINUTE) return
    for (const channel of unknown) channel.searched = true
    let after: string | undefined
    for (let page = 0; page < LIVE_PAGES; page++) {
      const sentAt = Date.now()
      this.sent.push(sentAt)
      let found: Awaited<ReturnType<typeof fetchKickLivePage>>
      try {
        found = await fetchKickLivePage(after)
      } catch {
        return // the lookups find them too
      }
      this.sync()
      const news: KickStatus[] = []
      for (const status of found.statuses) {
        const channel = this.channels.get(status.login)
        if (!channel || channel.checkedAt !== null) continue
        channel.checkedAt = sentAt
        channel.listed = true
        channel.status = status
        news.push(status)
      }
      if (news.length > 0) this.hooks.apply(news)
      if (found.next === null || this.channels.size === 0) return
      after = found.next
    }
  }

  private async lookUpDue(all: boolean): Promise<void> {
    const now = Date.now()
    const asked = [...this.asked].filter((name) => this.channels.has(name))
    this.asked.clear()
    const due = [...this.channels]
      .filter(([name, c]) => !this.failed.has(name) && !asked.includes(name) && this.isDue(c, now, all))
      // Events first, then the ones never seen, then the longest-waiting.
      .sort(([, a], [, b]) => rank(a) - rank(b))
      .map(([name]) => name)
    const batch = [...asked, ...due.slice(0, Math.max(0, this.allowance(now) - asked.length))]
    if (batch.length > 0) await this.lookUpAll(batch, now)
    else if (all) this.note(true)
    if (all) await this.refreshViewers(batch)
  }

  private async lookUpAll(names: string[], sentAt: number): Promise<void> {
    this.sent.push(...names.map(() => sentAt))
    let answers: KickStatus[] = []
    try {
      answers = await fetchKickStatuses(names, undefined, { fresh: true })
    } catch {
      /* every channel keeps its last-known status */
    }
    // Removed or turned off meanwhile: the answer is no longer wanted.
    this.sync()
    const answered = new Set(answers.map((a) => a.login))
    for (const name of names) if (!answered.has(name)) this.failed.add(name)
    if (this.channels.size > 0) this.note(answers.length === names.length)

    const news: KickStatus[] = []
    for (const answer of answers) {
      const channel = this.channels.get(answer.login)
      if (!channel || channel.settling) continue
      const { event } = channel
      if (event && event.live !== answer.live && sentAt < event.at + LOOKUP_LAG_MS) continue
      channel.event = null
      channel.listed = false
      channel.checkedAt = sentAt
      channel.status = answer
      news.push(answer)
    }
    if (news.length > 0) this.hooks.apply(news)
  }

  /** Viewers of the live channels that were not just looked up. */
  private async refreshViewers(except: string[]): Promise<void> {
    const byStream = new Map<number, string>()
    for (const [name, { status }] of this.channels) {
      if (status?.live && status.livestreamId !== null && !except.includes(name)) {
        byStream.set(status.livestreamId, name)
      }
    }
    if (byStream.size === 0) return
    let viewers: Map<number, number>
    try {
      viewers = await fetchKickViewers([...byStream.keys()])
    } catch {
      return
    }
    this.sync()
    const news: KickStatus[] = []
    for (const [stream, count] of viewers) {
      const channel = this.channels.get(byStream.get(stream) ?? '')
      // It may have ended or restarted meanwhile.
      if (!channel?.status?.live || channel.status.livestreamId !== stream) continue
      channel.status = { ...channel.status, viewersCount: count }
      news.push(channel.status)
    }
    if (news.length > 0) this.hooks.apply(news)
  }

  private onEvent(id: number, event: KickLiveEvent): void {
    this.sync()
    const found = [...this.channels].find(([, c]) => channelId(c) === id)
    if (!found) return
    const [name, channel] = found
    if (event.type === 'updated') {
      if (!channel.status?.live || channel.settling) return
      channel.status = { ...channel.status, title: event.title, game: event.game }
      this.hooks.apply([channel.status])
      return
    }
    if (event.type === 'live') channel.started = { livestreamId: event.livestreamId, at: Date.now() }
    else if (endsAnOlderBroadcast(event.livestreamId, channel)) return
    if (channel.settling) {
      channel.settling.event = event
      return
    }
    channel.settling = { event, timer: setTimeout(() => this.settle(name), SETTLE_MS) }
  }

  private settle(name: string): void {
    this.sync()
    const channel = this.channels.get(name)
    if (!channel?.settling || !channel.status) return
    const { event } = channel.settling
    channel.settling = null
    const live = event.type === 'live'
    channel.event = { live, at: Date.now() }
    const { status } = channel
    const id = channelId(channel)
    channel.status = {
      ...status,
      live,
      title: live ? event.title : '',
      // The event leaves these out. After a restart the old ones stand until
      // the lookup that follows brings the new ones.
      game: live ? status.game : '',
      viewersCount: live ? status.viewersCount : 0,
      startedAt: live ? event.startedAt : '',
      thumbnailUrl: live && id !== null ? liveThumbnail(id) : '',
      livestreamId: live ? event.livestreamId : null,
    }
    this.hooks.apply([channel.status])
    this.plan()
  }

  /** Arrange the next lookups that should not wait for the regular refresh. */
  private plan(): void {
    if (this.running) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    let at = Infinity
    for (const [name, c] of this.channels) {
      if (!this.failed.has(name)) at = Math.min(at, this.urgentAt(c) ?? Infinity)
    }
    if (at === Infinity) return
    const now = Date.now()
    if (this.allowance(now) === 0) at = Math.max(at, Math.min(...this.sent) + MINUTE_MS)
    this.timer = setTimeout(() => void this.run(false), Math.max(0, at - now))
  }

  /** When a channel needs a lookup of its own, null when it does not. */
  private urgentAt(c: Channel): number | null {
    if (c.event) return c.event.at + LOOKUP_LAG_MS
    return c.checkedAt === null || c.listed ? 0 : null
  }

  private isDue(c: Channel, now: number, all: boolean): boolean {
    if ((this.urgentAt(c) ?? Infinity) <= now) return true
    if (!all || c.checkedAt === null) return false
    const id = channelId(c)
    const since = id === null ? null : this.live.coveredSince(id)
    return since === null || c.checkedAt < since + LOOKUP_LAG_MS || now - c.checkedAt > RECHECK_MS
  }

  /** How many requests the current minute still has room for. */
  private allowance(now: number): number {
    this.sent = this.sent.filter((at) => now - at < MINUTE_MS)
    return Math.max(0, REQUESTS_PER_MINUTE - this.sent.length)
  }

  // As for Twitch, a single lost refresh stays quiet.
  private note(ok: boolean): void {
    this.failures = ok ? 0 : this.failures + 1
    this.hooks.onunreachable(this.failures >= 2)
  }
}

/** The end of the broadcast before this one can be reported after its start. */
function endsAnOlderBroadcast(ended: number | null, { started }: Channel): boolean {
  if (ended === null || started === null || Date.now() - started.at > LOOKUP_LAG_MS) return false
  return ended !== started.livestreamId
}

function channelId(c: Channel): number | null {
  return Number(c.status?.userId) || null
}

function rank(c: Channel): number {
  return c.event ? -1 : (c.checkedAt ?? 0)
}
