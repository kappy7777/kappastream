// Switching Kick off ends everything that still talks to Kick. Besides a
// joined Kick channel that is a Kick clip opened from a link in a Twitch
// chat: the Twitch channel stays the joined one meanwhile, so looking at the
// channel alone left the clip streaming from Kick.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount } from 'svelte'

const calls = vi.hoisted(() => ({
  resolveStream: [] as string[],
  resolveClip: [] as string[],
  emitted: [] as string[],
}))

const hlsMock = vi.hoisted(() => ({
  instances: [] as { on: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }[],
}))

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
      hlsMock.instances.push(this)
    }
  }
  return { default: FakeHls }
})

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
    switch (cmd) {
      case 'target_os':
        return 'linux'
      case 'mpv_available':
        return { available: false }
      case 'resolve_stream':
        calls.resolveStream.push(String(args?.channel))
        return { ok: true, url: 'https://cdn.example.invalid/live.m3u8' }
      case 'resolve_clip':
        calls.resolveClip.push(String(args?.slug))
        return { ok: true, url: 'https://cdn.example.invalid/clip.m3u8' }
      case 'streamlink_status':
        return STREAMLINK_STATUS_OK
      case 'stream_qualities':
        return []
      case 'gql_fetch':
        return JSON.stringify({ data: {} })
      case 'kick_fetch':
        throw new Error('offline')
      default:
        return null
    }
  }),
  Channel: class {
    onmessage: unknown = null
  },
}))

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => {}),
  emit: vi.fn(async (event: string) => {
    calls.emitted.push(event)
  }),
}))

vi.mock('@tauri-apps/api/window', () => {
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
HTMLMediaElement.prototype.play = function (): Promise<void> {
  return Promise.resolve()
}
HTMLMediaElement.prototype.pause = function (): void {}
HTMLMediaElement.prototype.load = function (): void {}

// Seed BEFORE the App import (singletons read storage at construction).
localStorage.setItem('app-last-seen-version-v1', '99.0.0')
localStorage.setItem('app-kick-enabled-v1', 'true')
localStorage.setItem(
  'twitch-favorites-v1',
  JSON.stringify([
    { name: 'chan1', addedAt: 1, order: 1 },
    { name: 'kick:chan2', addedAt: 2, order: 2 },
  ]),
)

const App = (await import('../App.svelte')).default
const { settings } = await import('./settings.svelte.ts')
const { pipController } = await import('./pip-controller.svelte.ts')
const { chatStubSessions } = await import('./chat-session-test-stub.svelte.ts')

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

let view: ReturnType<typeof mount> | null = null

afterEach(() => {
  if (view) void unmount(view)
  view = null
  document.body.innerHTML = ''
  settings.setKickEnabled(true)
  pipController.isOpen = false
  chatStubSessions.length = 0
  hlsMock.instances.length = 0
  calls.resolveStream.length = 0
  calls.resolveClip.length = 0
  calls.emitted.length = 0
})

async function join(name: string): Promise<void> {
  const target = document.createElement('div')
  document.body.appendChild(target)
  view = mount(App, { target })
  await sleep(150)
  const card = [...document.querySelectorAll<HTMLElement>('.fav')].find((el) => el.textContent?.includes(name))
  if (!card) throw new Error('no favorite named ' + name)
  card.click()
  await sleep(200)
  await playing()
}

/** Let the newest load reach its first picture. */
async function playing(): Promise<void> {
  const hls = hlsMock.instances[hlsMock.instances.length - 1]
  for (const [event, handler] of hls.on.mock.calls) {
    if (event === 'hlsManifestParsed') (handler as (e: unknown, d: unknown) => void)(undefined, {})
  }
  await sleep(100)
}

async function openFromChat(url: string): Promise<void> {
  const session = chatStubSessions[chatStubSessions.length - 1] as unknown as { messages: unknown[] }
  session.messages.push({
    kind: 'message',
    id: 'm1',
    username: 'Someone',
    login: 'someone',
    color: '#ff0000',
    raw: url,
    parts: [{ type: 'text', text: url }],
    badges: [],
    isAction: false,
    emoteOnly: false,
    timestamp: 0,
    bits: null,
    userId: '1',
    deleted: false,
    deletedReason: null,
    systemText: null,
    noticeMsgId: null,
  })
  await sleep(50)
  const link = document.querySelector<HTMLButtonElement>('.message .chat-link')
  if (!link) throw new Error('the link is not clickable')
  link.click()
  await sleep(200)
  await playing()
}

describe('switching Kick off', () => {
  it('ends a Kick clip opened from a Twitch chat and returns to the channel', async () => {
    await join('chan1')
    await openFromChat('https://kick.com/somechannel/clips/clip_01ABC')
    expect(calls.resolveClip).toEqual(['kick:somechannel/clip_01ABC'])
    const clip = hlsMock.instances[hlsMock.instances.length - 1]
    expect(clip.destroy).not.toHaveBeenCalled()

    settings.setKickEnabled(false)
    await sleep(200)
    expect(clip.destroy).toHaveBeenCalled()
    expect(calls.resolveStream).toEqual(['chan1', 'chan1'])
  }, 20000)

  it('leaves a Twitch clip alone', async () => {
    await join('chan1')
    await openFromChat('https://clips.twitch.tv/SomeClip-abc')
    expect(calls.resolveClip).toEqual(['SomeClip-abc'])
    const clip = hlsMock.instances[hlsMock.instances.length - 1]

    settings.setKickEnabled(false)
    await sleep(200)
    expect(clip.destroy).not.toHaveBeenCalled()
    expect(calls.resolveStream).toEqual(['chan1'])
  }, 20000)

  it('leaves a joined Kick channel, its floating window included', async () => {
    await join('chan2')
    expect(calls.resolveStream).toEqual(['kick:chan2'])
    const live = hlsMock.instances[hlsMock.instances.length - 1]
    pipController.isOpen = true
    await sleep(50)

    settings.setKickEnabled(false)
    await sleep(200)
    expect(live.destroy).toHaveBeenCalled()
    expect(calls.emitted).toContain('ks://pip-do-close')
    expect(calls.resolveStream).toEqual(['kick:chan2'])
    expect(document.querySelector('video')).toBeNull()
  }, 20000)
})
