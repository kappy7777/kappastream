// Pins the IRC-reconnect unmount bug: `playerActive` used to be derived from
// the chat socket status, so a reconnect drop (status 'connecting') unmounted
// the single-view <video> — WebKit pauses detached media, and the reconnect
// path deliberately never restarts the stream, leaving a black player with
// live controls and no error overlay. The render gate now hangs off the
// joined channel instead; this test fails if the video element is ever
// destroyed again while the channel stays joined.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount } from 'svelte'

const invokeCalls = vi.hoisted(() => ({
  mpvAvailable: 0,
  mpvSupported: 0,
}))

/** What the mocked Rust side reports about the computer. */
const host = vi.hoisted(() => ({ os: 'linux', mpvAvailable: false }))

const hlsMock = vi.hoisted(() => {
  const instances: {
    on: ReturnType<typeof vi.fn>
    loadSource: ReturnType<typeof vi.fn>
    attachMedia: ReturnType<typeof vi.fn>
    destroy: ReturnType<typeof vi.fn>
    liveSyncPosition: number | null
  }[] = []
  return { instances }
})

import { STREAMLINK_STATUS_OK } from './test-streamlink-status'

vi.mock('hls.js', () => {
  class FakeHls {
    static readonly Events = { MANIFEST_PARSED: 'hlsManifestParsed', ERROR: 'hlsError' }
    static isSupported = vi.fn((): boolean => true)
    on = vi.fn()
    loadSource = vi.fn()
    attachMedia = vi.fn()
    destroy = vi.fn()
    liveSyncPosition: number | null = null
    constructor(_config: unknown) {
      hlsMock.instances.push(this as unknown as (typeof hlsMock)['instances'][number])
    }
  }
  return { default: FakeHls }
})

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: vi.fn(async (cmd: string) => {
    if (cmd === 'mpv_available') invokeCalls.mpvAvailable++
    if (cmd === 'mpv_supported') invokeCalls.mpvSupported++
    switch (cmd) {
      case 'target_os':
        return host.os
      case 'mpv_available':
        return { available: host.mpvAvailable }
      case 'mpv_supported':
        return { available: true }
      case 'resolve_stream':
        return { ok: true, url: 'https://cdn.example.invalid/live.m3u8' }
      case 'streamlink_status':
        return STREAMLINK_STATUS_OK
      case 'stream_qualities':
        return []
      case 'gql_fetch':
        return { data: { users: [] } }
      default:
        return { ok: true, url: 'https://example.invalid/x' }
    }
  }),
}))

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => {}),
  emit: vi.fn(async () => {}),
}))

vi.mock('@tauri-apps/api/window', () => {
  // Universal no-op window handle: every method returns a promise; the
  // event-subscription style methods resolve to an unlisten fn.
  const win = new Proxy(
    {},
    {
      get: (_t, prop: string | symbol) => {
        if (prop === 'then') return undefined
        return () => Promise.resolve(() => {})
      },
    },
  )
  return { getCurrentWindow: () => win, PhysicalSize: { from: (v: unknown) => v } }
})

vi.mock('./chat-session.svelte', async () => {
  // The stub's status is a real $state rune, so the reconnect drop is seen
  // by App's `status` derived — a plain mock class could never trigger the
  // re-render this test exists to pin.
  const stub = await import('./chat-session-test-stub.svelte.ts')
  return { ChatSession: stub.ChatSessionTestStub }
})

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver
}
if (!('IntersectionObserver' in globalThis)) {
  globalThis.IntersectionObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof IntersectionObserver
}
// happy-dom's media element methods are inert stubs; the playback path needs
// play() to resolve (autoplay promise → onPlayed → status promotion).
HTMLMediaElement.prototype.play = function (): Promise<void> {
  return Promise.resolve()
}
HTMLMediaElement.prototype.pause = function (): void {}
HTMLMediaElement.prototype.load = function (): void {}

const App = (await import('../App.svelte')).default
const { settings } = await import('./settings.svelte.ts')
const { chatStubControl, chatStubSessions } = await import('./chat-session-test-stub.svelte.ts')

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function lastInstance(): (typeof hlsMock)['instances'][number] {
  const inst = hlsMock.instances[hlsMock.instances.length - 1]
  if (!inst) throw new Error('no FakeHls instance was created')
  return inst
}

function emitManifestParsed(): void {
  const inst = lastInstance()
  for (const call of inst.on.mock.calls) {
    if (call[0] === 'hlsManifestParsed') (call[1] as (e: unknown, d: unknown) => void)(undefined, {})
  }
}

function q(sel: string): HTMLElement {
  const el = document.querySelector(sel)
  if (!el) throw new Error('missing element: ' + sel)
  return el as HTMLElement
}

let view: ReturnType<typeof mount> | null = null

afterEach(() => {
  if (view) void unmount(view)
  view = null
  chatStubControl.dropAfterConnect = false
  chatStubControl.neverConnect = false
  chatStubSessions.length = 0
  invokeCalls.mpvAvailable = 0
  invokeCalls.mpvSupported = 0
  host.os = 'linux'
  host.mpvAvailable = false
  settings.setMpvEngine(false)
  settings.setMpvHwdec('no')
  localStorage.clear()
  hlsMock.instances.length = 0
})

describe('mpv engine probe is lazy', () => {
  it('no probe while the engine is off; opting in probes', async () => {
    localStorage.setItem('app-last-seen-version-v1', '99.0.0')
    const target = document.createElement('div')
    document.body.appendChild(target)
    view = mount(App, { target })
    await sleep(150)

    // The probe bootstraps a full libmpv engine — a default-off launch
    // must not create one.
    expect(invokeCalls.mpvAvailable).toBe(0)

    settings.setMpvEngine(true)
    await sleep(100)
    expect(invokeCalls.mpvAvailable).toBeGreaterThanOrEqual(1)
  }, 15000)
})

describe('settings engine probe', () => {
  async function openSettingsPlayback(): Promise<void> {
    ;(q('.settings-btn') as HTMLButtonElement).click()
    await sleep(30)
    // Nav order: general, appearance, chat, playback, favorites, …
    const nav = document.querySelectorAll<HTMLButtonElement>('.settings-nav-item')
    nav[3]!.click()
    await sleep(30)
  }

  function clickEngineToggle(): void {
    const label = q('#mpv-engine-label')
    const row = label.closest('.toggle-row') as HTMLElement | null
    if (!row) throw new Error('missing engine toggle row')
    row.click()
  }

  it('opening Settings with the engine off probes mpv_supported, never mpv_available', async () => {
    localStorage.setItem('app-last-seen-version-v1', '99.0.0')
    const target = document.createElement('div')
    document.body.appendChild(target)
    view = mount(App, { target })
    await sleep(150)

    await openSettingsPlayback()
    await sleep(100)

    // The row may query the side-effect-free capability probe, but the
    // bootstrapping probe must not have run.
    expect(invokeCalls.mpvSupported).toBeGreaterThanOrEqual(1)
    expect(invokeCalls.mpvAvailable).toBe(0)
  }, 15000)

  it('with the engine on, opening Settings probes mpv_available instead', async () => {
    settings.setMpvEngine(true)
    localStorage.setItem('app-last-seen-version-v1', '99.0.0')
    const target = document.createElement('div')
    document.body.appendChild(target)
    view = mount(App, { target })
    await sleep(150)
    const probesAfterMount = invokeCalls.mpvAvailable
    expect(probesAfterMount).toBeGreaterThanOrEqual(1)

    await openSettingsPlayback()
    await sleep(100)

    expect(invokeCalls.mpvAvailable).toBeGreaterThan(probesAfterMount)
    expect(invokeCalls.mpvSupported).toBe(0)
  }, 15000)

  it('re-probes with the right command when the toggle flips while Settings is open', async () => {
    settings.setMpvEngine(true)
    localStorage.setItem('app-last-seen-version-v1', '99.0.0')
    const target = document.createElement('div')
    document.body.appendChild(target)
    view = mount(App, { target })
    await sleep(150)

    await openSettingsPlayback()
    await sleep(100)
    expect(invokeCalls.mpvSupported).toBe(0)

    // OFF: the side-effect-free probe takes over again.
    clickEngineToggle()
    await sleep(100)
    expect(invokeCalls.mpvSupported).toBeGreaterThanOrEqual(1)

    // ON: the real (idempotent, already-bootstrapped) probe decides.
    const availableBefore = invokeCalls.mpvAvailable
    clickEngineToggle()
    await sleep(100)
    expect(invokeCalls.mpvAvailable).toBeGreaterThan(availableBefore)
  }, 15000)

  it.each([
    { os: 'linux', offered: ['no', 'auto-safe', 'vaapi', 'nvdec'], foreign: 'd3d11va' },
    { os: 'windows', offered: ['no', 'auto-safe', 'd3d11va'], foreign: 'vaapi' },
  ] as const)(
    'offers the decoders of $os and drops one stored elsewhere',
    async ({ os, offered, foreign }) => {
      host.os = os
      host.mpvAvailable = true
      settings.setMpvEngine(true)
      settings.setMpvHwdec(foreign)
      localStorage.setItem('app-last-seen-version-v1', '99.0.0')
      const target = document.createElement('div')
      document.body.appendChild(target)
      view = mount(App, { target })
      await sleep(150)

      await openSettingsPlayback()
      await sleep(100)

      const choices = [...document.querySelectorAll('.hwdec-row .lang-btn')].map((b) => b.textContent?.trim())
      expect(choices).toEqual(offered)
      expect(settings.mpvHwdec).toBe('auto-safe')
    },
    15000,
  )
})

describe('single-view player survives a chat reconnect drop', () => {
  it('the <video> element is not unmounted while the channel stays joined', async () => {
    chatStubControl.dropAfterConnect = true
    // Suppress the first-run welcome (a downgrade lastSeen never shows it).
    localStorage.setItem('app-last-seen-version-v1', '99.0.0')
    const target = document.createElement('div')
    document.body.appendChild(target)
    view = mount(App, { target })
    await sleep(150)

    // Join a channel through the sidebar (add favorite, then click the row).
    q('.add-fav-btn').click()
    await sleep(30)
    const input = q('.add-fav-input') as HTMLInputElement
    input.value = 'chan1'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(30)
    ;(q('.add-fav-submit') as HTMLButtonElement).click()
    await sleep(100)
    const rows = document.querySelectorAll<HTMLButtonElement>('.fav')
    expect(rows.length).toBe(1)
    rows[0]!.click()
    await sleep(250)

    const video = document.querySelector('video.video')
    expect(video).toBeTruthy()
    emitManifestParsed()
    await sleep(120)

    // The stub session has flipped to 'connecting' by now (reconnect drop).
    expect(chatStubSessions[chatStubSessions.length - 1]!.status).toBe('connecting')
    await sleep(80)

    // THE PIN: same element, still mounted, still exactly one video.
    expect(document.contains(video)).toBe(true)
    expect(document.querySelectorAll('video.video').length).toBe(1)
  }, 15000)

  it('the video plays even when the chat socket never opens (IRC unreachable)', async () => {
    chatStubControl.neverConnect = true
    localStorage.setItem('app-last-seen-version-v1', '99.0.0')
    const target = document.createElement('div')
    document.body.appendChild(target)
    view = mount(App, { target })
    await sleep(150)

    q('.add-fav-btn').click()
    await sleep(30)
    const input = q('.add-fav-input') as HTMLInputElement
    input.value = 'chan1'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(30)
    ;(q('.add-fav-submit') as HTMLButtonElement).click()
    await sleep(100)
    const rows = document.querySelectorAll<HTMLButtonElement>('.fav')
    rows[0]!.click()
    await sleep(250)

    // Chat stayed in 'connecting' the whole time — the stream start must
    // not have waited for it.
    expect(chatStubSessions[chatStubSessions.length - 1]!.status).toBe('connecting')
    const video = document.querySelector('video.video')
    expect(video).toBeTruthy()
    expect(hlsMock.instances.length).toBeGreaterThan(0)
    emitManifestParsed()
    await sleep(120)
    expect(document.contains(video)).toBe(true)
  }, 15000)
})
