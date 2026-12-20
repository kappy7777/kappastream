import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PlaybackSession, type AttachHlsOptions } from './playback-session.svelte'
import type { MpvBackend } from './video-backend'

/*
 * Tests for the shared playback engine (src/lib/playback-session.svelte.ts),
 * against a fake <video> element and a fake hls.js class (vi.mock). These pin
 * the exact discipline the three surfaces (App.svelte / Tile.svelte /
 * PipWindow.svelte) used to each carry a copy of: generation staleness,
 * finish-once, the 20s manifest timeout, fatal-vs-non-fatal ERROR handling,
 * the cancel hook on teardown, and the 1s stall-recovery snap.
 */

// Structural type of the fake instances the mock creates (keeps the tests
// `any`-free while still reaching into the mock's call log).
interface FakeHlsInstance {
  on: ReturnType<typeof vi.fn>
  loadSource: ReturnType<typeof vi.fn>
  attachMedia: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
  /** What hls.js computes, before the session looks at it. */
  position: number | null
  readonly liveSyncPosition: number | null
}

const hlsMock = vi.hoisted(() => {
  const instances: FakeHlsInstance[] = []
  return { instances }
})

vi.mock('hls.js', () => {
  class FakeHls {
    static readonly Events = {
      MANIFEST_PARSED: 'hlsManifestParsed',
      MEDIA_ATTACHED: 'hlsMediaAttached',
      ERROR: 'hlsError',
    }
    static isSupported = vi.fn((): boolean => true)
    on = vi.fn()
    loadSource = vi.fn()
    media: HTMLMediaElement | null = null
    attachMedia = vi.fn((media: HTMLMediaElement) => {
      this.media = media
    })
    destroy = vi.fn()
    position: number | null = null
    get liveSyncPosition(): number | null {
      return this.position
    }
    constructor(_config: unknown) {
      hlsMock.instances.push(this as unknown as FakeHlsInstance)
    }
  }
  return { default: FakeHls }
})

type HlsListener = (event: unknown, data: unknown) => void

function lastInstance(): FakeHlsInstance {
  const inst = hlsMock.instances[hlsMock.instances.length - 1]
  if (!inst) throw new Error('no FakeHls instance was created')
  return inst
}

function emit(inst: FakeHlsInstance, event: string, data: unknown): void {
  for (const call of inst.on.mock.calls) {
    if (call[0] === event) (call[1] as HlsListener)(undefined, data)
  }
}

function makeVideo(): HTMLVideoElement {
  const el = document.createElement('video')
  el.play = vi.fn().mockResolvedValue(undefined)
  el.pause = vi.fn()
  el.load = vi.fn()
  let time = 0
  Object.defineProperty(el, 'currentTime', {
    get: () => time,
    set: (v: number) => {
      time = v
    },
    configurable: true,
  })
  // A single-entry seekable window ending at 600s (the live-edge fallback).
  Object.defineProperty(el, 'seekable', {
    value: { length: 1, end: (i: number) => (i === 0 ? 600 : NaN) },
    configurable: true,
  })
  // The native-attach fallback path plays a src without any hls instance. The
  // browser keeps currentSrc even after the src is gone.
  el.src = 'https://example.test/live.m3u8'
  Object.defineProperty(el, 'currentSrc', { value: el.src, configurable: true })
  return el
}

function baseOpts(video: HTMLVideoElement, over: Partial<AttachHlsOptions> = {}): AttachHlsOptions {
  return {
    video,
    url: 'https://example.test/playlist.m3u8',
    lowLatency: false,
    isCurrent: () => true,
    ...over,
  }
}

describe('PlaybackSession.attachHls', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    hlsMock.instances.length = 0
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('resolves the happy path: manifest parsed → autoplay → ok, callbacks in order', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const events: string[] = []
    const p = session.attachHls(
      baseOpts(video, {
        onManifestParsed: () => events.push('manifest'),
        onPlayed: () => events.push('played'),
      }),
    )
    const inst = lastInstance()
    emit(inst, 'hlsManifestParsed', {})
    const r = await p
    expect(r).toEqual({ ok: true })
    await vi.advanceTimersByTimeAsync(0) // flush the play().then microtask
    expect(events).toEqual(['manifest', 'played'])
    expect(inst.loadSource).toHaveBeenCalledWith('https://example.test/playlist.m3u8')
    expect(inst.attachMedia).toHaveBeenCalledWith(video)
  })

  it('plays on when hls.js re-attaches the element, unless the user paused', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    void session.attachHls(baseOpts(video))
    const inst = lastInstance()
    emit(inst, 'hlsMediaAttached', {})
    expect(video.play).not.toHaveBeenCalled()
    emit(inst, 'hlsMediaAttached', {})
    expect(video.play).toHaveBeenCalledTimes(1)
    session.userPaused = true
    emit(inst, 'hlsMediaAttached', {})
    expect(video.play).toHaveBeenCalledTimes(1)
  })

  it('resolves a stale generation to the stale error instead of playing', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const gen = session.nextGeneration()
    const p = session.attachHls(
      baseOpts(video, {
        isCurrent: () => gen === session.generation,
      }),
    )
    session.nextGeneration() // supersede the in-flight attach
    emit(lastInstance(), 'hlsManifestParsed', {})
    const r = await p
    expect(r).toEqual({ ok: false, error: 'stale stream request' })
    expect(vi.mocked(video.play)).not.toHaveBeenCalled()
  })

  it('times out after 20s waiting for the manifest and destroys the instance', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    const inst = lastInstance()
    await vi.advanceTimersByTimeAsync(20_000)
    const r = await p
    expect(r).toEqual({ ok: false, error: 'timeout waiting for manifest' })
    expect(inst.destroy).toHaveBeenCalled()
  })

  it('destroys the instance and resolves ok:false on a fatal ERROR with the unified string', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    const inst = lastInstance()
    emit(inst, 'hlsError', { fatal: true, type: 'networkError', details: 'manifestLoadError' })
    const r = await p
    expect(r).toEqual({ ok: false, error: 'network/manifest error: networkError (manifestLoadError)' })
    expect(inst.destroy).toHaveBeenCalled()
  })

  it('formats a non-networkish fatal error with the generic prefix + details suffix', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    emit(lastInstance(), 'hlsError', { fatal: true, type: 'mediaError', details: 'bufferStalledError' })
    expect(await p).toEqual({ ok: false, error: 'hls error: mediaError (bufferStalledError)' })
  })

  it('lets the VOD call site keep its own error taxonomy via formatFatalError', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(
      baseOpts(video, {
        formatFatalError: (d) => 'media error: ' + d.type,
      }),
    )
    emit(lastInstance(), 'hlsError', { fatal: true, type: 'mediaError', details: 'bufferStalledError' })
    expect(await p).toEqual({ ok: false, error: 'media error: mediaError' })
  })

  it('ignores a non-fatal ERROR (instance survives; a later manifest still resolves ok)', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    const inst = lastInstance()
    emit(inst, 'hlsError', { fatal: false, type: 'mediaError', details: 'bufferStalledError' })
    expect(inst.destroy).not.toHaveBeenCalled()
    emit(inst, 'hlsManifestParsed', {})
    expect(await p).toEqual({ ok: true })
  })

  it('finishes exactly once (the ok resolution clears the timeout; a later tick cannot overwrite it)', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    emit(lastInstance(), 'hlsManifestParsed', {})
    expect(await p).toEqual({ ok: true })
    await vi.advanceTimersByTimeAsync(25_000)
    expect(lastInstance().destroy).not.toHaveBeenCalled()
  })

  it('resolves (rather than hangs) a pending attach when teardown runs, and cleans the element', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    const inst = lastInstance()
    session.teardown(video)
    const r = await p
    expect(r).toEqual({ ok: false, error: 'stale stream request' })
    expect(inst.destroy).toHaveBeenCalled()
    expect(vi.mocked(video.pause)).toHaveBeenCalled()
    expect(video.getAttribute('src')).toBeNull()
    expect(vi.mocked(video.load)).toHaveBeenCalled()
  })

  it('attachHls after dispose resolves ok:false without creating an instance', async () => {
    hlsMock.instances.length = 0
    const session = new PlaybackSession()
    session.dispose()
    const r = await session.attachHls(baseOpts(makeVideo()))
    expect(r.ok).toBe(false)
    expect(hlsMock.instances.length).toBe(0)
  })
})

describe('PlaybackSession mid-playback fatal (onFatalAfterStart)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    hlsMock.instances.length = 0
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  /** Runs an attach to its ok resolution and returns the fake instance. */
  async function attachAndPlay(
    session: PlaybackSession,
    video: HTMLVideoElement,
    over: Partial<AttachHlsOptions> = {},
  ): Promise<FakeHlsInstance> {
    const p = session.attachHls(baseOpts(video, over))
    const inst = lastInstance()
    emit(inst, 'hlsManifestParsed', {})
    expect(await p).toEqual({ ok: true })
    return inst
  }

  it('fires onFatalAfterStart with the unified string; the promise keeps its ok resolution', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    let fatal: string | null = null
    const inst = await attachAndPlay(session, video, {
      onFatalAfterStart: (e) => {
        fatal = e
      },
    })
    emit(inst, 'hlsError', { fatal: true, type: 'networkError', details: 'levelLoadError' })
    expect(fatal).toBe('network/manifest error: networkError (levelLoadError)')
    expect(inst.destroy).toHaveBeenCalled()
  })

  it('runs the mid-playback fatal through formatFatalError (the VOD taxonomy)', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    let fatal: string | null = null
    const inst = await attachAndPlay(session, video, {
      formatFatalError: (d) => 'media error: ' + d.type,
      onFatalAfterStart: (e) => {
        fatal = e
      },
    })
    emit(inst, 'hlsError', { fatal: true, type: 'mediaError', details: 'bufferStalledError' })
    expect(fatal).toBe('media error: mediaError')
  })

  it('fires nothing when the dead attach was superseded (staleness gate)', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const gen = session.nextGeneration()
    let fired = false
    const inst = await attachAndPlay(session, video, {
      isCurrent: () => gen === session.generation,
      onFatalAfterStart: () => {
        fired = true
      },
    })
    session.nextGeneration() // the surface moved on before the stream died
    emit(inst, 'hlsError', { fatal: true, type: 'networkError', details: 'levelLoadError' })
    expect(fired).toBe(false)
  })

  it('clears the hls reference: a later attach never destroys the dead instance again', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const inst = await attachAndPlay(session, video)
    emit(inst, 'hlsError', { fatal: true, type: 'networkError', details: 'levelLoadError' })
    await attachAndPlay(session, makeVideo())
    expect(inst.destroy).toHaveBeenCalledTimes(1) // the fatal's own destroy, not a second defensive one
  })

  it('a manifest-timeout failure also clears the reference for the next attach', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    const inst = lastInstance()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await p).toEqual({ ok: false, error: 'timeout waiting for manifest' })
    await attachAndPlay(session, makeVideo())
    expect(inst.destroy).toHaveBeenCalledTimes(1)
  })

  it('a non-fatal ERROR after a successful attach never fires onFatalAfterStart', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    let fired = false
    const inst = await attachAndPlay(session, video, {
      onFatalAfterStart: () => {
        fired = true
      },
    })
    emit(inst, 'hlsError', { fatal: false, type: 'mediaError', details: 'bufferStalledError' })
    expect(fired).toBe(false)
    expect(inst.destroy).not.toHaveBeenCalled()
  })

  it('a mid-playback fatal cancels an armed stall recovery', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    await attachAndPlay(session, video)
    session.scheduleStallRecover(video) // the surface's onWaiting armed it
    const inst = lastInstance()
    emit(inst, 'hlsError', { fatal: true, type: 'networkError', details: 'levelLoadError' })
    await vi.advanceTimersByTimeAsync(2_000)
    expect(video.currentTime).toBe(0) // no snap against the emptied element
    expect(vi.mocked(video.play)).toHaveBeenCalledTimes(1) // only the initial autoplay
  })

  it('a mid-playback fatal with no onFatalAfterStart callback is swallowed', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const inst = await attachAndPlay(session, video)
    expect(() => emit(inst, 'hlsError', { fatal: true, type: 'otherError', details: 'unknown' })).not.toThrow()
  })
})

describe('PlaybackSession generations & disposal', () => {
  it('teardown bumps the generation so old isCurrent predicates go stale', () => {
    const session = new PlaybackSession()
    const gen = session.nextGeneration()
    expect(gen === session.generation).toBe(true)
    session.teardown()
    expect(gen === session.generation).toBe(false)
  })

  it('dispose() is idempotent — a second call does not throw', () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    session.dispose(video)
    expect(() => session.dispose(video)).not.toThrow()
  })
})

describe('PlaybackSession.vodId', () => {
  beforeEach(() => {
    hlsMock.instances.length = 0
  })

  it('names a recording only while its media is attached (hls)', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const vod = session.attachHls(baseOpts(video, { vodId: '111' }))
    expect(session.vodId).toBeNull()
    emit(lastInstance(), 'hlsManifestParsed', {})
    await vod
    expect(session.vodId).toBe('111')

    const live = session.attachHls(baseOpts(video))
    expect(session.vodId).toBeNull()
    emit(lastInstance(), 'hlsManifestParsed', {})
    await live
    expect(session.vodId).toBeNull()
  })

  it('names a recording only while its media is attached (mpv)', async () => {
    const session = new PlaybackSession()
    let loaded: (r: { ok: true } | { ok: false; error: string }) => void = () => {}
    const backend = {
      load: vi.fn(() => new Promise((resolve) => (loaded = resolve))),
      stop: vi.fn().mockResolvedValue(undefined),
    } as unknown as MpvBackend
    const open = (vodId: string) => session.attachMpv(backend, { url: 'u', kind: 'vod', hwdec: 'no', vodId })

    const first = open('111')
    expect(session.vodId).toBeNull()
    loaded({ ok: true })
    await first
    expect(session.vodId).toBe('111')

    const second = open('222')
    expect(session.vodId).toBeNull()
    loaded({ ok: false, error: 'no' })
    await second
    expect(session.vodId).toBeNull()

    const third = open('111')
    loaded({ ok: true })
    await third
    session.teardown()
    expect(session.vodId).toBeNull()
  })
})

describe('PlaybackSession stall recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    hlsMock.instances.length = 0
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('seeks to liveSyncPosition − 1.5s and resumes after the grace period', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    const inst = lastInstance()
    inst.position = 100
    emit(inst, 'hlsManifestParsed', {})
    await p
    video.currentTime = 40 // fell behind the live edge
    session.scheduleStallRecover(video)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(video.currentTime).toBe(98.5)
    expect(vi.mocked(video.play)).toHaveBeenCalledTimes(2) // initial + recovery
  })

  it('falls back to the seekable end when there is no liveSyncPosition', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    video.currentTime = 40
    session.scheduleStallRecover(video) // no hls instance attached
    await vi.advanceTimersByTimeAsync(1_000)
    expect(video.currentTime).toBe(598.5)
  })

  it('never goes back: with nothing ahead it waits at the end', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const p = session.attachHls(baseOpts(video))
    const inst = lastInstance()
    emit(inst, 'hlsManifestParsed', {})
    await p
    inst.position = 40
    video.currentTime = 46.04 // just past the end of a playlist that stands still
    expect(inst.liveSyncPosition).toBeNull() // or hls.js goes there by itself
    session.scheduleStallRecover(video)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(video.currentTime).toBe(46.04)
    inst.position = 77 // the broadcast went on
    expect(inst.liveSyncPosition).toBe(77)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(video.currentTime).toBe(75.5)
  })

  it('leaves a pause made during the stall alone', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    video.currentTime = 40
    session.scheduleStallRecover(video)
    session.userPaused = true
    await vi.advanceTimersByTimeAsync(3_000)
    expect(video.currentTime).toBe(40)
    expect(vi.mocked(video.play)).not.toHaveBeenCalled()
  })

  it('clearStallRecover cancels a scheduled recovery', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    video.currentTime = 40
    session.scheduleStallRecover(video) // no hls instance attached
    session.clearStallRecover()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(video.currentTime).toBe(40)
    expect(vi.mocked(video.play)).not.toHaveBeenCalled()
  })

  it('a recovery whose play() is REJECTED fires onPlayBlocked (PiP gesture prompt)', async () => {
    const video = makeVideo()
    vi.mocked(video.play).mockRejectedValue(new Error('NotAllowedError'))
    const session = new PlaybackSession()
    let blocked = false
    session.scheduleStallRecover(video, {
      onPlayBlocked: () => {
        blocked = true
      },
    })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(blocked).toBe(true)
    expect(video.currentTime).toBe(598.5) // the seek still happened before the resume attempt
  })

  it('a start overtaken by a pause or another source is no refusal', async () => {
    const video = makeVideo()
    vi.mocked(video.play).mockRejectedValue(new DOMException('interrupted by a new load request', 'AbortError'))
    const onPlayBlocked = vi.fn()
    new PlaybackSession().scheduleStallRecover(video, { onPlayBlocked })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(vi.mocked(video.play)).toHaveBeenCalled()
    expect(onPlayBlocked).not.toHaveBeenCalled()
  })

  it('a recovery whose play() RESOLVES does not fire onPlayBlocked', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    let blocked = false
    session.scheduleStallRecover(video, {
      onPlayBlocked: () => {
        blocked = true
      },
    })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(blocked).toBe(false)
  })

  it('a REJECTED resume with no onPlayBlocked callback is swallowed without throwing (App/Tile path)', async () => {
    const video = makeVideo()
    vi.mocked(video.play).mockRejectedValue(new Error('NotAllowedError'))
    const session = new PlaybackSession()
    session.scheduleStallRecover(video)
    await vi.advanceTimersByTimeAsync(1_000)
    // No assertion beyond "did not throw": the rejection is handled, the
    // user can still press play on a surface with a visible control bar.
    expect(video.currentTime).toBe(598.5)
  })

  it('a torn-down element (no hls instance, no src) never re-arms recovery', async () => {
    // Play pressed after an error: the element reports `waiting`, and the
    // surface's handler cannot tell that there is nothing to wait for.
    const video = makeVideo()
    const session = new PlaybackSession()
    session.teardown(video)
    expect(video.currentSrc).not.toBe('')
    session.scheduleStallRecover(video)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(video.currentTime).toBe(0)
    expect(vi.mocked(video.play)).not.toHaveBeenCalled()
  })
})

describe('PlaybackSession.attachNative', () => {
  it('plays natively and reports ok with the onPlayed callback', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    let played = false
    const r = await session.attachNative(video, 'https://example.test/x.m3u8', {
      errorPrefix: 'native HLS play failed: ',
      onPlayed: () => {
        played = true
      },
    })
    expect(r).toEqual({ ok: true })
    expect(played).toBe(true)
    expect(video.src).toContain('x.m3u8')
  })

  it('returns the stale error when play resolves but the attach went stale', async () => {
    const video = makeVideo()
    const session = new PlaybackSession()
    const gen = session.nextGeneration()
    session.nextGeneration()
    const r = await session.attachNative(video, 'https://example.test/x.m3u8', {
      isCurrent: () => gen === session.generation,
      errorPrefix: 'native HLS play failed: ',
    })
    expect(r).toEqual({ ok: false, error: 'stale stream request' })
  })

  it('formats a failed native play with the call-site prefix', async () => {
    const video = makeVideo()
    vi.mocked(video.play).mockRejectedValueOnce(new Error('NotAllowedError'))
    const session = new PlaybackSession()
    const r = await session.attachNative(video, 'https://example.test/x.m3u8', {
      errorPrefix: 'playback failed: ',
    })
    expect(r).toEqual({ ok: false, error: 'playback failed: NotAllowedError' })
  })
})
