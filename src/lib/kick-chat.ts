/*
 * Kick chat: the connection (held by the host, see kick_chat.rs) and the
 * translation of its events into the ones ChatSession already handles for
 * Twitch. Pure functions plus one thin connection wrapper; reconnecting stays
 * with ChatSession.
 */

import { Channel, invoke } from '@tauri-apps/api/core'
import type { EmoteRange } from './emotes'
import { t } from './i18n/index.svelte'
import { normalizeColor, type BadgeInfo, type ParsedMessage, type RoomstateEvent, type UsernoticeEvent } from './irc'
import { kickBadgeImage, kickFragments, kickIdentity, type RawChatroom, type RawKickMessage } from './kick'

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

// A message names a standard badge only by its kind, so Kick's drawings of
// them ship with the app (scripts/generate-kick-badges.mjs). Unknown kinds are
// dropped, as on Twitch.
const BADGE_ART = new Set([
  'broadcaster',
  'moderator',
  'vip',
  'og',
  'founder',
  'subscriber',
  'verified',
  'staff',
  'sidekick',
  'bot',
])
// The gifter badge changes with the number of gifts.
const GIFT_TIERS = [
  5000, 4000, 3000, 2000, 1000, 950, 900, 850, 800, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 250, 200, 150,
  100, 50, 25, 10, 5, 1,
]

function badgeArt(type: string, count: number): string | null {
  if (type === 'sub_gifter') return `/kick-badges/sub_gifter-${GIFT_TIERS.find((n) => count >= n) ?? 1}.svg`
  return BADGE_ART.has(type) ? `/kick-badges/${type}.svg` : null
}

function badgesOf(message: RawKickMessage): BadgeInfo[] {
  const identity = message.sender?.identity
  const out: BadgeInfo[] = []
  for (const b of identity?.badges ?? []) {
    const imageUrl = b.type ? badgeArt(b.type, b.count ?? 1) : null
    if (!b.type || !imageUrl) continue
    const label = b.text || b.type
    out.push({
      id: b.type,
      version: String(b.count ?? 1),
      label: b.count ? `${label} (${b.count})` : label,
      imageUrl,
    })
  }
  for (const b of identity?.badges_v2 ?? []) {
    const imageUrl = b.name && b.selected !== false ? kickBadgeImage(b.image_url) : null
    if (!b.name || !imageUrl) continue
    const level = b.metadata?.level
    const version = String(level ?? 1)
    if (out.some((known) => known.id === b.name && known.version === version)) continue
    out.push({ id: b.name, version, label: level === undefined ? b.name : `${b.name} ${level}`, imageUrl })
  }
  return out
}

/** The name a reply is addressed to, '' when it is no reply. */
function repliedTo(message: RawKickMessage): string {
  if (message.type !== 'reply') return ''
  let metadata = message.metadata
  if (typeof metadata === 'string') {
    try {
      metadata = JSON.parse(metadata) as Exclude<RawKickMessage['metadata'], string>
    } catch {
      return ''
    }
  }
  return metadata?.original_sender?.username ?? ''
}

export function parseKickMessage(message: RawKickMessage, channel: string): ParsedMessage | null {
  if (!message.id || !message.sender) return null
  const { sender } = message
  const login = (sender.slug || sender.username || '').toLowerCase()
  // Twitch puts the addressed name into the text; Kick keeps it apart.
  const target = repliedTo(message)
  let text = target ? `@${target} ` : ''
  const ranges: EmoteRange[] = []
  for (const fragment of kickFragments(message.content ?? '')) {
    if (fragment.emoteId) {
      ranges.push({ start: text.length, end: text.length + fragment.text.length - 1, id: fragment.emoteId })
    }
    text += fragment.text
  }
  const rawColor = sender.identity?.color || null
  return {
    id: message.id,
    channel,
    username: login,
    displayName: sender.username || login,
    color: normalizeColor(rawColor ?? undefined, login),
    message: text,
    rawColor,
    isAction: false,
    twitchEmotes: ranges,
    badges: badgesOf(message),
    timestamp: Date.parse(message.created_at ?? '') || Date.now(),
    userId: sender.id === undefined ? null : String(sender.id),
    bits: null,
  }
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

type ChatModes = Omit<RawChatroom, 'id'>
type RawChatMode = RawChatroom['slow_mode']

function isOn(mode: RawChatMode): boolean | null {
  if (mode === undefined) return null
  return typeof mode === 'boolean' ? mode : mode.enabled === true
}

/** Chat modes from a channel record or a ChatroomUpdatedEvent. */
export function kickRoomState(room: ChatModes, channel: string): RoomstateEvent {
  const followers = isOn(room.followers_mode)
  const slow = isOn(room.slow_mode)
  const followMinutes =
    typeof room.followers_mode === 'object' ? room.followers_mode.min_duration : room.following_min_duration
  const slowSeconds = typeof room.slow_mode === 'object' ? room.slow_mode.message_interval : room.message_interval
  return {
    type: 'ROOMSTATE',
    channel,
    emoteOnly: isOn(room.emotes_mode),
    followersOnly: followers === null ? null : followers ? (followMinutes ?? 0) : -1,
    subsOnly: isOn(room.subscribers_mode),
    slow: slow === null ? null : slow ? Math.max(1, slowSeconds ?? 1) : 0,
    r9k: null,
  }
}

export type KickEvent =
  | { type: 'message'; message: ParsedMessage }
  | { type: 'deleted'; messageId: string }
  /** `seconds` null = for good. */
  | { type: 'banned'; userId: string; seconds: number | null }
  | { type: 'cleared' }
  | { type: 'room'; room: RoomstateEvent }
  /** `id` tells repeats of the same event on two channels apart. */
  | { type: 'notice'; id: string; notice: UsernoticeEvent }

function notice(
  channel: string,
  msgId: string,
  login: string,
  tags: Record<string, string> = {},
  systemMsg = '',
  message = '',
): UsernoticeEvent {
  return {
    type: 'USERNOTICE',
    channel,
    msgId,
    systemMsg,
    login: login || null,
    tags: { login, ...tags },
    message: message || null,
    emotes: undefined,
  }
}

interface RawEvent extends RawKickMessage, ChatModes {
  // MessageDeletedEvent
  message?: string | { id?: string } | null
  // UserBannedEvent; the duration is in minutes
  user?: { id?: number } | null
  permanent?: boolean
  duration?: number | null
  // GiftedSubscriptionsEvent
  correlation_id?: string
  gifter_username?: string | null
  gifted_usernames?: string[] | null
  // SubscriptionEvent
  username?: string | null
  months?: number | null
  // StreamHostEvent
  host_username?: string | null
  number_viewers?: number | null
  optional_message?: string | null
  // KicksGifted
  gift_transaction_id?: string
  gift?: { name?: string | null; amount?: number | null } | null
}

/** One chat event in app terms; null for one the app has no use for. */
export function parseKickEvent(name: string, data: string, channel: string): KickEvent | null {
  let raw: RawEvent
  try {
    raw = JSON.parse(data) as RawEvent
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  switch (name) {
    case 'ChatMessageEvent': {
      const message = parseKickMessage(raw, channel)
      return message && { type: 'message', message }
    }
    case 'MessageDeletedEvent': {
      const messageId = typeof raw.message === 'object' ? raw.message?.id : undefined
      return messageId ? { type: 'deleted', messageId } : null
    }
    case 'UserBannedEvent': {
      if (raw.user?.id === undefined) return null
      const seconds = raw.permanent || !raw.duration ? null : raw.duration * 60
      return { type: 'banned', userId: String(raw.user.id), seconds }
    }
    case 'ChatroomClearEvent':
      return { type: 'cleared' }
    case 'ChatroomUpdatedEvent':
      return { type: 'room', room: kickRoomState(raw, channel) }
    case 'SubscriptionEvent': {
      const login = raw.username ?? ''
      const msgId = (raw.months ?? 1) > 1 ? 'resub' : 'sub'
      return { type: 'notice', id: `${msgId}:${login}:${raw.months ?? 1}`, notice: notice(channel, msgId, login) }
    }
    case 'GiftedSubscriptionsEvent': {
      const login = raw.gifter_username ?? ''
      const gifted = raw.gifted_usernames ?? []
      const single = gifted.length === 1
      return {
        type: 'notice',
        id: raw.correlation_id ?? `gift:${login}:${gifted.join()}`,
        notice: notice(
          channel,
          single ? 'subgift' : 'submysterygift',
          login,
          single ? { 'msg-param-recipient-display-name': gifted[0] } : {},
        ),
      }
    }
    case 'StreamHostEvent': {
      const login = raw.host_username ?? ''
      const viewers = String(raw.number_viewers ?? '?')
      return {
        type: 'notice',
        id: `host:${login}:${viewers}`,
        notice: notice(channel, 'raid', login, { 'msg-param-viewerCount': viewers }, '', raw.optional_message ?? ''),
      }
    }
    case 'KicksGifted': {
      const login = raw.sender?.username ?? ''
      const text = t('irc_kicksGifted', {
        login: login || t('irc_someone'),
        amount: raw.gift?.amount ?? 1,
        gift: raw.gift?.name ?? '',
      })
      const message = typeof raw.message === 'string' ? raw.message : ''
      return {
        type: 'notice',
        id: raw.gift_transaction_id ?? `kicks:${login}:${raw.created_at ?? ''}`,
        notice: notice(channel, 'kicksgifted', login, {}, text, message),
      }
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

type Frame = { type: 'open' } | { type: 'event'; name: string; data: string } | { type: 'closed'; error: string }

export interface KickChatHandlers {
  onopen: () => void
  onevent: (name: string, data: string) => void
  /** Ended or never opened. Not called after close(). */
  onclose: () => void
}

let lastSession = 0

/** Open one chat connection. */
export function openKickChat(channel: string, handlers: KickChatHandlers): { close: () => void } {
  const session = ++lastSession
  let closed = false
  const end = (): void => {
    if (closed) return
    closed = true
    handlers.onclose()
  }
  void (async () => {
    try {
      const { channelId, chatroomId } = await kickIdentity(channel)
      if (closed) return
      const onFrame = new Channel<Frame>()
      onFrame.onmessage = (frame) => {
        if (closed) return
        if (frame.type === 'open') handlers.onopen()
        else if (frame.type === 'event') handlers.onevent(frame.name, frame.data)
        else end()
      }
      // A fresh id per connection: Kick's server wants one, and a lasting one
      // would tie the visits together.
      const clientId = crypto.randomUUID()
      await invoke('kick_chat_open', { session, clientId, channelId, chatroomId, onFrame })
      // close() ran while the host was opening.
      if (closed) void invoke('kick_chat_close', { session })
    } catch {
      end()
    }
  })()
  return {
    close: () => {
      if (closed) return
      closed = true
      void invoke('kick_chat_close', { session }).catch(() => {})
    },
  }
}
