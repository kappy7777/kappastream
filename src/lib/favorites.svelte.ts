import { isTauri } from '@tauri-apps/api/core'
import { SvelteSet } from 'svelte/reactivity'
import { settings } from './settings.svelte.ts'
import { notifications } from './notifications.svelte.ts'
import { fetchChannelStatuses as fetchStatuses } from './channel-data'
import { fetchKickStatuses } from './kick'
import {
  CHANNEL_ID_RE,
  fetchChannelStatuses,
  fetchCollaborators,
  GQL_REFRESH_INTERVAL_MS,
  type ChannelStatus,
  type Collaborator,
} from './gql'
import { t } from './i18n/index.svelte'
import { STORAGE_KEYS } from './storage-keys'
import { channelLabel, isValidChannelName, normalizeChannelName, platformOf } from './channel-name'

export interface FavoriteEntry {
  name: string
  addedAt: number
  order: number
}

export type LiveStatus =
  | { state: 'unknown' }
  | {
      state: 'live'
      title: string
      viewers: number
      uptime: string
      // Stream start as epoch ms — the live-uptime display source (see
      // formatUptimeElapsed above).
      startedAt?: number
      game: string
      avatarUrl: string
      // The stream's preview image (optional so hand-built literals stay
      // valid): a template, sized by previewImage() in lib/preview-image.ts.
      thumbnailUrl?: string
      // Stream Together / costream (optional so hand-built literals — e.g.
      // tests — stay valid). collabViewers non-null = in a shared session
      // (combined viewership).
      collabViewers?: number | null
      collabOthers?: number
      collabAvatar?: string
      // Numeric Twitch user ID — the key the collaboration roster query
      // (channel(id:)) needs.
      userId?: string
      // Channel follower count, refreshed with the 150s favorites batch.
      followers?: number | null
      // OTHER channels in the same Stream Together / costream session, from
      // the per-poll collaboration roster fetch (real logins + avatars for
      // EVERY session member, favorited or not — see fetchSessionRosters).
      collabMembers?: CollabMemberInfo[]
    }
  | { state: 'offline'; avatarUrl: string }
  | { state: 'error'; message: string }

export interface FavoriteStatus {
  name: string
  status: LiveStatus
  lastFetched: number | null
  lastError: string | null
  updateDelayed: boolean
}

export const MAX_FAVORITES = 1000

// Favorites resolve from ONE source: Twitch's anonymous GQL endpoint, polled as
// batched `users(logins:)` requests per refresh — ceil(N/100) sequential chunks
// (see gql.ts). The batch carries live/offline + title/game/viewers/avatar/
// stream-start for the whole list, so there is no per-channel enrichment pass
// and no second data source to fall over to.
//
// On a GQL transport failure (network / non-2xx / timeout / malformed body)
// there is NO fallback service. The store keeps every channel's LAST-KNOWN
// status (it is never reset to error/unknown on an outage) and schedules an
// exponential-backoff retry of the SAME GQL batch. The circuit breaker — and
// with it the sidebar's "having trouble reaching Twitch" banner — trips only
// on the SECOND consecutive failure; a single transient failure gets a quiet
// backoff retry (channels simply wait for the next successful poll).
const CIRCUIT_BREAKER_MS = 30_000
const RETRY_JITTER_MS = 5_000

// Kick favorites take one request each, so a refresh covers at most this many,
// the longest-waiting ones first; a longer list takes turns.
const KICK_POLL_MAX = 60

// Channel-name validation lives in the pure channel-name module; re-exported
// here so long-standing importers (App, Sidebar, this store) stay untouched.
export { CHANNEL_NAME_RE, normalizeChannelName, isValidChannelName } from './channel-name'

function loadFromStorage(): FavoriteEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.favorites)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const out: FavoriteEntry[] = []
    const seen = new Set<string>()
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as FavoriteEntry).name === 'string' &&
        typeof (item as FavoriteEntry).addedAt === 'number' &&
        isValidChannelName((item as FavoriteEntry).name)
      ) {
        const name = (item as FavoriteEntry).name
        if (seen.has(name)) continue
        seen.add(name)
        out.push({
          name,
          addedAt: (item as FavoriteEntry).addedAt,
          order:
            typeof (item as FavoriteEntry).order === 'number'
              ? (item as FavoriteEntry).order
              : (item as FavoriteEntry).addedAt,
        })
        if (out.length >= MAX_FAVORITES) break
      }
    }
    return out
  } catch {
    return []
  }
}

function saveToStorage(favorites: FavoriteEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites))
  } catch {
    /* quota or disabled */
  }
}

function loadNotifChannels(): Set<string> {
  const set = new Set<string>()
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.favNotifChannels)
    if (!raw) return set
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) {
      for (const name of parsed) {
        if (typeof name === 'string' && isValidChannelName(name)) {
          set.add(name)
        }
      }
    }
  } catch {
    /* ignore */
  }
  return set
}

function saveNotifChannels(set: Set<string>): void {
  try {
    localStorage.setItem(STORAGE_KEYS.favNotifChannels, JSON.stringify([...set]))
  } catch {
    /* quota or disabled */
  }
}

// Uptime rendering. `startedAt` (epoch ms) is the display source: the status
// bar and the multi-view status rows re-format it against a ticking clock
// (App / MultiView keep a 1s `now` while a live uptime is on screen), so the
// "Up …" line advances instead of freezing for up to one refresh interval.
// The `uptime` string on LiveStatus stays as the fetch-time snapshot for
// callers without a ticker (tests; the fetch happens only every
// GQL_REFRESH_INTERVAL_MS).
export function formatUptimeElapsed(elapsedMs: number): string {
  let s = Math.max(0, Math.floor(elapsedMs / 1000))
  const h = Math.floor(s / 3600)
  s -= h * 3600
  const m = Math.floor(s / 60)
  s -= m * 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

function parseStartedAt(startedAtIso: string): number | undefined {
  if (!startedAtIso) return undefined
  const ms = Date.parse(startedAtIso)
  return Number.isFinite(ms) ? ms : undefined
}

function formatUptime(startedAtIso: string): string {
  const start = parseStartedAt(startedAtIso)
  return start === undefined ? '' : formatUptimeElapsed(Date.now() - start)
}

// Atomic single-channel resolution used by App.svelte for the ACTIVE channel's
// status bar (a user-driven freshen where waiting on the full title/viewers/
// game/avatar set is fine). Resolves through the same batched GQL transport as
// the favorites poll, just scoped to one login. On a transport failure it
// returns an error status — App.svelte already shows the cached favorites
// status first, so an error here merely fails to refresh it.
export async function fetchLiveStatus(channel: string): Promise<LiveStatus> {
  try {
    const statuses = await fetchStatuses([channel])
    const cs = statuses[0]
    if (!cs) return { state: 'error', message: 'no response' }
    if (cs.live) {
      return {
        state: 'live',
        title: cs.title,
        viewers: cs.viewersCount,
        uptime: formatUptime(cs.startedAt),
        startedAt: parseStartedAt(cs.startedAt),
        game: cs.game,
        avatarUrl: cs.avatarUrl,
        thumbnailUrl: cs.thumbnailUrl,
        userId: cs.userId,
        collabViewers: cs.collabViewers,
        collabOthers: cs.collabOthers,
        collabAvatar: cs.collabAvatar,
        followers: cs.followers,
      }
    }
    return { state: 'offline', avatarUrl: cs.avatarUrl }
  } catch (err) {
    return { state: 'error', message: (err as Error).message }
  }
}

export type StatusListener = (snapshot: FavoriteStatus[]) => void

/**
 * Stream Together / costream badge data for a LiveStatus: present when the
 * live stream is in a shared session (collabViewers set — works for both
 * session kinds). `others`/`avatar` come from the collaboration roster fetch
 * (every session member, favorited or not) or costreamDetails (official
 * co-streams); callers fall back to a generic people glyph when neither
 * produced an avatar.
 */
export function collabBadge(s: LiveStatus): { others: number; avatar: string } | null {
  if (s.state !== 'live') return null
  if (s.collabViewers == null && !s.collabOthers) return null
  return { others: s.collabOthers ?? 0, avatar: s.collabAvatar ?? '' }
}

export interface CollabMemberInfo {
  login: string
  avatarUrl: string
  // LEADER/MEMBER from the roster orders the "watch together" list.
  role?: string
}

export class FavoritesStore {
  // $state.raw: `entries` is ALWAYS reassigned wholesale (add/remove/reorder/
  // import build new arrays), so reassignment-only reactivity is exact — and
  // it makes `has()` TRACKED, so $deriveds/$effects reading membership
  // (App's heart + bell + status-bar gating) re-run on add/remove/import
  // without manual version-counter bumps.
  private entries = $state.raw<FavoriteEntry[]>(loadFromStorage())
  private statuses = new Map<string, FavoriteStatus>()
  private listeners = new Set<StatusListener>()
  private pollTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  // SvelteSet so `hasNotifEnabled()` is tracked the same way: the status-bar
  // bell derived re-runs when a notification opt-in is added/removed from ANY
  // surface (sidebar, import), not just App's own toggle.
  private notifChannels = new SvelteSet<string>()
  // Per-channel version counter. Bumped on add/remove/import so a batch GQL
  // response that was snapshotted BEFORE a channel was removed (+ possibly
  // re-added) can be detected and skipped in applyGqlStatuses — the newer
  // fetch owns the channel. Without this, a late response from a poll that no
  // longer represents the current entry would overwrite a fresher status.
  private entryVersions = new Map<string, number>()
  // Logins whose Stream Together session a successful roster fetch reported
  // OVER while the status batch keeps serving a (stale) combined count.
  // applyGqlStatuses suppresses the batch's session signals for these
  // channels so the stale count cannot re-materialize the badge between
  // polls; the latch clears when the batch itself stops reporting a session
  // or a roster lists the channel again. Plain Set — read and written only
  // inside the synchronous apply methods; reactivity flows through notify().
  private collabDissolved = new Set<string>()
  // Circuit breaker governing GQL batch retries. On a transport failure this
  // backs off (exponential: 30s → 60s → 120s → 240s, capped at 5 min) and the
  // `rateLimited` flag drives the sidebar's "having trouble reaching Twitch"
  // banner. A successful GQL batch clears it.
  private gqlCooldownUntil = 0
  private circuitBreakerStreak = 0
  // Consecutive transport failures with no successful GQL batch in between.
  // The banner trips only on the SECOND consecutive failure (see
  // noteGqlFailure): one lost poll leaves every channel on its last-known
  // status — exactly what the banner's "may be stale" note would announce —
  // and a single failed request is routinely transient, so it gets a quiet
  // backoff retry instead of a user-visible outage banner.
  private consecutiveGqlFailures = 0
  // A single batch-retry timer. Set when a GQL poll fails — tripped breaker
  // or quiet first failure alike — and fires pollOnce() again once the
  // cooldown (or the quiet retry's backoff floor) + jitter elapses.
  private batchRetryTimer: ReturnType<typeof setTimeout> | null = null
  // Guards against overlapping batch GQL polls (start() + a fired poll timer +
  // an import all racing). If a second pollOnce is requested while one is in
  // flight (e.g. an import lands mid-poll, adding entries the in-flight request
  // won't cover), pollRequested triggers one re-run after the current poll
  // settles.
  private polling = false
  private pollRequested = false

  rateLimited: boolean = $state(false)

  // Kick is polled on the same cadence but apart from the Twitch batch: its
  // failures must not trip the breaker above, nor the other way round.
  kickUnreachable: boolean = $state(false)
  private kickFailures = 0
  private kickPolling = false
  private kickPollRequested = false

  constructor() {
    this.notifChannels = new SvelteSet(loadNotifChannels())
    // Go-live notifications fire ONLY from the favorites batch, so an opt-in
    // for a channel that is no longer favorited is dead weight (it can never
    // fire). Drop those entries on load — the bell UI only exists for
    // favorites now, so nothing could turn them off otherwise.
    const favoriteNames = new Set(this.entries.map((e) => e.name))
    let prunedNotifs = false
    for (const name of [...this.notifChannels]) {
      if (!favoriteNames.has(name)) {
        this.notifChannels.delete(name)
        prunedNotifs = true
      }
    }
    if (prunedNotifs) saveNotifChannels(this.notifChannels)
    // No persisted status cache: every channel starts 'unknown' and is
    // resolved fresh by the first GQL poll (~1s after launch). The previous
    // 1h localStorage cache (fav-status-cache-v1 / -ts-v1) was removed — GQL
    // repopulates the whole list fast enough that a brief "Loading…" flash is
    // preferable to showing up-to-1h-stale live/title/viewers state.
    for (const e of this.entries) {
      this.entryVersions.set(e.name, 1)
      this.statuses.set(e.name, {
        name: e.name,
        status: { state: 'unknown' },
        lastFetched: null,
        lastError: null,
        updateDelayed: false,
      })
    }
  }

  snapshot(): FavoriteStatus[] {
    const byName = new Map<string, FavoriteStatus>()
    for (const e of this.entries) {
      // Kick favorites stay stored while Kick is off, they just do not show.
      if (platformOf(e.name) === 'kick' && !settings.kickEnabled) continue
      const s = this.statuses.get(e.name)
      if (s) byName.set(e.name, s)
    }
    // Manual-order lookups keyed by name ONCE: entries.find() inside the
    // comparator cost a full scan per comparison, O(n² log n) over a sort at
    // the 1000-favorite cap.
    const orderByName = new Map<string, number>()
    for (const e of this.entries) orderByName.set(e.name, e.order ?? 0)
    const arr = Array.from(byName.values())
    arr.sort((a, b) => {
      const aLive = a.status.state === 'live' ? 0 : 1
      const bLive = b.status.state === 'live' ? 0 : 1
      if (aLive !== bLive) return aLive - bLive
      if (settings.sortMode === 'auto') {
        if (aLive === 0) {
          // Sort by the COMBINED session viewership when the channel is in a
          // Stream Together / costream (mirroring the number the sidebar
          // displays); own viewers otherwise.
          const av = a.status.state === 'live' ? (a.status.collabViewers ?? a.status.viewers) : 0
          const bv = b.status.state === 'live' ? (b.status.collabViewers ?? b.status.viewers) : 0
          if (bv !== av) return bv - av
        }
      } else {
        const oa = orderByName.get(a.name) ?? 0
        const ob = orderByName.get(b.name) ?? 0
        if (oa !== ob) return oa - ob
      }
      return channelLabel(a.name).localeCompare(channelLabel(b.name))
    })
    return arr
  }

  subscribe(fn: StatusListener): () => void {
    this.listeners.add(fn)
    fn(this.snapshot())
    return () => {
      this.listeners.delete(fn)
    }
  }

  private notify(): void {
    const snap = this.snapshot()
    for (const fn of this.listeners) fn(snap)
  }

  refresh(): void {
    this.notify()
  }

  retryFetch(name: string): void {
    if (this.disposed) return
    const n = normalizeChannelName(name)
    if (!isValidChannelName(n)) return
    if (!this.has(n)) return
    // There is no per-channel fetch anymore — one GQL batch resolves the whole
    // list. A "retry" is therefore just a forced poll, which covers this
    // channel too. (Respects the breaker: if GQL is backed off, pollOnce
    // defers to the scheduled batch retry.)
    if (platformOf(n) === 'kick') void this.pollKick([n])
    else void this.pollOnce()
  }

  has(name: string): boolean {
    return this.entries.some((e) => e.name === name)
  }

  add(name: string): boolean {
    const n = normalizeChannelName(name)
    if (!isValidChannelName(n)) return false
    if (this.has(n)) return false
    if (this.entries.length >= MAX_FAVORITES) return false
    const now = Date.now()
    this.entryVersions.set(n, (this.entryVersions.get(n) ?? 0) + 1)
    this.entries = [...this.entries, { name: n, addedAt: now, order: now }]
    saveToStorage(this.entries)
    this.statuses.set(n, {
      name: n,
      status: { state: 'unknown' },
      lastFetched: null,
      lastError: null,
      updateDelayed: false,
    })
    this.notify()
    // resolveSingle covers the new channel at once; the scheduled batch poll
    // keeps its ORIGINAL deadline. Rescheduling here would push the whole
    // list's next batch a full interval out per add — curating from Browse
    // stalled every other favorite's status and go-live notifications.
    void this.resolveSingle(n)
    return true
  }

  // `after` selects which edge of the target row the drop line was drawn on;
  // the insertion must honor it or the drop lands one row away from what the
  // user saw. Removing the source first shifts the target up by one slot only
  // when the drag moved DOWN the list, hence the from-dependent index math
  // (always inserting at `to` put a downward drop below the line, so dropping
  // on the very next row silently swapped the two).
  reorder(fromName: string, toName: string, after = false): void {
    // Splice in the order the list actually shows (manual sort displays by
    // (order, name)). The stored array can disagree with it after an import
    // merges differently-scaled order values — a hand-sorted 1..N export
    // into a list ordered by add-time epochs — and raw array positions would
    // then move items by an order the sidebar never displays while the
    // renumber below scrambles the list. Normalizing here also heals an
    // already-scrambled stored array on the next drag.
    const next = [...this.entries].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name))
    const from = next.findIndex((e) => e.name === fromName)
    const to = next.findIndex((e) => e.name === toName)
    if (from === -1 || to === -1 || from === to) return
    const [moved] = next.splice(from, 1)
    const insertAt = after ? (to > from ? to : to + 1) : to > from ? to - 1 : to
    next.splice(insertAt, 0, moved)
    next.forEach((e, i) => {
      e.order = i + 1
    })
    this.entries = next
    saveToStorage(this.entries)
    this.notify()
  }

  remove(name: string): void {
    const n = normalizeChannelName(name)
    // Bump the version so any in-flight batch whose snapshot still includes
    // this channel skips it in applyGqlStatuses.
    this.entryVersions.set(n, (this.entryVersions.get(n) ?? 0) + 1)
    this.entries = this.entries.filter((e) => e.name !== n)
    saveToStorage(this.entries)
    this.statuses.delete(n)
    this.collabDissolved.delete(n)
    this.notifChannels.delete(n)
    saveNotifChannels(this.notifChannels)
    this.notify()
  }

  hasNotifEnabled(channel: string): boolean {
    return this.notifChannels.has(normalizeChannelName(channel))
  }

  setNotifEnabled(channel: string, enabled: boolean): boolean {
    const n = normalizeChannelName(channel)
    const wasOn = this.notifChannels.has(n)
    if (enabled === wasOn) return wasOn
    if (enabled) this.notifChannels.add(n)
    else this.notifChannels.delete(n)
    saveNotifChannels(this.notifChannels)
    this.notify()
    return enabled
  }

  exportJson(): string {
    const payload = { version: 1, favorites: this.entries }
    return JSON.stringify(payload, null, 2)
  }

  importJson(text: string): { added: number; skipped: number; invalid: number } {
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      return { added: 0, skipped: 0, invalid: -1 }
    }
    let list: unknown
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { favorites?: unknown }).favorites)) {
      list = (parsed as { favorites: unknown[] }).favorites
    } else if (Array.isArray(parsed)) {
      list = parsed
    } else {
      return { added: 0, skipped: 0, invalid: -1 }
    }
    const existing = new Set(this.entries.map((e) => e.name))
    let added = 0
    let skipped = 0
    let invalid = 0
    const newEntries: FavoriteEntry[] = []
    const now = Date.now()
    let importIndex = 0
    for (const item of list as unknown[]) {
      if (!item || typeof item !== 'object') {
        invalid++
        continue
      }
      const name = (item as { name?: unknown }).name
      if (typeof name !== 'string') {
        invalid++
        continue
      }
      const n = normalizeChannelName(name)
      if (!isValidChannelName(n)) {
        invalid++
        continue
      }
      if (existing.has(n)) {
        skipped++
        continue
      }
      if (this.entries.length + newEntries.length >= MAX_FAVORITES) {
        skipped++
        continue
      }
      const addedAt =
        typeof (item as { addedAt?: unknown }).addedAt === 'number' ? (item as { addedAt: number }).addedAt : now
      const order =
        typeof (item as { order?: unknown }).order === 'number'
          ? (item as { order: number }).order
          : now + importIndex++
      newEntries.push({ name: n, addedAt, order })
      existing.add(n)
      this.entryVersions.set(n, (this.entryVersions.get(n) ?? 0) + 1)
      this.statuses.set(n, {
        name: n,
        status: { state: 'unknown' },
        lastFetched: null,
        lastError: null,
        updateDelayed: false,
      })
      added++
    }
    if (added > 0) {
      this.entries = [...this.entries, ...newEntries]
      saveToStorage(this.entries)
      this.notify()
      // Resolve via the GQL batch poll (one poll covers the whole list).
      this.scheduleNextPoll()
      void this.pollOnce()
      void this.pollKick()
    }
    return { added, skipped, invalid }
  }

  // Idempotent: the FIRST call polls + schedules; later calls do nothing. The
  // owner is App's onMount (the poll must run even when the Sidebar is not
  // mounted — theater mode or a persisted 'hidden' sidebar — or nothing would
  // ever refresh favorites, fire go-live notifications, or nudge the pinned-
  // chat store). Component remounts must not re-fire an immediate full-list
  // poll on top of the running cadence.
  private started = false

  start(): void {
    if (this.disposed) return
    if (this.started) return
    this.started = true
    // Initial pass: one batched GQL poll classifies the whole favorites list. On a
    // transport failure a backoff retry is scheduled (the breaker/banner only
    // engages on a second consecutive failure).
    if (this.entries.length > 0) {
      void this.pollOnce()
      void this.pollKick()
    }
    this.scheduleNextPoll()
  }

  getStatus(channel: string): FavoriteStatus | undefined {
    const n = normalizeChannelName(channel)
    return this.statuses.get(n)
  }

  stop(): void {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer)
      this.pollTimer = null
    }
  }

  dispose(): void {
    this.disposed = true
    this.stop()
    if (this.batchRetryTimer) {
      clearTimeout(this.batchRetryTimer)
      this.batchRetryTimer = null
    }
    this.listeners.clear()
  }

  private scheduleNextPoll(): void {
    if (this.disposed) return
    if (this.pollTimer) clearTimeout(this.pollTimer)
    // One batched GQL poll per refresh covers the WHOLE favorites list, so every
    // channel is cheaply re-resolved every GQL_REFRESH_INTERVAL_MS.
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null
      if (this.disposed) return
      void this.pollOnce()
      void this.pollKick()
      this.scheduleNextPoll()
    }, GQL_REFRESH_INTERVAL_MS)
  }

  // The primary refresh path: ONE batched GQL request resolves every
  // favorite's live/offline + title/game/viewers/avatar in a single round
  // trip. On any transport-level failure (network, non-2xx, malformed body,
  // timeout) there is no fallback — every channel keeps its last-known status
  // and a backoff retry of this same batch is scheduled; the breaker
  // (rateLimited banner) trips only on the SECOND consecutive failure. A
  // channel that's simply OFFLINE (stream: null) or nonexistent (null entry)
  // is a SUCCESS here and must never count as a failure.
  private async pollOnce(): Promise<void> {
    if (this.disposed) return
    if (this.polling) {
      // A poll is in flight (its snapshot already left us). Remember to re-run
      // so newly-added/imported entries are covered instead of waiting a full
      // GQL_REFRESH_INTERVAL_MS for the next scheduled poll.
      this.pollRequested = true
      return
    }
    const names = this.entries.map((e) => e.name).filter((name) => platformOf(name) === 'twitch')
    if (names.length === 0) return
    // Snapshot per-channel versions so a channel removed (+ maybe re-added)
    // while this batch is in flight can be detected and skipped on apply.
    const versions = this.snapshotVersions(names)
    // GQL is in a backed-off cooldown (a recent transport failure). Defer this
    // poll to the scheduled batch retry rather than hammering the endpoint —
    // and make sure one EXISTS: a pending retry scheduled against an earlier,
    // shorter cooldown can fire inside a since-extended one and be consumed
    // without polling, so re-arm it at the current cooldown's end.
    if (this.isOnCooldown()) {
      this.scheduleBatchRetry()
      return
    }
    this.polling = true
    try {
      const statuses = await fetchChannelStatuses(names)
      if (this.disposed) return
      this.applyGqlStatuses(statuses, versions)
      // A FULL batch is the only thing that resets the consecutive-failure
      // count. A partial poll (some chunks failed transport-level) applied
      // what it got, but the missing channels are stale — count it as a GQL
      // failure so a chunk that keeps failing eventually surfaces the banner
      // instead of half-resolving every cycle. One transient partial stays
      // quiet like any other first failure.
      if (statuses.length < names.length) this.noteGqlFailure()
      else this.consecutiveGqlFailures = 0
      await this.fetchSessionRosters(statuses, versions)
    } catch {
      if (this.disposed) return
      this.noteGqlFailure()
    } finally {
      this.polling = false
      if (this.pollRequested && !this.disposed) {
        this.pollRequested = false
        void this.pollOnce()
      }
    }
  }

  /** Refresh `only`, or the Kick favorites that have waited longest. */
  private async pollKick(only?: string[]): Promise<void> {
    if (this.disposed || !settings.kickEnabled) return
    if (this.kickPolling) {
      this.kickPollRequested = true
      return
    }
    const waited = (name: string) => this.statuses.get(name)?.lastFetched ?? 0
    const names =
      only ??
      this.entries
        .map((e) => e.name)
        .filter((name) => platformOf(name) === 'kick')
        .sort((a, b) => waited(a) - waited(b))
        .slice(0, KICK_POLL_MAX)
    if (names.length === 0) return
    const versions = this.snapshotVersions(names)
    this.kickPolling = true
    let missing = true
    try {
      const statuses = await fetchKickStatuses(names)
      // Turned off meanwhile: the answer is no longer wanted.
      if (this.disposed || !settings.kickEnabled) return
      this.applyStatuses(statuses, versions)
      missing = statuses.length < names.length
    } catch {
      /* every channel keeps its last-known status */
    } finally {
      this.kickPolling = false
    }
    if (this.disposed) return
    // As for Twitch, a single lost poll stays quiet.
    this.kickFailures = missing ? this.kickFailures + 1 : 0
    this.kickUnreachable = this.kickFailures >= 2
    if (this.kickPollRequested) {
      this.kickPollRequested = false
      void this.pollKick()
    }
  }

  /** The Kick setting changed. */
  kickToggled(): void {
    this.kickFailures = 0
    this.kickUnreachable = false
    if (settings.kickEnabled) {
      if (this.started) void this.pollKick()
    } else {
      // What was known ages while Kick is off; starting over also keeps a
      // later poll from announcing a channel that went live in between.
      for (const e of this.entries) {
        const s = this.statuses.get(e.name)
        if (s && platformOf(e.name) === 'kick') {
          this.statuses.set(e.name, { ...s, status: { state: 'unknown' }, lastFetched: null })
        }
      }
    }
    this.notify()
  }

  private snapshotVersions(names: string[]): Map<string, number> {
    const m = new Map<string, number>()
    for (const n of names) m.set(n, this.entryVersions.get(n) ?? 0)
    return m
  }

  // Single-channel GQL resolve for a freshly-added favorite (good UX: the new
  // channel resolves immediately instead of waiting up to GQL_REFRESH_INTERVAL
  // for the next batch). On transport failure it counts toward the
  // consecutive-failure gate + schedules a batch retry (which covers this
  // channel) — there is no second source.
  private async resolveSingle(name: string): Promise<void> {
    if (this.disposed) return
    if (platformOf(name) === 'kick') return this.pollKick([name])
    if (this.isOnCooldown()) return
    const version = this.entryVersions.get(name) ?? 0
    try {
      const statuses = await fetchChannelStatuses([name])
      if (this.disposed) return
      this.applyGqlStatuses(statuses, new Map([[name, version]]))
      // A single-channel resolve is all-or-nothing, so success is a full
      // success for breaker-counting purposes.
      this.consecutiveGqlFailures = 0
    } catch {
      if (this.disposed) return
      this.noteGqlFailure()
    }
  }

  // Apply a successful GQL batch. The one response carries avatar + title +
  // viewers + game + stream-start for every channel, so there is nothing left
  // to enrich. Offline (stream: null) and nonexistent (null entry) channels
  // are both successes — never a breaker trigger. `versions` is the
  // per-channel version snapshot taken when the batch was issued; a channel
  // whose version has since changed (removed + re-added mid-flight) is skipped.
  private applyGqlStatuses(statuses: ChannelStatus[], versions?: Map<string, number>): void {
    this.applyStatuses(statuses, versions)
    if (this.disposed) return
    // A clean GQL batch is proof the endpoint recovered, so let a lapsed
    // breaker clear (it can only have been tripped by a prior failure). The
    // consecutive-failure count resets at the poll/resolve level, where a
    // PARTIAL batch can be told apart from a full one.
    this.clearCircuitBreakerIfExpired()
  }

  private applyStatuses(statuses: ChannelStatus[], versions?: Map<string, number>): void {
    if (this.disposed) return
    let changed = false
    for (const cs of statuses) {
      if (this.disposed) return
      if (!cs.login || !isValidChannelName(cs.login)) continue
      if (!this.has(cs.login)) continue // removed mid-flight
      if (versions && (this.entryVersions.get(cs.login) ?? 0) !== (versions.get(cs.login) ?? 0)) {
        continue // a newer fetch owns this channel
      }
      const prev = this.statuses.get(cs.login)

      // A fresh batch rebuilds the whole status, but the roster data lands
      // via a separate follow-up request moments later — carry the
      // last-known roster values through while the channel is still in a
      // session (collabViewers), so a poll (or a failed roster fetch) never
      // blanks the badge. A channel that LEFT its session resets: either the
      // batch itself stopped reporting one, or a roster fetch already
      // reported it over (collabDissolved) — Twitch can keep serving a stale
      // combined count after a session ends, and without the latch the stale
      // batch would re-materialize the badge and the combined count on every
      // poll. costreamDetails (official co-streams) carries its own
      // count/avatar in the batch itself and wins outright.
      const dissolved = this.collabDissolved.has(cs.login)
      const inSession = !dissolved && cs.collabViewers != null
      // The latch clears once the batch itself agrees the session is over —
      // a channel whose session genuinely returns is then a fresh detection.
      if (dissolved && cs.collabViewers == null) this.collabDissolved.delete(cs.login)
      const roster = inSession && prev?.status.state === 'live' ? prev.status : null
      const status: LiveStatus = cs.live
        ? {
            state: 'live',
            title: cs.title,
            viewers: cs.viewersCount,
            uptime: formatUptime(cs.startedAt),
            startedAt: parseStartedAt(cs.startedAt),
            game: cs.game,
            avatarUrl: cs.avatarUrl,
            thumbnailUrl: cs.thumbnailUrl,
            userId: cs.userId,
            collabViewers: inSession ? cs.collabViewers : null,
            collabOthers: inSession ? (cs.collabOthers > 0 ? cs.collabOthers : (roster?.collabOthers ?? 0)) : 0,
            collabAvatar: inSession ? cs.collabAvatar || roster?.collabAvatar || '' : '',
            collabMembers: roster?.collabMembers,
            followers: cs.followers,
          }
        : { state: 'offline', avatarUrl: cs.avatarUrl }

      this.statuses.set(cs.login, {
        name: cs.login,
        status,
        lastFetched: Date.now(),
        lastError: null,
        updateDelayed: false,
      })
      // Notify ONLY on a known offline→live transition. A channel resolving
      // live from 'unknown' — the first poll after launch, or a freshly
      // added/imported favorite — was already live when we first learned its
      // status, so it must not fire an "is live" notification. This state
      // gate replaced the old 10-minute startup grace, which also swallowed
      // genuine offline→live transitions inside its window.
      if (prev?.status.state === 'offline' && cs.live) {
        void this.fireLiveNotification(cs.login, status)
      }
      changed = true
    }
    if (changed) {
      this.notify()
    }
  }

  // The users(logins:) batch reports WHICH channels are in a Stream Together
  // / costream session (collabViewers) but not the full roster. This
  // follow-up fetches the real participant lists — logins, avatars, roles,
  // for EVERY member (favorited or not) — via the same anonymous GQL path
  // twitch.tv's channel page uses (channel(id:).collaboration), ONE aliased
  // request covering all of the poll's session channels. Only channels with
  // a numerically-shaped user id are queried (the shape the roster query's
  // ID! variables allow), so the queried set is exactly what a successful
  // roster response is authoritative over: a queried session channel that is
  // MISSING from one has no session anymore (see applyCollabRosters). Fired
  // only when a poll actually saw session channels, and fully best-effort: a
  // failure leaves the last-applied roster values in place (applyGqlStatuses
  // carries them over) and must NEVER trip the circuit breaker (the main
  // batch succeeded).
  private async fetchSessionRosters(statuses: ChannelStatus[], versions: Map<string, number>): Promise<void> {
    if (this.disposed) return
    const sessionIds = statuses
      .filter((s) => s.live && s.collabViewers != null && s.userId && CHANNEL_ID_RE.test(s.userId) && this.has(s.login))
      .map((s) => s.userId)
    if (sessionIds.length === 0) return
    try {
      const rosters = await fetchCollaborators(sessionIds)
      if (this.disposed) return
      this.applyCollabRosters(rosters, statuses, versions)
    } catch {
      /* no roster this cycle — last-known roster values remain */
    }
  }

  // Merge fetched rosters into the already-applied live statuses. The roster
  // is THE roster source: it overrides whatever costreamDetails carried and
  // sees every session member (favorited or not) with logins, avatars and
  // roles. A served roster with no other members means the session
  // dissolved — the member fields reset to no-session values. A queried
  // channel ABSENT from a successful response means the same thing (an
  // active session always lists at least the channel itself): the whole
  // collab state resets and the channel is latched (collabDissolved) so the
  // status batch's possibly-stale combined count cannot re-materialize the
  // badge on the next poll. Transport failures never reach this method — a
  // throw is swallowed upstream and the last-known values stay.
  private applyCollabRosters(
    rosters: Map<string, Collaborator[]>,
    statuses: ChannelStatus[],
    versions: Map<string, number>,
  ): void {
    if (this.disposed) return
    let changed = false
    for (const cs of statuses) {
      if (!cs.login || !cs.userId) continue
      // Roster subjects: live, batch-reported session, queryable id — the
      // exact set fetchSessionRosters queried. Anything else in the poll's
      // status list was never asked about and must not read as "session
      // dissolved".
      if (!(cs.live && cs.collabViewers != null && CHANNEL_ID_RE.test(cs.userId))) continue
      if (!this.has(cs.login)) continue // removed mid-flight
      if ((this.entryVersions.get(cs.login) ?? 0) !== (versions.get(cs.login) ?? 0)) {
        continue // a newer fetch owns this channel
      }
      const prev = this.statuses.get(cs.login)
      if (prev?.status.state !== 'live') continue // went offline since
      const members = rosters.get(cs.userId)
      if (members) {
        this.collabDissolved.delete(cs.login)
        const others: CollabMemberInfo[] = members
          .filter((m) => m.login !== cs.login)
          .map((m) => ({ login: m.login, avatarUrl: m.avatarUrl, role: m.role }))
        prev.status = {
          ...prev.status,
          // Restore the count the latch may have suppressed; identical to
          // the stored value for an unlatched channel.
          collabViewers: cs.collabViewers,
          collabOthers: others.length,
          collabAvatar: others[0]?.avatarUrl ?? '',
          collabMembers: others.length > 0 ? others : undefined,
        }
      } else {
        // Absent from a successful response: the session is over even if the
        // batch keeps serving its stale combined count. A session that
        // genuinely returns is re-detected by a later poll's roster fetch,
        // which clears the latch; a roster that is merely not served for one
        // cycle costs at most one poll interval of a missing badge.
        this.collabDissolved.add(cs.login)
        prev.status = {
          ...prev.status,
          collabViewers: null,
          collabOthers: 0,
          collabAvatar: '',
          collabMembers: undefined,
        }
      }
      this.statuses.set(cs.login, prev)
      changed = true
    }
    if (changed) {
      this.notify()
    }
  }

  private isOnCooldown(): boolean {
    return Date.now() < this.gqlCooldownUntil
  }

  // One GQL transport failure (poll or single-channel resolve). The FIRST
  // consecutive failure stays quiet: a backoff retry of the batch is
  // scheduled, but the breaker — and with it the sidebar banner — trips only
  // on the SECOND consecutive failure, when "statuses may be stale" has
  // actually been true for a full interval.
  private noteGqlFailure(): void {
    this.consecutiveGqlFailures++
    if (this.consecutiveGqlFailures >= 2) this.tripCircuitBreaker()
    // Even un-tripped, the retry respects the same initial backoff window
    // (30s) rather than double-tapping the endpoint seconds after a failure;
    // once tripped, the cooldown governs the delay instead.
    this.scheduleBatchRetry(CIRCUIT_BREAKER_MS)
  }

  private tripCircuitBreaker(): void {
    if (!this.rateLimited) {
      this.rateLimited = true
      this.notify()
    }
    this.circuitBreakerStreak++
    // Proper exponential backoff on a GQL transport failure: 30s, 60s, 120s,
    // 240s, capped at 5 min. Streak resets when a successful batch clears the
    // breaker (clearCircuitBreakerIfExpired).
    const ms = Math.min(CIRCUIT_BREAKER_MS * Math.pow(2, this.circuitBreakerStreak - 1), 5 * 60 * 1000)
    this.gqlCooldownUntil = Date.now() + ms
  }

  private clearCircuitBreakerIfExpired(): void {
    if (this.rateLimited && Date.now() >= this.gqlCooldownUntil) {
      this.rateLimited = false
      this.gqlCooldownUntil = 0
      this.circuitBreakerStreak = 0
      this.notify()
    }
  }

  // Schedule a single backoff retry of the GQL batch. One timer at a time: if a
  // retry is already pending, the in-flight one will re-run the poll (which
  // covers any channels added since). Fires at cooldownEnd + jitter so repeated
  // failures don't all retry on the exact same tick. `minDelayMs` floors the
  // wait when no breaker cooldown is active (the quiet first-failure retry).
  private scheduleBatchRetry(minDelayMs = 0): void {
    if (this.disposed) return
    if (this.batchRetryTimer) return
    const now = Date.now()
    const delay = Math.max(minDelayMs, this.gqlCooldownUntil - now) + 250 + Math.random() * RETRY_JITTER_MS
    this.batchRetryTimer = setTimeout(() => {
      this.batchRetryTimer = null
      if (this.disposed) return
      void this.pollOnce()
    }, delay)
  }

  private async fireLiveNotification(channel: string, status: LiveStatus): Promise<void> {
    if (status.state !== 'live') return
    if (!this.hasNotifEnabled(channel)) return
    const title = t('notif_live', { channel: channelLabel(channel) })
    const body = status.title || status.game || t('notif_clickToWatch')
    notifications.record('live', title, body, channel)
    if (typeof window !== 'undefined' && isTauri()) {
      try {
        const mod = await import('@tauri-apps/plugin-notification')
        let h = 0
        const key = 'fav-live-' + channel
        for (let i = 0; i < key.length; i++) h = ((h << 5) - h + key.charCodeAt(i)) | 0
        mod.sendNotification({ title, body, id: h })
      } catch {
        /* plugin unavailable */
      }
      return
    }
    if (typeof Notification === 'undefined') return
    if (Notification.permission !== 'granted') return
    try {
      const icon = status.avatarUrl || undefined
      const n = new Notification(title, {
        body,
        tag: 'fav-live-' + channel,
        icon,
      })
      n.onclick = () => {
        try {
          window.focus()
          window.location.hash = '#/c/' + channel
        } catch {
          /* ignore */
        }
        n.close()
      }
    } catch {
      /* some browsers throw on construction */
    }
  }
}

export const favoritesStore = new FavoritesStore()
