/*
 * Kick's data, mapped onto the shapes gql.ts defines so every view renders
 * both platforms the same way.
 *
 * Requests go through the `kick_fetch` host command, which knows a fixed list
 * of routes and builds every URL itself. Read-only and anonymous, like the
 * Twitch side. The routes are the ones kick.com's own pages use; they are not
 * documented, so every field is optional here.
 *
 * Nothing in this module talks to Kick while the Kick setting is off.
 */

import { invoke } from '@tauri-apps/api/core'
import { channelLabel, kickKey, kickSlug } from './channel-name'
import type { ContentLanguage } from './content-languages'
import type {
  BrowseCategory,
  BrowseStream,
  ChannelClip,
  ChannelInfo,
  ChannelStatus,
  ChannelVideo,
  ClipsPeriod,
  PinnedChatMessageData,
  SearchChannelResult,
} from './gql'
import { schemeBase } from './outside'
import { settings } from './settings.svelte.ts'

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

type KickRequest =
  | { route: 'channel'; slug: string }
  | { route: 'chatroom'; slug: string }
  | { route: 'videos'; channelId: number }
  | { route: 'video'; channelId: number; id: string }
  | { route: 'clips'; slug: string; sort: 'view' | 'date'; period: 'all' | 'week'; cursor?: string }
  | { route: 'clip'; id: string }
  | { route: 'livestreams'; limit: number; categoryId?: number; languages?: ContentLanguage[]; after?: string }
  | { route: 'categories'; page: number }
  | { route: 'search'; query: string }
  | { route: 'messages'; channelId: number; startTime: number }
  | { route: 'viewers'; livestreamIds: number[] }

const TIMEOUT_MS = 10_000
// A 403 or 429 means Kick wants fewer requests or none. Everything pauses
// instead of each view trying on its own.
const REFUSED_PAUSE_MS = 60_000

/** The channel, video or clip does not exist. */
export class KickNotFound extends Error {}

let pausedUntil = 0

async function ask<T>(command: string, args: Record<string, unknown>): Promise<T> {
  if (!settings.kickEnabled) throw new Error('Kick is turned off')
  if (Date.now() < pausedUntil) throw new Error('Kick is refusing requests')
  try {
    return await invoke<T>(command, args)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (message === 'HTTP 404') throw new KickNotFound(message)
    if (message === 'HTTP 403' || message === 'HTTP 429') pausedUntil = Date.now() + REFUSED_PAUSE_MS
    throw new Error('kick: ' + message, { cause: err })
  }
}

async function kickRequest<T>(request: KickRequest, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) throw new Error('aborted')
  const raw = await ask<string>('kick_fetch', { request, timeoutMs: TIMEOUT_MS })
  // A request that resolved after its AbortController fired is stale.
  if (signal?.aborted) throw new Error('aborted')
  try {
    return JSON.parse(raw) as T
  } catch {
    throw new Error('kick: malformed response')
  }
}

/** For tests: forget the pause and every remembered channel. */
export function resetKickState(): void {
  pausedUntil = 0
  channels.clear()
  identities.clear()
  videoStarts.clear()
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

/** A picture the host knows by route (net/images.rs). */
function kickPicture(route: string): string {
  return `${schemeBase('ksimg')}kick/${route}`
}

/** A file-host image as is, '' for anything else. Kick's stock avatars are on
 *  a host that sets cookies; without one the app shows the initial instead. */
function fileImage(url: string | null | undefined): string {
  return url && /^https:\/\/(files|clips)\.kick\.com\//.test(url) ? url : ''
}

/** The picture of what a channel is showing right now. */
export function liveThumbnail(channelId: number): string {
  return kickPicture(`thumbnail/${channelId}`)
}

function videoThumbnail(src: string | null | undefined): string {
  const m = /^https:\/\/web\.kick\.com\/api\/v1\/videos\/([0-9a-f-]{36})\/thumbnails\/(\d+)\.jpeg\?cwt=([\w-]+)$/.exec(
    src ?? '',
  )
  return m ? kickPicture(`video/${m[1]}/${m[2]}/${m[3]}`) : ''
}

/** Newer badges (levels, events) come as ready-made pictures. */
export function kickBadgeImage(url: string | null | undefined): string | null {
  const m =
    /^https:\/\/(ext\.cdn\.kick\.com\/chat|content\.kick\.com\/public\/chat)\/badges\/([\w-]+\.(?:png|webp|gif))$/.exec(
      url ?? '',
    )
  if (m) return kickPicture(`${m[1].startsWith('ext') ? 'badge' : 'public-badge'}/${m[2]}`)
  return fileImage(url) || null
}

/** Kick's drawings of its standard badges, kind → SVG, and the code files they
 *  are in. Null while the files in `known` are still the current ones. */
export function fetchKickBadgeArt(
  known: string[],
): Promise<{ files: string[]; drawings: Record<string, string> } | null> {
  return ask('kick_badge_art', { known })
}

// ---------------------------------------------------------------------------
// Channels
// ---------------------------------------------------------------------------

interface RawCategory {
  id?: number
  name?: string | null
}

interface RawMode {
  enabled?: boolean
  min_duration?: number
  message_interval?: number
}

/** Chat modes: plain booleans on the channel, objects everywhere else. */
export interface RawChatroom {
  id?: number
  slow_mode?: boolean | RawMode
  followers_mode?: boolean | RawMode
  subscribers_mode?: boolean | RawMode
  emotes_mode?: boolean | RawMode
  message_interval?: number
  following_min_duration?: number
}

interface RawChannel {
  id?: number
  user_id?: number
  slug?: string
  followers_count?: number | string
  subscriber_badges?: { months?: number; badge_image?: { src?: string | null } | null }[] | null
  livestream?: {
    id?: number
    session_title?: string | null
    start_time?: string | null
    viewer_count?: number | null
    categories?: RawCategory[] | null
  } | null
  user?: { username?: string | null; bio?: string | null; profile_pic?: string | null } | null
  chatroom?: RawChatroom | null
}

/** Kick's dates lack a zone and are UTC. */
function toIso(date: string | null | undefined): string {
  if (!date) return ''
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(date) ? date.replace(' ', 'T') + 'Z' : date
}

function requireSlug(channel: string): string {
  const slug = kickSlug(channel)
  if (slug === null) throw new Error('invalid channel name')
  return slug
}

// Joining a channel asks for the same record from four places at once (status
// bar, chat, emotes, badges); this makes that one request.
const CHANNEL_TTL_MS = 15_000
const channels = new Map<string, { at: number; record: Promise<RawChannel> }>()

async function loadChannel(slug: string, signal?: AbortSignal, fresh = false): Promise<RawChannel> {
  const known = channels.get(slug)
  let record: Promise<RawChannel>
  if (!fresh && known && Date.now() - known.at < CHANNEL_TTL_MS) {
    record = known.record
  } else {
    // Shared between callers, so no single caller's signal may cancel it.
    record = kickRequest<RawChannel>({ route: 'channel', slug }).then((channel) => {
      noteIdentity(slug, channel)
      return channel
    })
    channels.set(slug, { at: Date.now(), record })
    record.catch(() => {
      if (channels.get(slug)?.record === record) channels.delete(slug)
    })
  }
  const channel = await record
  if (signal?.aborted) throw new Error('aborted')
  return channel
}

/** The numbers behind a channel name. They never change. */
export interface KickIdentity {
  channelId: number
  chatroomId: number
  userId: number
}

const identities = new Map<string, KickIdentity>()

function noteIdentity(slug: string, channel: RawChannel): void {
  const channelId = channel.id
  const chatroomId = channel.chatroom?.id
  const userId = channel.user_id
  if (channelId && chatroomId && userId) identities.set(slug, { channelId, chatroomId, userId })
}

export async function kickIdentity(channel: string, signal?: AbortSignal): Promise<KickIdentity> {
  const slug = requireSlug(channel)
  const known = identities.get(slug)
  if (known) return known
  await loadChannel(slug, signal)
  const identity = identities.get(slug)
  if (!identity) throw new Error('kick: incomplete channel record')
  return identity
}

function toStatus(key: string, channel: RawChannel): KickStatus {
  const live = channel.livestream ?? null
  const followers = Number(channel.followers_count)
  return {
    login: key,
    userId: channel.id ? String(channel.id) : '',
    displayName: channel.user?.username || channel.slug || channelLabel(key),
    live: live !== null,
    title: live?.session_title ?? '',
    game: live?.categories?.[0]?.name ?? '',
    viewersCount: live?.viewer_count ?? 0,
    startedAt: toIso(live?.start_time),
    thumbnailUrl: live && channel.id ? liveThumbnail(channel.id) : '',
    avatarUrl: fileImage(channel.user?.profile_pic),
    collabViewers: null,
    collabOthers: 0,
    collabAvatar: '',
    followers: Number.isFinite(followers) ? followers : null,
    livestreamId: live?.id ?? null,
  }
}

/** A channel's status with the number its viewer count is listed under. */
export interface KickStatus extends ChannelStatus {
  /** null while offline. */
  livestreamId: number | null
}

// Kick has no batch route, so a status is one request per channel.
const STATUS_PARALLEL = 3
const GIVE_UP_AFTER = 3

/**
 * Status of each channel. Channels whose request failed are missing from the
 * result; it throws only when every one failed. A channel that does not exist
 * reads as offline with an empty userId, as on Twitch. `fresh` asks Kick even
 * when the answer of a few seconds ago is still around.
 */
export async function fetchKickStatuses(
  keys: string[],
  signal?: AbortSignal,
  { fresh = false } = {},
): Promise<KickStatus[]> {
  const results = new Map<string, KickStatus>()
  let firstError: unknown = null
  let failures = 0
  const queue = [...keys]
  const worker = async (): Promise<void> => {
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      try {
        results.set(key, toStatus(key, await loadChannel(requireSlug(key), signal, fresh)))
      } catch (err) {
        if (err instanceof KickNotFound) results.set(key, toStatus(key, {}))
        else {
          firstError ??= err
          // Nothing gets through: spare the rest of a long list.
          if (++failures >= GIVE_UP_AFTER && results.size === 0) queue.length = 0
        }
      }
    }
  }
  await Promise.all(Array.from({ length: STATUS_PARALLEL }, worker))
  if (results.size === 0 && firstError !== null) throw firstError
  return keys.flatMap((key) => results.get(key) ?? [])
}

const VIEWERS_PER_REQUEST = 10

/** Current viewers by broadcast. An ended broadcast keeps its last count. */
export async function fetchKickViewers(livestreamIds: number[]): Promise<Map<number, number>> {
  const viewers = new Map<number, number>()
  for (let i = 0; i < livestreamIds.length; i += VIEWERS_PER_REQUEST) {
    const rows = await kickRequest<{ livestream_id?: number; viewers?: number }[]>({
      route: 'viewers',
      livestreamIds: livestreamIds.slice(i, i + VIEWERS_PER_REQUEST),
    })
    for (const row of rows) {
      if (row.livestream_id !== undefined && row.viewers !== undefined) viewers.set(row.livestream_id, row.viewers)
    }
  }
  return viewers
}

export async function fetchKickChannelInfo(key: string, signal?: AbortSignal): Promise<ChannelInfo | null> {
  let channel: RawChannel
  try {
    channel = await loadChannel(requireSlug(key), signal)
  } catch (err) {
    if (err instanceof KickNotFound) return null
    throw err
  }
  const status = toStatus(key, channel)
  let lastBroadcast: ChannelInfo['lastBroadcast'] = null
  if (!status.live && channel.id) {
    // Optional: the modal is complete without it.
    const last = await fetchVideoRows(channel.id, signal).then(
      (rows) => rows.find((row) => !row.is_live),
      () => undefined,
    )
    if (last?.start_time) {
      lastBroadcast = { startedAt: last.start_time, title: last.title ?? '', game: last.category?.name ?? '' }
    }
  }
  return {
    login: key,
    displayName: status.displayName,
    avatarUrl: status.avatarUrl,
    description: channel.user?.bio ?? '',
    createdAt: '',
    followers: status.followers ?? null,
    live: status.live,
    game: status.game,
    viewersCount: status.viewersCount,
    lastBroadcast,
    schedule: null,
  }
}

/** Custom subscriber badge art, spelled out for every month count. */
export async function fetchKickBadges(
  key: string,
  signal?: AbortSignal,
): Promise<Record<string, Record<string, string>> | null> {
  const channel = await loadChannel(requireSlug(key), signal)
  const tiers = (channel.subscriber_badges ?? [])
    .map((b) => ({ months: b.months ?? 0, url: fileImage(b.badge_image?.src) }))
    .filter((b) => b.months > 0 && b.url)
    .sort((a, b) => a.months - b.months)
  if (tiers.length === 0) return null
  // Messages carry the exact month count while art exists for a few steps.
  const byMonth: Record<string, string> = {}
  for (let i = 0; i < tiers.length; i++) {
    const until = tiers[i + 1]?.months ?? MAX_SUB_MONTHS + 1
    for (let month = tiers[i].months; month < until && month <= MAX_SUB_MONTHS; month++) {
      byMonth[String(month)] = tiers[i].url
    }
  }
  return { subscriber: byMonth }
}

// Kick opened in December 2022; this lasts until 2042.
const MAX_SUB_MONTHS = 240

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

interface RawSearch {
  channels?:
    | {
        id?: number
        slug?: string
        isLive?: boolean
        user?: { username?: string | null; profilePic?: string | null } | null
      }[]
    | null
}

export async function searchKickChannels(query: string, signal?: AbortSignal): Promise<SearchChannelResult[]> {
  const data = await kickRequest<RawSearch>({ route: 'search', query }, signal)
  const out: SearchChannelResult[] = []
  for (const c of data.channels ?? []) {
    const login = c.slug ? kickKey(c.slug) : ''
    if (kickSlug(login) === null) continue
    out.push({
      id: login,
      login,
      displayName: c.user?.username || channelLabel(login),
      avatarUrl: fileImage(c.user?.profilePic),
      live: c.isLive === true,
      title: '',
      game: '',
      viewersCount: 0,
    })
  }
  return out
}

interface RawLivestreams {
  data?: {
    livestreams?:
      | {
          id?: string | number
          title?: string | null
          viewer_count?: number | null
          start_time?: string | null
          channel?: { id?: number; slug?: string; username?: string | null; profile_pic?: string | null } | null
          category?: RawCategory | null
        }[]
      | null
    pagination?: { next_cursor?: string | null } | null
  } | null
}

/**
 * The status of 100 live channels at once, the most watched first; `after` is
 * the `next` of the page before.
 */
export async function fetchKickLivePage(after?: string): Promise<{ statuses: KickStatus[]; next: string | null }> {
  const request: KickRequest = { route: 'livestreams', limit: 100 }
  if (after !== undefined) request.after = after
  const { data } = await kickRequest<RawLivestreams>(request)
  const statuses: KickStatus[] = []
  for (const s of data?.livestreams ?? []) {
    const { id, slug, username, profile_pic } = s.channel ?? {}
    if (!id || !slug || kickSlug(kickKey(slug)) === null) continue
    statuses.push(
      // The broadcast's id has a different form here, so it is left out.
      toStatus(kickKey(slug), {
        id,
        slug,
        user: { username, profile_pic },
        livestream: {
          session_title: s.title,
          start_time: s.start_time,
          viewer_count: s.viewer_count,
          categories: s.category ? [s.category] : [],
        },
      }),
    )
  }
  return { statuses, next: data?.pagination?.next_cursor || null }
}

/** Live channels by viewers, of one category or some languages when given. */
export async function fetchKickStreams(
  limit: number,
  { categoryId, languages = [] }: { categoryId?: string; languages?: ContentLanguage[] } = {},
  signal?: AbortSignal,
): Promise<BrowseStream[]> {
  const request: KickRequest = { route: 'livestreams', limit }
  if (categoryId !== undefined) request.categoryId = Number(categoryId)
  if (languages.length > 0) request.languages = languages
  const data = await kickRequest<RawLivestreams>(request, signal)
  const out: BrowseStream[] = []
  for (const s of data.data?.livestreams ?? []) {
    const login = s.channel?.slug ? kickKey(s.channel.slug) : ''
    if (kickSlug(login) === null) continue
    const game = s.category?.name ?? ''
    out.push({
      id: login,
      login,
      displayName: s.channel?.username || channelLabel(login),
      avatarUrl: fileImage(s.channel?.profile_pic),
      title: s.title ?? '',
      game,
      gameName: game,
      viewersCount: s.viewer_count ?? 0,
      thumbnailUrl: s.channel?.id ? liveThumbnail(s.channel.id) : '',
    })
  }
  return out
}

interface RawCategories {
  data?: { id?: number; name?: string | null; banner?: { responsive?: string | null; url?: string | null } | null }[]
}

/** The narrowest picture of a srcset that is still sharp on a card. */
function pickFromSrcset(srcset: string | null | undefined): string {
  const options = (srcset ?? '')
    .split(',')
    .map((entry) => entry.trim().split(/\s+/))
    .map(([url, width]) => ({ url: fileImage(url), width: parseInt(width ?? '', 10) || 0 }))
    .filter((o) => o.url && o.width > 0)
    .sort((a, b) => a.width - b.width)
  return (options.find((o) => o.width >= CATEGORY_ART_WIDTH) ?? options.at(-1))?.url ?? ''
}

const CATEGORY_ART_WIDTH = 280
const CATEGORY_PAGES = 3

export async function fetchKickCategories(signal?: AbortSignal): Promise<BrowseCategory[]> {
  const pages = await Promise.all(
    Array.from({ length: CATEGORY_PAGES }, (_, i) =>
      kickRequest<RawCategories>({ route: 'categories', page: i + 1 }, signal),
    ),
  )
  // The order shifts between the page requests, so one category can appear on
  // two of them.
  const out = new Map<string, BrowseCategory>()
  for (const c of pages.flatMap((page) => page.data ?? [])) {
    if (!c.id || !c.name) continue
    const id = String(c.id)
    if (out.has(id)) continue
    const boxArtUrl = pickFromSrcset(c.banner?.responsive) || fileImage(c.banner?.url)
    out.set(id, { id, name: c.name, displayName: c.name, boxArtUrl })
  }
  return [...out.values()]
}

// ---------------------------------------------------------------------------
// Videos and clips
// ---------------------------------------------------------------------------

interface RawVideo {
  id?: string
  title?: string | null
  duration?: number | null
  viewer_count?: number | null
  is_live?: boolean
  start_time?: string | null
  category?: RawCategory | null
  thumbnail?: { src?: string | null } | null
}

async function fetchVideoRows(channelId: number, signal?: AbortSignal): Promise<RawVideo[]> {
  const data = await kickRequest<{ data?: RawVideo[] | null }>({ route: 'videos', channelId }, signal)
  return data.data ?? []
}

export async function fetchKickVideos(key: string, signal?: AbortSignal): Promise<ChannelVideo[]> {
  const { channelId } = await kickIdentity(key, signal)
  const out: ChannelVideo[] = []
  for (const v of await fetchVideoRows(channelId, signal)) {
    // The running broadcast has no recording yet.
    if (v.is_live || !v.id) continue
    out.push({
      id: `kick:${channelId}/${v.id}`,
      title: v.title ?? '',
      lengthSeconds: v.duration ?? 0,
      viewCount: v.viewer_count ?? 0,
      createdAt: v.start_time ?? '',
      thumbnailUrl: videoThumbnail(v.thumbnail?.src),
      broadcastType: 'ARCHIVE',
      game: v.category?.name ?? '',
    })
  }
  return out
}

interface RawClip {
  id?: string
  title?: string | null
  thumbnail_url?: string | null
  views?: number | null
  duration?: number | null
  created_at?: string | null
  category?: RawCategory | null
  creator?: { username?: string | null } | null
}

function toClip(slug: string, c: RawClip): ChannelClip | null {
  if (!c.id) return null
  return {
    id: c.id,
    slug: `kick:${slug}/${c.id}`,
    title: c.title ?? '',
    durationSeconds: c.duration ?? 0,
    viewCount: c.views ?? 0,
    createdAt: c.created_at ?? '',
    thumbnailUrl: fileImage(c.thumbnail_url),
    game: c.category?.name ?? '',
    curator: c.creator?.username ?? '',
  }
}

/** One clip by its key; null when it is gone. */
export async function fetchKickClip(clipKey: string, signal?: AbortSignal): Promise<ChannelClip | null> {
  const m = /^(kick:[^/]+)\/(clip_\w+)$/.exec(clipKey)
  if (!m) return null
  try {
    const data = await kickRequest<{ clip?: RawClip | null }>({ route: 'clip', id: m[2] }, signal)
    return data.clip ? toClip(requireSlug(m[1]), data.clip) : null
  } catch (err) {
    if (err instanceof KickNotFound) return null
    throw err
  }
}

const CLIP_PAGES = 2

export async function fetchKickClips(key: string, period: ClipsPeriod, signal?: AbortSignal): Promise<ChannelClip[]> {
  const slug = requireSlug(key)
  const out = new Map<string, ChannelClip>()
  let cursor: string | undefined
  for (let page = 0; page < CLIP_PAGES; page++) {
    const request: KickRequest = {
      route: 'clips',
      slug,
      sort: 'view',
      period: period === 'LAST_WEEK' ? 'week' : 'all',
    }
    if (cursor !== undefined) request.cursor = cursor
    const data = await kickRequest<{ clips?: RawClip[] | null; nextCursor?: string | null }>(request, signal)
    for (const raw of data.clips ?? []) {
      const clip = toClip(slug, raw)
      if (clip) out.set(clip.id, clip)
    }
    if (!data.nextCursor) break
    cursor = data.nextCursor
  }
  return [...out.values()]
}

// ---------------------------------------------------------------------------
// Chat history
// ---------------------------------------------------------------------------

export interface RawKickMessage {
  id?: string
  content?: string | null
  type?: string
  created_at?: string | null
  sender?: RawKickSender | null
  // An object on the socket, its JSON text in the history.
  metadata?: string | { original_sender?: { username?: string | null } | null } | null
}

export interface RawKickSender {
  id?: number
  username?: string | null
  slug?: string | null
  identity?: {
    color?: string | null
    badges?: { type?: string; text?: string | null; count?: number | null }[] | null
    badges_v2?:
      { name?: string; image_url?: string | null; metadata?: { level?: number } | null; selected?: boolean }[] | null
  } | null
}

/** One answer covers the five seconds from the requested moment on. */
export const HISTORY_WINDOW_S = 5

const videoStarts = new Map<string, Promise<number>>()

/** Start (unix seconds) of the broadcast behind a VOD key. */
function videoStart(channelId: number, id: string): Promise<number> {
  const known = videoStarts.get(id)
  if (known) return known
  const start = kickRequest<{ data?: RawVideo | null }>({ route: 'video', channelId, id }).then((body) => {
    const ms = Date.parse(body.data?.start_time ?? '')
    if (!Number.isFinite(ms)) throw new Error('kick: video without a start time')
    return Math.floor(ms / 1000)
  })
  videoStarts.set(id, start)
  start.catch(() => videoStarts.delete(id))
  return start
}

/** Chat of a past broadcast: `windows` answers' worth from `offset` seconds. */
export async function fetchKickHistory(
  videoKey: string,
  offset: number,
  windows: number,
  signal?: AbortSignal,
): Promise<{ offset: number; message: RawKickMessage }[]> {
  const m = /^kick:(\d+)\/([0-9a-f-]{36})$/.exec(videoKey)
  if (!m) throw new Error('invalid video id')
  const channelId = Number(m[1])
  const start = await videoStart(channelId, m[2])
  const pages = await Promise.all(
    Array.from({ length: windows }, (_, i) =>
      kickRequest<{ data?: { messages?: RawKickMessage[] | null } | null }>(
        { route: 'messages', channelId, startTime: start + offset + i * HISTORY_WINDOW_S },
        signal,
      ),
    ),
  )
  const out: { offset: number; message: RawKickMessage }[] = []
  for (const message of pages.flatMap((page) => page.data?.messages ?? [])) {
    const at = Date.parse(message.created_at ?? '')
    if (Number.isFinite(at)) out.push({ offset: Math.max(0, Math.floor(at / 1000) - start), message })
  }
  return out.sort((a, b) => a.offset - b.offset)
}

// ---------------------------------------------------------------------------
// Chatroom
// ---------------------------------------------------------------------------

/** The chat modes a channel record carries. */
export async function fetchKickChatroom(key: string, signal?: AbortSignal): Promise<RawChatroom> {
  return (await loadChannel(requireSlug(key), signal)).chatroom ?? {}
}

interface RawPin {
  message?: RawKickMessage | null
  pinned_by?: { slug?: string | null; username?: string | null } | null
}

export async function fetchKickPin(key: string, signal?: AbortSignal): Promise<PinnedChatMessageData[]> {
  const slug = requireSlug(key)
  const data = await kickRequest<{ pinned_message?: RawPin | null }>({ route: 'chatroom', slug }, signal)
  const message = data.pinned_message?.message
  if (!message?.id) return []
  const fragments = kickFragments(message.content ?? '')
  const sender = message.sender
  const by = data.pinned_message?.pinned_by
  return [
    {
      pinId: message.id,
      messageId: message.id,
      type: 'MOD',
      startsAt: '',
      updatedAt: '',
      endsAt: '',
      pinnedBy: { login: by?.slug ?? '', displayName: by?.username ?? '' },
      message: {
        sentAt: message.created_at ?? '',
        text: fragments.map((f) => f.text).join(''),
        fragments,
        sender: {
          login: sender?.slug ?? '',
          displayName: sender?.username ?? '',
          chatColor: sender?.identity?.color ?? '',
          badges: [],
        },
      },
    },
  ]
}

/** Split `[emote:<id>:<name>]` out of a message. */
export function kickFragments(content: string): { text: string; emoteId: string | null }[] {
  const out: { text: string; emoteId: string | null }[] = []
  let cursor = 0
  for (const m of content.matchAll(/\[emote:(\d+):([^\]]*)\]/g)) {
    if (m.index > cursor) out.push({ text: content.slice(cursor, m.index), emoteId: null })
    out.push({ text: m[2] || 'emote', emoteId: `${m[1]}|kick` })
    cursor = m.index + m[0].length
  }
  if (cursor < content.length) out.push({ text: content.slice(cursor), emoteId: null })
  return out
}
