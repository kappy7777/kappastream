// One hls.js playback engine — the attach / manifest-timeout / stall-recovery
// / teardown machinery shared by every video surface (App.svelte's live +
// VOD paths, Tile.svelte, PipWindow.svelte). Modelled
// on ChatSession (chat-session.svelte.ts): each video SURFACE constructs one
// session, couples in via the attach options (a staleness predicate, error
// formatting, status callbacks) and disposes it when the surface unmounts.
//
// MECHANISM lives here; POLICY stays at the call sites. The live path (which
// URL, quality fallbacks, playerStatus transitions), the VOD path
// (non-low-latency config, no generation coupling, resume callbacks) and the
// clip path (a plain MP4 without hls.js, or HLS like a VOD) are genuinely
// different policies over this one shared mechanism. Do NOT fold them into one
// mega-attach with mode flags.
//
// Error strings are produced BY THE CALL SITE (formatError / staleError /
// errorPrefix) so each surface keeps its exact historical strings.

import Hls from 'hls.js'
import { invoke } from '@tauri-apps/api/core'
import { buildHlsConfig } from './hls-config'
import { isFatalNetworkishError, liveEdgeSeekTarget, STALL_RECOVER_GRACE_MS } from './playback'
import { stream } from './outside'
import { installedStreamlinkVersion, streamlinkFloorHint } from './streamlink-floor'
import type { MpvBackend, MpvMediaKind } from './video-backend'

const MANIFEST_TIMEOUT_MS = 20_000

/**
 * The one stale-attach error string, shared by every call site (App's
 * historical form — the more descriptive of the two pre-refactor variants;
 * Tile's shorter 'stale' was never displayed anywhere).
 */
export const STALE_STREAM_REQUEST = 'stale stream request'

/**
 * The one fatal hls.js error string: the networkish or generic prefix chosen
 * by isFatalNetworkishError, with the (details) suffix. Unified on App's
 * historical form — Tile's copy dropped the suffix, but these strings only
 * ever reach error state/console, so the more informative form wins.
 */
export function formatFatalHlsError(data: HlsErrorData): string {
  return isFatalNetworkishError(data)
    ? 'network/manifest error: ' + data.type + ' (' + (data.details ?? '') + ')'
    : 'hls error: ' + data.type + ' (' + (data.details ?? '') + ')'
}

export type PlaybackAttachResult = { ok: true } | { ok: false; error: string }

export type ResolveLiveResult =
  { ok: true; url: string } | { ok: false; offline: boolean; unavailable?: boolean; error?: string }

/**
 * resolve_stream invoke wrapper + payload normalization. POLICY (quality
 * fallback, offline handling, error surfacing) stays at the call sites.
 */
export async function resolveLiveStream(channel: string, q: string, lowLatency: boolean): Promise<ResolveLiveResult> {
  type ResolveRaw = {
    ok?: boolean
    url?: string | null
    offline?: boolean
    error?: string | null
    unavailable?: boolean
    quality?: string | null
  }
  let raw: ResolveRaw
  try {
    raw = (await invoke('resolve_stream', { channel, quality: q, lowLatency })) as ResolveRaw
  } catch (err) {
    const msg = typeof err === 'string' ? err : err instanceof Error ? err.message : JSON.stringify(err)
    return { ok: false, offline: false, error: 'invoke failed: ' + msg }
  }
  if (raw.offline) return { ok: false, offline: true }
  if (!raw.ok || !raw.url) {
    const unavailable = raw.unavailable === true
    const base = raw.error ?? 'unknown resolve error'
    // An old streamlink explains most resolve failures; an unavailable
    // stream has its own (accurate) message, so it stays undecorated.
    const hint = unavailable ? null : streamlinkFloorHint(installedStreamlinkVersion(), channel)
    return {
      ok: false,
      offline: false,
      unavailable,
      error: hint ? `${base}\n${hint}` : base,
    }
  }
  return { ok: true, url: raw.url }
}

/** The shape hls.js hands to its ERROR listeners (structural subset). */
export interface HlsErrorData {
  fatal: boolean
  type: string
  details?: string
}

export interface AttachHlsOptions {
  video: HTMLVideoElement
  /** As resolved by the host. */
  url: string
  /** Drives buildHlsConfig: live callers pass settings.lowLatency, VOD passes false. */
  lowLatency: boolean
  /** The recording this is, if it is one (see PlaybackSession.vodId). */
  vodId?: string
  /** Staleness predicate, captured per attach (generation + channel/quality policy stays at the call site). */
  isCurrent: () => boolean
  /**
   * Optional override of the unified fatal-error string. Exists ONLY for the
   * VOD path, whose historical shape ('media error: <type>') is a genuinely
   * different error taxonomy, not cosmetic drift. Live surfaces (App, Tile,
   * PiP) must not pass it — they get formatFatalHlsError.
   */
  formatFatalError?: (data: HlsErrorData) => string
  /** Fires after the staleness check passes on MANIFEST_PARSED (e.g. status → loading). */
  onManifestParsed?: () => void
  /** Fires when the autoplay play() resolves and the attach is still current. */
  onPlayed?: () => void
  /** Fires when play() is blocked and the attach is still current. */
  onPlayBlocked?: () => void
  /**
   * Fires when a FATAL error destroys an attach that already resolved ok —
   * playback started, then the playlist 404'd (the broadcast ended), the
   * network dropped, or fragment retries ran out. The instance is destroyed
   * and the session's hls reference cleared before the callback runs;
   * `error` is the same string a load-time failure would resolve with.
   * Gated on isCurrent like every other callback: a superseded surface
   * hears nothing.
   */
  onFatalAfterStart?: (error: string) => void
}

/** Options for scheduleStallRecover — mirrors the attach API's callback names. */
export interface StallRecoverOptions {
  /**
   * Fires when the recovery play() is REFUSED. App and Tile pass nothing
   * (their visible control bar lets the user just press play); PiP routes it
   * to its tap-for-sound prompt, like every other refused play there.
   */
  onPlayBlocked?: () => void
}

export interface AttachNativeOptions {
  /** Optional staleness check applied AFTER play() resolves (live paths). */
  isCurrent?: () => boolean
  /**
   * Prefix for the play-failure error (call-site string, includes the
   * separator). Optional: PiP's native fallback has no error-string policy
   * (it shows a gesture button instead of an error message).
   */
  errorPrefix?: string
  /** Fires after the staleness check passes (call-site status transition). */
  onPlayed?: () => void
  /** The recording this is, if it is one (see PlaybackSession.vodId). */
  vodId?: string
}

/** Options for the native-engine (mpv) attach. */
export interface AttachMpvOptions {
  /** As resolved by the host, which turns it into what mpv opens. */
  url: string
  kind: MpvMediaKind
  /** mpv hwdec mode from the settings. */
  hwdec: string
  /** Resume position for VODs. */
  startAt?: number
  /**
   * Load-time audio state (passed through to mpv_load). Tiles pass the
   * model-driven values — see MpvLoadOptions.
   */
  volume?: number
  muted?: boolean
  /** Media title for the desktop's media widgets (MPRIS xesam:title). */
  title?: string
  /** The recording this is, if it is one (see PlaybackSession.vodId). */
  vodId?: string
}

/**
 * hls.js with a live position that is never behind the picture.
 *
 * A picture a few milliseconds past the end of the playlist counts as outside
 * of it for hls.js, which then goes back to its live position. While a
 * broadcast stands still that repeats: the last seconds play over and over.
 * Without a position it stays where it is and goes on with the next segment.
 */
class ForwardHls extends Hls {
  override get liveSyncPosition(): number | null {
    const position = super.liveSyncPosition
    return position !== null && position < (this.media?.currentTime ?? 0) ? null : position
  }
}

export class PlaybackSession {
  /**
   * Deliberate-pause flag: set by the call site BEFORE pausing so its own
   * pause handler can distinguish a user pause from a stall-induced one
   * (webkit2gtk pauses on underrun). Owned here so every surface shares one
   * discipline; not reactive — only the pause handler reads it.
   */
  userPaused = false
  /**
   * Monotonic staleness counter for THIS surface. Bumped by teardown() and
   * by nextGeneration() (the call site's "new load starts" bump). Call sites
   * build their isCurrent predicate over it.
   */
  generation = 0
  /**
   * The recording whose media is attached, null for anything else. A call site
   * knows what it wants to play long before that is on screen; until then the
   * position read from the player belongs to the source before.
   */
  vodId: string | null = null

  private hls: Hls | null = null
  /**
   * The native backend whose load is current, if any — set by attachMpv on a
   * successful load, stopped (which hides the native surface) by teardown.
   * The HTML attaches clear the reference without stopping anything, so an
   * engine flip relies on the call site's teardown to stop a previously
   * loaded engine.
   */
  private mpvBackend: MpvBackend | null = null
  private stallTimer: ReturnType<typeof setTimeout> | null = null
  private cancelPendingAttach: (() => void) | null = null
  private disposed = false

  /** Invalidate all in-flight work and hand out the new generation token. */
  nextGeneration(): number {
    return ++this.generation
  }

  attachHls(opts: AttachHlsOptions): Promise<PlaybackAttachResult> {
    if (this.disposed) return Promise.resolve({ ok: false, error: 'session disposed' })
    this.clearStallRecover()
    this.mpvBackend = null
    this.vodId = null
    // Defensive destroy of a previous instance (a no-op when the call site
    // tore down first, as the VOD path does).
    if (this.hls) {
      try {
        this.hls.destroy()
      } catch {
        /* ignore */
      }
      this.hls = null
    }
    const instance = new ForwardHls(buildHlsConfig(opts.lowLatency))
    this.hls = instance
    return new Promise((resolve) => {
      let done = false
      // Local timeout handle (like the historical copies' variable). It is
      // cleared by finish; teardown cancels a still-pending attach through
      // the cancel hook, which runs finish.
      let to: ReturnType<typeof setTimeout> | null = null
      const finish = (r: PlaybackAttachResult): void => {
        if (done) return
        done = true
        if (to) {
          clearTimeout(to)
          to = null
        }
        if (this.cancelPendingAttach === cancel) this.cancelPendingAttach = null
        resolve(r)
      }
      // Cancellation hook (teardown resolves a still-pending attach with the
      // stale error instead of leaving it hanging on a destroyed instance).
      const cancel = () => finish({ ok: false, error: STALE_STREAM_REQUEST })
      this.cancelPendingAttach = cancel

      instance.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!opts.isCurrent()) {
          finish({ ok: false, error: STALE_STREAM_REQUEST })
          return
        }
        this.vodId = opts.vodId ?? null
        opts.onManifestParsed?.()
        void opts.video
          .play()
          .then(() => {
            if (opts.isCurrent()) opts.onPlayed?.()
          })
          .catch(() => {
            if (opts.isCurrent()) opts.onPlayBlocked?.()
          })
        finish({ ok: true })
      })

      // hls.js re-attaches the element itself when a codec change needs a new
      // MediaSource, and that leaves it paused.
      let attached = false
      instance.on(Hls.Events.MEDIA_ATTACHED, () => {
        if (attached && !this.userPaused && opts.isCurrent()) {
          void opts.video.play().catch(() => {
            if (opts.isCurrent()) opts.onPlayBlocked?.()
          })
        }
        attached = true
      })

      instance.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return
        try {
          instance.destroy()
        } catch {
          /* ignore */
        }
        // The destroyed instance must stop looking alive: a stale reference
        // here kept stall recovery arming (and seeking) against the emptied
        // element and made a later attach/teardown destroy it a second time.
        if (this.hls === instance) this.hls = null
        this.clearStallRecover()
        if (done) {
          // The attach already resolved — a mid-playback death the caller
          // can only hear about through the after-start callback.
          if (opts.isCurrent()) {
            opts.onFatalAfterStart?.(opts.formatFatalError?.(data) ?? formatFatalHlsError(data))
          }
          return
        }
        if (!opts.isCurrent()) {
          finish({ ok: false, error: STALE_STREAM_REQUEST })
          return
        }
        finish({ ok: false, error: opts.formatFatalError?.(data) ?? formatFatalHlsError(data) })
      })

      instance.loadSource(opts.url)
      instance.attachMedia(opts.video)

      to = setTimeout(() => {
        to = null
        if (!done) {
          try {
            instance.destroy()
          } catch {
            /* ignore */
          }
          if (this.hls === instance) this.hls = null
          finish({ ok: false, error: 'timeout waiting for manifest' })
        }
      }, MANIFEST_TIMEOUT_MS)
    })
  }

  /** The `canPlayType('application/vnd.apple.mpegurl')` fallback branch. */
  async attachNative(video: HTMLVideoElement, url: string, opts: AttachNativeOptions): Promise<PlaybackAttachResult> {
    if (this.disposed) return { ok: false, error: 'session disposed' }
    this.mpvBackend = null
    this.vodId = null
    video.src = stream(url)
    try {
      await video.play()
      if (opts.isCurrent && !opts.isCurrent()) return { ok: false, error: STALE_STREAM_REQUEST }
      this.vodId = opts.vodId ?? null
      opts.onPlayed?.()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (opts.errorPrefix ?? '') + (err as Error).message }
    }
  }

  /**
   * Attach through the native engine: loadfile on the resolved URL and show
   * the native surface. The hls-only
   * stall recovery is deliberately NOT armed on this path — mpv recovers
   * its own underruns. A failed load clears the association so teardown
   * won't hide a surface that never showed.
   */
  async attachMpv(backend: MpvBackend, opts: AttachMpvOptions): Promise<PlaybackAttachResult> {
    if (this.disposed) return { ok: false, error: 'session disposed' }
    this.clearStallRecover()
    this.vodId = null
    // Defensive destroy of a previous hls instance (same discipline as
    // attachHls — an engine flip must never leave both engines running).
    if (this.hls) {
      try {
        this.hls.destroy()
      } catch {
        /* ignore */
      }
      this.hls = null
    }
    const result = await backend.load(opts.url, {
      kind: opts.kind,
      hwdec: opts.hwdec,
      startAt: opts.startAt,
      volume: opts.volume,
      muted: opts.muted,
      title: opts.title,
    })
    if (this.disposed) return { ok: false, error: 'session disposed' }
    this.mpvBackend = result.ok ? backend : null
    this.vodId = result.ok ? (opts.vodId ?? null) : null
    return result
  }

  /**
   * Arm the live stall self-recovery: after the grace period, snap to the
   * live edge (hls.js's liveSyncPosition, else the seekable end) and resume.
   * Only ever forward, for the reason given at ForwardHls: with nothing ahead
   * it waits and looks again every second.
   * Cleared by clearStallRecover() on `playing`, by teardown, and by a
   * fatal error (the recovery target is gone). A refused resume play() is
   * swallowed unless onPlayBlocked surfaces it — surfaces with a visible
   * control bar don't need it, but a surface whose whole autoplay story is a
   * gesture prompt (PiP) must not go silently dead.
   */
  scheduleStallRecover(video: HTMLVideoElement, opts?: StallRecoverOptions): void {
    if (this.disposed) return
    // No active source → nothing to recover. Play pressed on a torn-down
    // player (after an error, say) reports `waiting` as well. Playback is real
    // with an hls instance OR a src, which the native-attach fallback sets and
    // teardown removes. currentSrc cannot tell: it keeps the last address.
    if (!this.hls && !video.hasAttribute('src')) return
    this.clearStallRecover()
    this.stallTimer = setTimeout(() => {
      this.stallTimer = null
      // Paused on purpose since the stall began.
      if (this.userPaused) return
      const seekableEnd = video.seekable.length > 0 ? video.seekable.end(video.seekable.length - 1) : undefined
      // The seekable end stands in for a missing hls.js only. NaN: there is
      // one, and it has nothing ahead.
      const target = liveEdgeSeekTarget(this.hls ? (this.hls.liveSyncPosition ?? NaN) : undefined, seekableEnd)
      if (target !== null && target > video.currentTime) {
        try {
          video.currentTime = target
        } catch {
          /* ignore */
        }
      } else {
        this.scheduleStallRecover(video, opts)
      }
      void video.play().catch((error: unknown) => {
        // A pause or another source overtakes a start that still waits for
        // data. Nothing was refused then.
        if ((error as Error | undefined)?.name !== 'AbortError') opts?.onPlayBlocked?.()
      })
    }, STALL_RECOVER_GRACE_MS)
  }

  clearStallRecover(): void {
    if (this.stallTimer) {
      clearTimeout(this.stallTimer)
      this.stallTimer = null
    }
  }

  /**
   * Full teardown: invalidates in-flight attaches (generation bump + the
   * cancel hook), clears every timer, destroys hls.js and resets the video
   * element so no segment fetch outlives the stream. Call-site policy that
   * must ALSO happen on stop (e.g. App's pipController.clearStream) wraps
   * this, not the other way round.
   */
  teardown(video?: HTMLVideoElement): void {
    this.generation++ // invalidate any in-flight attach / staleness predicate
    this.cancelPendingAttach?.()
    this.cancelPendingAttach = null
    this.clearStallRecover()
    this.vodId = null
    if (this.hls) {
      try {
        this.hls.destroy()
      } catch {
        /* ignore */
      }
      this.hls = null
    }
    if (this.mpvBackend) {
      const backend = this.mpvBackend
      this.mpvBackend = null
      // Stops playback AND hides the native surface (the transparent page
      // region must not outlive the stream that opened it).
      void backend.stop()
    }
    if (video) {
      try {
        video.pause()
        video.removeAttribute('src')
        video.load()
      } catch {
        /* ignore */
      }
    }
  }

  /** Idempotent final teardown for the owning surface's onDestroy. */
  dispose(video?: HTMLVideoElement): void {
    if (this.disposed) return
    this.disposed = true
    this.teardown(video)
  }
}
