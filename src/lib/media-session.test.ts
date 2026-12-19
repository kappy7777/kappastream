import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { applyMediaAction, bindMediaSessionPlayPause, setMediaSessionMetadata } from './media-session'

/*
 * The Media Session helpers against a stubbed navigator.mediaSession. The
 * real engines differ (WebKitGTK partial support, happy-dom none), which is
 * exactly what the feature detection is for — these tests pin the routing
 * semantics: each action toggles only when it would change the state, a
 * rejected action name is skipped without losing the other, unbind removes
 * what was bound, and everything degrades to a no-op without mediaSession
 * or MediaMetadata. (Native-engine media keys are served by the Rust-side
 * MPRIS service, not this module.)
 */

type Handler = (details: MediaSessionActionDetails) => void

function stubMediaSession(opts?: { rejectActions?: string[] }) {
  const handlers = new Map<MediaSessionAction, Handler>()
  const ms = {
    metadata: null as unknown,
    setActionHandler: (action: MediaSessionAction, handler: Handler | null) => {
      if (opts?.rejectActions?.includes(action)) throw new DOMException('not supported', 'NotSupportedError')
      if (handler === null) handlers.delete(action)
      else handlers.set(action, handler)
    },
  }
  Object.defineProperty(navigator, 'mediaSession', { value: ms, configurable: true })
  return {
    fire(action: MediaSessionAction): void {
      handlers.get(action)?.({ action } as MediaSessionActionDetails)
    },
    bound: (): MediaSessionAction[] => [...handlers.keys()],
  }
}

beforeEach(() => {
  stubMediaSession()
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaSession')
  vi.unstubAllGlobals()
})

describe('bindMediaSessionPlayPause', () => {
  it("a 'pause' action toggles only while the surface is playing", () => {
    const ctx = stubMediaSession()
    let playing = true
    const toggle = vi.fn()
    const unbind = bindMediaSessionPlayPause(() => ({ playing: () => playing, toggle }))

    ctx.fire('pause')
    expect(toggle).toHaveBeenCalledTimes(1)
    // The paused surface ignores further pause presses — never a resume.
    playing = false
    ctx.fire('pause')
    expect(toggle).toHaveBeenCalledTimes(1)
    unbind()
  })

  it("a 'play' action toggles only while the surface is paused", () => {
    const ctx = stubMediaSession()
    let playing = false
    const toggle = vi.fn()
    const unbind = bindMediaSessionPlayPause(() => ({ playing: () => playing, toggle }))

    ctx.fire('play')
    expect(toggle).toHaveBeenCalledTimes(1)
    playing = true
    ctx.fire('play')
    expect(toggle).toHaveBeenCalledTimes(1)
    unbind()
  })

  it('a null target (no stream) swallows the action', () => {
    const ctx = stubMediaSession()
    const toggle = vi.fn()
    const unbind = bindMediaSessionPlayPause(() => null)
    ctx.fire('pause')
    ctx.fire('play')
    expect(toggle).not.toHaveBeenCalled()
    unbind()
  })

  it('unbind removes the handlers', () => {
    const ctx = stubMediaSession()
    expect(ctx.bound()).toEqual([])
    const unbind = bindMediaSessionPlayPause(() => ({ playing: () => true, toggle: () => {} }))
    expect(ctx.bound().sort()).toEqual(['pause', 'play'])
    unbind()
    expect(ctx.bound()).toEqual([])
  })

  it('an action name the engine rejects is skipped; the other still binds', () => {
    const ctx = stubMediaSession({ rejectActions: ['play'] })
    const unbind = bindMediaSessionPlayPause(() => ({ playing: () => true, toggle: () => {} }))
    expect(ctx.bound()).toEqual(['pause'])
    unbind()
    expect(ctx.bound()).toEqual([])
  })

  it('is a harmless no-op without navigator.mediaSession', () => {
    Reflect.deleteProperty(navigator, 'mediaSession')
    Object.defineProperty(navigator, 'mediaSession', { value: undefined, configurable: true })
    const unbind = bindMediaSessionPlayPause(() => ({ playing: () => true, toggle: () => {} }))
    expect(() => unbind()).not.toThrow()
  })
})

describe('setMediaSessionMetadata', () => {
  interface MetadataStub {
    title: string
    artwork?: Array<{ src: string; sizes: string; type: string }>
  }
  function stubMetadata() {
    class MediaMetadataStub {
      title: string
      artwork?: Array<{ src: string; sizes: string; type: string }>
      constructor(init: { title: string; artwork?: Array<{ src: string; sizes: string; type: string }> }) {
        this.title = init.title
        this.artwork = init.artwork
      }
    }
    vi.stubGlobal('MediaMetadata', MediaMetadataStub)
    return MediaMetadataStub
  }

  it('writes MediaMetadata with the title, and null clears it', () => {
    const Stub = stubMetadata()
    const ms = navigator.mediaSession as { metadata: unknown }
    void setMediaSessionMetadata('chan1')
    expect(ms.metadata).toBeInstanceOf(Stub)
    expect((ms.metadata as MetadataStub).title).toBe('chan1')
    void setMediaSessionMetadata(null)
    expect(ms.metadata).toBeNull()
  })

  it('carries the artwork as data, never as an address', async () => {
    stubMetadata()
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url)
      return new Response(new Blob(['x'], { type: 'image/png' }))
    })
    const ms = navigator.mediaSession as { metadata: unknown }
    await setMediaSessionMetadata('chan1', 'https://static-cdn.jtvnw.net/x-profile_image-70x70.png')
    expect(asked).toEqual(['ksimg://localhost/static-cdn.jtvnw.net/x-profile_image-70x70.png'])
    expect((ms.metadata as MetadataStub).artwork).toEqual([
      { src: 'data:image/png;base64,eA==', sizes: '70x70', type: 'image/png' },
    ])
  })

  it('drops a picture that arrives after the next channel was set', async () => {
    stubMetadata()
    let deliver!: (r: Response) => void
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (deliver = resolve)))
    const ms = navigator.mediaSession as { metadata: unknown }
    const late = setMediaSessionMetadata('chan1', 'https://static-cdn.jtvnw.net/x.png')
    void setMediaSessionMetadata('chan2')
    deliver(new Response(new Blob(['x'], { type: 'image/png' })))
    await late
    expect(ms.metadata).toMatchObject({ title: 'chan2', artwork: [] })
  })

  it('artwork without a title keeps a metadata object (empty title), not null', () => {
    stubMetadata()
    const ms = navigator.mediaSession as { metadata: unknown }
    vi.stubGlobal('fetch', async () => new Response(null, { status: 502 }))
    void setMediaSessionMetadata(null, 'https://static-cdn.jtvnw.net/x.png')
    expect((ms.metadata as MetadataStub).title).toBe('')
  })

  it('does nothing (and does not throw) without MediaMetadata', () => {
    expect(() => void setMediaSessionMetadata('chan1')).not.toThrow()
  })
})

describe('applyMediaAction', () => {
  it('pauses only while playing and plays only while paused', () => {
    let playing = true
    const toggle = vi.fn()
    const controls = { playing: () => playing, toggle }
    applyMediaAction('pause', controls)
    expect(toggle).toHaveBeenCalledTimes(1)
    playing = false
    applyMediaAction('pause', controls)
    expect(toggle).toHaveBeenCalledTimes(1)
    applyMediaAction('play', controls)
    expect(toggle).toHaveBeenCalledTimes(2)
    playing = true
    applyMediaAction('play', controls)
    expect(toggle).toHaveBeenCalledTimes(2)
  })

  it('is a no-op without controls', () => {
    expect(() => applyMediaAction('pause', null)).not.toThrow()
  })
})
