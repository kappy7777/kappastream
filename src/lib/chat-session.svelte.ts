// One chat connection: Twitch IRC, or Kick's chat for a `kick:` channel. The
// host holds the socket (connection.ts). Used by BOTH chat surfaces:
//  - Multi-view keeps a SEPARATE ChatSession per source (each open tile, plus
//    a headless one per chat-only merged member) so switching chat tabs never
//    loses scrollback and each channel's ROOMSTATE / moderation / badges are
//    tracked independently.
//  - App.svelte's single-stream chat runs on ONE session (created per
//    channel-connect, socket-closed on a VOD/clip takeover via closeSocket,
//    disposed on disconnect) and hooks into it via the constructor option
//    onPrivmsg (mention notifications). The player starts in App.connect
//    itself, so chat status never gates the stream.
//
// Generation-coupled socket, exponential reconnect, channel+global emote
// load, parse-then-store with presentation gated at render time. It reuses
// the already-factored pure helpers: parseIrcEvent / mergeRoomState /
// composeUsernoticeFallback / DELETED_MESSAGE_CLASS from irc.ts and the emote
// loaders from emotes.ts.
//
// The message buffer + roomState + badge override are Svelte `$state` so any
// component reading the session renders reactively. The client-side mute
// list and the Tier 2 chat toggles (notice groups / roomstate indicator /
// moderation / bits) are applied at RENDER time by the shared ChatPane
// reading `settings` — the session always stores every event so flipping a
// toggle retroactively re-evaluates already-buffered messages.

import {
  parseIrcEvent,
  mergeRoomState,
  composeUsernoticeFallback,
  type BadgeInfo,
  type IrcEvent,
  type ParsedMessage,
  type RoomState,
} from './irc'
import {
  loadChannelEmotes,
  loadGlobalEmotes,
  buildEmoteMap,
  renderMessage,
  isEmoteOnly,
  parseTwitchEmoteTag,
  type Emote,
  type RenderedMessagePart,
} from './emotes'
import { connect, type Connection, type ConnectionHandlers } from './connection'
import { fetchChannelBadges } from './channel-data'
import { platformOf } from './channel-name'
import { fetchKickChatroom } from './kick'
import { refreshKickBadges } from './kick-badges.svelte.ts'
import { kickRoomState, openKickChat, parseKickEvent } from './kick-chat'
import { noteChatMessage, noteChatRaid } from './chat-pulse.svelte'
import { t } from './i18n/index.svelte'

export interface ChatMessage {
  kind: 'message' | 'notice'
  id: string
  username: string
  color: string
  raw: string
  parts: RenderedMessagePart[]
  badges: BadgeInfo[]
  isAction: boolean
  emoteOnly: boolean
  timestamp: number
  bits: number | null
  userId: string | null
  login: string | null
  deleted: boolean
  deletedReason: string | null
  systemText: string | null
  noticeMsgId: string | null
}

export type ChatConnectionStatus = 'idle' | 'connecting' | 'connected' | 'disconnected'

export interface ChatSessionOptions {
  /**
   * Fires for every accepted PRIVMSG (after it was buffered). The
   * single-stream App uses it for mention notifications; multi-view passes
   * nothing.
   */
  onPrivmsg?: (ev: ParsedMessage) => void
}

const MAX_BUFFER = 500
// While the pane is scrolled UP reading history, a front trim would slide the
// visible text away (WebKitGTK and WKWebView have no scroll anchoring), so the
// buffer holds the trim at this higher ceiling instead and trims back to
// MAX_BUFFER once the pane follows the bottom again.
const MAX_BUFFER_HELD = 2000
// Reconnect backoff: 1 s doubling to a 30 s cap — and retries FOREVER. Chat
// is core, so an outage longer than the backoff keeps retrying at the cap
// (the window 'online' event below short-circuits it the moment the network
// returns) instead of giving up after a fixed budget and leaving the pane
// frozen until the channel is re-clicked.
const RECONNECT_BASE_MS = 1_000
const RECONNECT_MAX_MS = 30_000
// Past this many attempts (~3 minutes of failures) the status flips from
// 'connecting' to 'disconnected' so the UI can say the connection is LOST —
// while the retries themselves continue exactly as before.
const RECONNECT_DISCONNECTED_ATTEMPTS = 10
export class ChatSession {
  readonly channel: string
  private readonly opts: ChatSessionOptions

  messages: ChatMessage[] = $state([])
  status: ChatConnectionStatus = $state('idle')
  emoteStatus: 'idle' | 'loading' | 'ready' | 'error' = $state('idle')
  roomState: RoomState = $state({})
  /** Per-channel custom subscriber/founder badge art (setID -> {version -> uuid}). */
  badgeOverride: Record<string, Record<string, string>> | null = $state(null)

  private connection: Connection | null = null
  // Kick publishes some notices on two of the subscribed channels.
  private seenNotices: string[] = []
  private generation = 0
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private emoteAbort: AbortController | null = null
  private onlineListener: (() => void) | null = null
  // Third-party emote map for the renderer. Public + $state so the pinned-
  // message banner — which renders through renderMessage at render time —
  // re-resolves when the channel's emotes land (message parts are baked on
  // arrival and are unaffected by the reactivity).
  thirdParty = $state(new Map<string, Emote>())
  /**
   * Trim hold requested by the rendering pane: true while the user is
   * scrolled UP reading history, so push() caps the buffer at
   * MAX_BUFFER_HELD instead of MAX_BUFFER (a front trim would slide the
   * visible text up one line per incoming message on the WebKit engines,
   * which have no scroll anchoring). Plain field on purpose — nothing
   * renders it; it is imperative plumbing between the pane's follow state
   * and the socket-driven push path.
   */
  holdTrim = false
  private badgeToken = 0
  private disposed = false

  constructor(channel: string, opts: ChatSessionOptions = {}) {
    this.channel = channel.toLowerCase()
    this.opts = opts
  }

  start(): void {
    if (this.disposed) return
    this.generation++
    this.reconnectAttempts = 0
    this.status = 'connecting'
    const gen = this.generation
    this.emoteAbort?.abort()
    this.emoteAbort = new AbortController()
    this.emoteStatus = 'loading'
    void this.loadEmotes(gen, this.emoteAbort.signal)
    void this.loadBadges(gen)
    this.openSocket(gen)
    // Reconnect at once when the network comes back: the backoff may be
    // sitting at its 30 s cap. Registered once for the session's lifetime;
    // removed in dispose().
    if (!this.onlineListener) {
      this.onlineListener = () => this.reconnectNow()
      window.addEventListener('online', this.onlineListener)
    }
  }

  /**
   * Close the IRC socket and cancel any pending reconnect WITHOUT
   * invalidating in-flight emote/badge loads. The VOD/clip takeover path
   * keeps the session referenced precisely so its third-party emote map
   * (and badge art) keeps feeding the VOD chat renderer once those loads
   * land — dispose() would abort them, and a VOD opened right after joining
   * would replay without either.
   */
  closeSocket(): void {
    this.reconnectAttempts = 0
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.connection?.close()
    this.connection = null
    this.status = 'idle'
  }

  dispose(): void {
    this.disposed = true
    this.generation++ // invalidate any in-flight callback
    this.emoteAbort?.abort()
    this.emoteAbort = null
    if (this.onlineListener) {
      window.removeEventListener('online', this.onlineListener)
      this.onlineListener = null
    }
    this.closeSocket()
  }

  /** The network came back. A connection that looks open has most likely died
   *  with the old one, which the host notices only after a minute of silence,
   *  and a fresh one is cheap. */
  private reconnectNow(): void {
    if (this.disposed || this.status === 'idle') return
    if (this.connection) {
      if (this.status !== 'connected') return
      this.connection.close()
      this.connection = null
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.reconnectAttempts = 0
    this.status = 'connecting'
    this.openSocket(this.generation)
  }

  private scheduleReconnect(gen: number): void {
    if (gen !== this.generation || this.disposed) return
    if (this.reconnectTimer) return
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** this.reconnectAttempts)
    this.reconnectAttempts++
    // 'connecting' while the outage still looks like a blip; once it has
    // dragged past RECONNECT_DISCONNECTED_ATTEMPTS the status says LOST —
    // the retries continue at the 30 s cap either way.
    this.status = this.reconnectAttempts >= RECONNECT_DISCONNECTED_ATTEMPTS ? 'disconnected' : 'connecting'
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (gen !== this.generation || this.disposed) return
      this.openSocket(gen)
    }, delay)
  }

  private openSocket(gen: number): void {
    if (gen !== this.generation || this.disposed) return
    const onKick = platformOf(this.channel) === 'kick'
    const isCurrent = () => gen === this.generation && this.connection === connection && !this.disposed
    const handlers: ConnectionHandlers = {
      onopen: () => {
        if (!isCurrent()) return
        this.reconnectAttempts = 0
        this.status = 'connected'
        if (onKick) {
          void this.loadKickRoom(gen)
          void refreshKickBadges()
        }
      },
      onlines: (text) => {
        if (isCurrent()) this.handleLines(text)
      },
      onevent: (name, data) => {
        if (isCurrent()) this.handleKickEvent(name, data)
      },
      onclose: () => {
        if (!isCurrent()) return
        this.connection = null
        this.scheduleReconnect(gen)
      },
    }
    const connection = onKick
      ? openKickChat(this.channel, handlers)
      : connect('twitch_chat_open', () => ({ channel: this.channel }), handlers)
    this.connection = connection
  }

  /** Twitch announces the chat modes on join; Kick has to be asked. */
  private async loadKickRoom(gen: number): Promise<void> {
    try {
      const room = await fetchKickChatroom(this.channel)
      if (gen !== this.generation || this.disposed) return
      this.roomState = mergeRoomState(this.roomState, kickRoomState(room, this.channel))
    } catch {
      /* the next change event brings them */
    }
  }

  private handleKickEvent(name: string, data: string): void {
    const ev = parseKickEvent(name, data, this.channel)
    switch (ev?.type) {
      case 'message':
        this.onPrivmsg(ev.message)
        break
      case 'deleted':
        this.markDeleted(ev.messageId, t('mod_messageDeleted'))
        break
      case 'banned':
        this.onClearchat(ev.userId, ev.seconds)
        break
      case 'cleared':
        this.onClearchat(null, null)
        break
      case 'room':
        this.roomState = mergeRoomState(this.roomState, ev.room)
        break
      case 'notice':
        if (this.seenNotices.includes(ev.id)) break
        this.seenNotices = [...this.seenNotices.slice(-49), ev.id]
        this.onUsernotice(ev.notice)
        break
    }
  }

  private async loadEmotes(gen: number, signal: AbortSignal): Promise<void> {
    try {
      const [channelRes, globalRes] = await Promise.all([
        loadChannelEmotes(this.channel, signal),
        loadGlobalEmotes(signal, platformOf(this.channel)),
      ])
      if (signal.aborted || gen !== this.generation || this.disposed) return
      this.thirdParty = buildEmoteMap([...channelRes.emotes, ...globalRes.emotes])
      // 'error' means the emote system is unreachable, not "this channel has
      // no third-party emotes": a 404 or an empty payload is a SUCCESS (the
      // providers answered). Only when EVERY provider request — channel and
      // global — failed does the banner deserve to show.
      this.emoteStatus = channelRes.allFailed && globalRes.allFailed ? 'error' : 'ready'
    } catch {
      if (!signal.aborted && gen === this.generation && !this.disposed) this.emoteStatus = 'error'
    }
  }

  private async loadBadges(gen: number): Promise<void> {
    // Clear immediately so a previous channel's custom badges never bleed in
    // (a ChatSession is per-channel so this is mostly defensive, but the fetch
    // is async and the tile could be replaced before it lands).
    this.badgeOverride = null
    const myToken = ++this.badgeToken
    try {
      const override = await fetchChannelBadges(this.channel)
      if (myToken !== this.badgeToken || gen !== this.generation || this.disposed) return
      this.badgeOverride = override
    } catch {
      /* leave null -> global default badges */
    }
  }

  private handleLines(text: string): void {
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line) continue
      const ev: IrcEvent | null = parseIrcEvent(line)
      if (!ev) continue
      if (ev.channel !== this.channel) continue
      switch (ev.type) {
        case 'PRIVMSG':
          this.onPrivmsg(ev)
          break
        case 'USERNOTICE':
          this.onUsernotice(ev)
          break
        case 'ROOMSTATE':
          this.roomState = mergeRoomState(this.roomState, ev)
          break
        case 'CLEARMSG':
          this.markDeleted(ev.targetMsgId, t('mod_messageDeleted'))
          break
        case 'CLEARCHAT':
          this.onClearchat(ev.targetUserId, ev.banDuration)
          break
      }
    }
  }

  private onPrivmsg(ev: ParsedMessage): void {
    const parts = renderMessage({ message: ev.message, thirdParty: this.thirdParty, twitchRanges: ev.twitchEmotes })
    const emoteOnly = isEmoteOnly(parts)
    this.push({
      kind: 'message',
      id: ev.id || crypto.randomUUID(),
      username: ev.displayName,
      color: ev.color,
      raw: ev.message,
      parts,
      badges: ev.badges,
      isAction: ev.isAction,
      emoteOnly,
      timestamp: ev.timestamp,
      bits: ev.bits,
      userId: ev.userId,
      login: ev.username,
      deleted: false,
      deletedReason: null,
      systemText: null,
      noticeMsgId: null,
    })
    noteChatMessage(this.channel)
    this.opts.onPrivmsg?.(ev)
  }

  private onUsernotice(ev: Extract<IrcEvent, { type: 'USERNOTICE' }>): void {
    const systemText = ev.systemMsg || composeUsernoticeFallback(ev.msgId, ev.tags)
    let parts: RenderedMessagePart[] = []
    if (ev.message) {
      parts = renderMessage({
        message: ev.message,
        thirdParty: this.thirdParty,
        twitchRanges: parseTwitchEmoteTag(ev.emotes, ev.message),
      })
    }
    this.push({
      kind: 'notice',
      id: crypto.randomUUID(),
      username: ev.login ?? '',
      color: '#ffffff',
      raw: ev.message ?? '',
      parts,
      badges: [],
      isAction: false,
      emoteOnly: false,
      timestamp: Date.now(),
      bits: null,
      userId: null,
      login: ev.login,
      deleted: false,
      deletedReason: null,
      systemText,
      noticeMsgId: ev.msgId,
    })
    if (ev.msgId === 'raid') noteChatRaid(this.channel)
  }

  /** Strike a user's messages, or everyone's. `seconds` null = a ban. */
  private onClearchat(userId: string | null, seconds: number | null): void {
    if (userId === null) {
      for (const m of this.messages) if (m.kind === 'message') this.markEntryDeleted(m, t('mod_chatCleared'))
      return
    }
    const reason = seconds !== null ? t('mod_timedOut', { n: seconds }) : t('mod_banned')
    for (const m of this.messages) if (m.kind === 'message' && m.userId === userId) this.markEntryDeleted(m, reason)
  }

  private markDeleted(targetMsgId: string, reason: string): void {
    if (!targetMsgId) return
    for (const m of this.messages) if (m.kind === 'message' && m.id === targetMsgId) this.markEntryDeleted(m, reason)
  }

  private markEntryDeleted(m: ChatMessage, reason: string): void {
    if (m.deleted) return
    m.deleted = true
    m.deletedReason = reason
  }

  private push(m: ChatMessage): void {
    this.messages.push(m)
    const cap = this.holdTrim ? MAX_BUFFER_HELD : MAX_BUFFER
    if (this.messages.length > cap) this.messages.splice(0, this.messages.length - cap)
  }

  /**
   * The pane reports its follow state here. Releasing the hold trims an
   * over-cap buffer back to MAX_BUFFER immediately — the pane is following
   * the bottom again, so dropping the oldest entries is invisible.
   */
  setHoldTrim(hold: boolean): void {
    if (this.holdTrim === hold) return
    this.holdTrim = hold
    if (!hold && this.messages.length > MAX_BUFFER) {
      this.messages.splice(0, this.messages.length - MAX_BUFFER)
    }
  }
}
