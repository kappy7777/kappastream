// Pins the scroll-grace logic in ChatPane (the follow-snap vs wheel-scroll
// fight): WebKitGTK animates wheel scrolls and assigning scrollTop cancels
// the animation, so an incoming message snapping to the bottom mid-scroll
// killed the scroll and the user could never leave the bottom. The pane now
// holds its snap for a short grace window after each UPWARD wheel tick, then
// re-checks once when the grace ends. Scroll geometry is stubbed per element
// (happy-dom lays nothing out), entries flow through a $state holder so
// pushes are reactive, and time runs on fake timers including
// performance.now — the grace comparisons are all performance-clock based.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, unmount } from 'svelte'
import type { ChatEntry } from './merged-chat'
import { ChatPaneTestEntries } from './chat-pane-test-entries.svelte'

const ChatPane = (await import('./ChatPane.svelte')).default

let seq = 0
function entry(): ChatEntry {
  const id = 'm' + ++seq
  return {
    key: id,
    tileId: null,
    channel: null,
    override: null,
    msg: {
      kind: 'message',
      id,
      username: 'user' + seq,
      color: '#FF0000',
      raw: 'hello ' + seq,
      parts: [{ type: 'text', text: 'hello ' + seq }],
      badges: [],
      isAction: false,
      emoteOnly: false,
      timestamp: seq,
      bits: null,
      userId: null,
      login: 'user' + seq,
      deleted: false,
      deletedReason: null,
      systemText: null,
      noticeMsgId: null,
    },
  }
}

/** Stub the layout happy-dom never computes; scrollTop stays writable. */
function stubGeometry(el: HTMLElement, scrollHeight: number, clientHeight: number): void {
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: clientHeight })
}

let entries = new ChatPaneTestEntries()
let view: ReturnType<typeof mount> | null = null
let follows: boolean[] = []

function mountPane(): { el: HTMLElement; target: HTMLElement } {
  const target = document.createElement('div')
  document.body.appendChild(target)
  view = mount(ChatPane, {
    target,
    props: {
      entries: entries.current,
      placeholder: 'nothing yet',
      onlink: () => {},
      resetKey: 'test',
      onfollow: (f: boolean) => follows.push(f),
    },
  })
  const el = target.querySelector<HTMLElement>('.chat-pane-scroll')
  if (!el) throw new Error('chat pane scroll container missing')
  stubGeometry(el, 1000, 600)
  return { el, target }
}

async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
  await vi.advanceTimersByTimeAsync(0)
}

beforeEach(() => {
  // The grace window and its deferred re-check read performance.now(), so
  // the performance clock must advance with the timer clock or the "grace
  // expired" branch can never run inside a test.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
  entries = new ChatPaneTestEntries([entry()])
})

afterEach(() => {
  if (view) void unmount(view)
  view = null
  follows = []
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('ChatPane scroll grace', () => {
  it('an upward wheel tick holds the snap through the grace window, then re-checks', async () => {
    const { el } = mountPane()
    await settle()
    expect(el.scrollTop).toBe(1000) // initial follow snapped

    // User scrolls up (animated): wheel tick + a mid-flight position.
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }))
    el.scrollTop = 400
    entries.push(entry())
    await settle()
    // THE GRACE: the arriving message must NOT snap (that would cancel the
    // in-flight scroll).
    expect(el.scrollTop).toBe(400)

    // Past the 350 ms window the deferred re-check snaps to the bottom.
    await vi.advanceTimersByTimeAsync(360)
    expect(el.scrollTop).toBe(1000)
  })

  it('a downward wheel tick arms nothing — the next message snaps immediately', async () => {
    const { el } = mountPane()
    await settle()
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true }))
    el.scrollTop = 400
    entries.push(entry())
    await settle()
    expect(el.scrollTop).toBe(1000)
  })

  it('ctrl+wheel (the browser zoom gesture) arms nothing', async () => {
    const { el } = mountPane()
    await settle()
    // happy-dom's WheelEvent extends UIEvent, so ctrlKey does not ride the
    // init dict — it has to be patched onto the instance.
    const ev = new WheelEvent('wheel', { deltaY: -120, bubbles: true })
    Object.defineProperty(ev, 'ctrlKey', { value: true })
    el.dispatchEvent(ev)
    el.scrollTop = 400
    entries.push(entry())
    await settle()
    expect(el.scrollTop).toBe(1000)
  })

  it('a detached pane counts unseen messages into the pill; the pill jumps back', async () => {
    const { el, target } = mountPane()
    await settle()

    // Leave the bottom (a user scroll — input, then an upward move —
    // detaches the follow).
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }))
    el.scrollTop = 0
    el.dispatchEvent(new Event('scroll', { bubbles: true }))
    await settle()
    expect(follows.at(-1)).toBe(false)

    entries.push(entry(), entry())
    await settle()
    expect(el.scrollTop).toBe(0) // still reading history — nothing snaps
    const pill = target.querySelector<HTMLElement>('.chat-pane-jump')
    expect(pill).toBeTruthy()
    expect(pill!.querySelector('.chat-pane-jump-count')?.textContent).toBe('2')

    pill!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    expect(el.scrollTop).toBe(1000)
    expect(target.querySelector('.chat-pane-jump')).toBeNull()
  })
})

// Pins the detach rule: a scroll event is dispatched a frame after the
// scrollTop write that caused it and reads the geometry at dispatch time, so
// content that grew in that frame (an emote loading) used to read as "the
// user scrolled up" and stranded the pane with no input at all. Only an
// upward move shortly after scroll input may detach now; every other
// off-bottom scroll event re-snaps. These tests clamp scrollTop like a real
// engine so the distance-from-bottom arithmetic is meaningful.
describe('ChatPane follow detach', () => {
  type Scroller = { setHeight: (h: number) => void }

  function stubClampedGeometry(el: HTMLElement, scrollHeight: number, clientHeight: number): Scroller {
    let height = scrollHeight
    let top = 0
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => height })
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: clientHeight })
    Object.defineProperty(el, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (v: number) => {
        top = Math.max(0, Math.min(v, height - clientHeight))
      },
    })
    return { setHeight: (h) => (height = h) }
  }

  function mountClamped(): { el: HTMLElement; target: HTMLElement; scroller: Scroller } {
    const { el, target } = mountPane()
    const scroller = stubClampedGeometry(el, 1000, 600)
    return { el, target, scroller }
  }

  const scroll = (el: HTMLElement): void => {
    el.dispatchEvent(new Event('scroll', { bubbles: true }))
  }

  it('content growing below the view after a snap re-snaps instead of detaching', async () => {
    const { el, target, scroller } = mountClamped()
    await settle()
    expect(el.scrollTop).toBe(400)

    // The snap's scroll event lands after an emote widened its line.
    scroller.setHeight(1100)
    scroll(el)
    await settle()
    expect(follows).not.toContain(false)
    expect(target.querySelector('.chat-pane-jump')).toBeNull()
    expect(el.scrollTop).toBe(500)
  })

  it('an upward move with no scroll input re-snaps instead of detaching', async () => {
    const { el, target } = mountClamped()
    await settle()
    el.scrollTop = 100
    scroll(el)
    await settle()
    expect(follows).not.toContain(false)
    expect(target.querySelector('.chat-pane-jump')).toBeNull()
    expect(el.scrollTop).toBe(400)
  })

  it('an upward wheel scroll still detaches', async () => {
    const { el, target } = mountClamped()
    await settle()
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }))
    el.scrollTop = 300
    scroll(el)
    await settle()
    expect(follows.at(-1)).toBe(false)
    expect(target.querySelector('.chat-pane-jump')).toBeTruthy()
    expect(el.scrollTop).toBe(300)
  })

  it('an upward scroll key still detaches', async () => {
    const { el } = mountClamped()
    await settle()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }))
    el.scrollTop = 0
    scroll(el)
    await settle()
    expect(follows.at(-1)).toBe(false)
  })

  it('growth inside the wheel grace leaves the in-flight scroll alone until the grace ends', async () => {
    const { el, scroller } = mountClamped()
    await settle()
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }))
    // Before the animated scroll moves, a growth scroll event lands.
    scroller.setHeight(1100)
    scroll(el)
    await settle()
    expect(el.scrollTop).toBe(400) // no snap: it would cancel the animation
    expect(follows).not.toContain(false) // and not moved up: still following

    await vi.advanceTimersByTimeAsync(360)
    expect(el.scrollTop).toBe(500)
  })

  it('a slow sub-pixel scroll still accumulates into a detach', async () => {
    // A slow touchpad scroll, a high-refresh display or a fractional zoom
    // moves the view less than a pixel per scroll event; comparing each
    // event only with the previous one never saw an upward move, and the
    // grace-end re-check then snapped the user back to the bottom.
    const { el } = mountClamped()
    await settle()
    for (let i = 1; i <= 200; i++) {
      el.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true }))
      el.scrollTop = 400 - i * 0.5
      scroll(el)
      await vi.advanceTimersByTimeAsync(8)
    }
    await vi.advanceTimersByTimeAsync(400)
    expect(follows.at(-1)).toBe(false)
    expect(el.scrollTop).toBe(300)
  })

  it('focus moving into the pane (Tab onto an old chat link) can detach', async () => {
    const { el } = mountClamped()
    await settle()
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    el.scrollTop = 0 // the engine scrolled the focused link into view
    scroll(el)
    await settle()
    expect(follows.at(-1)).toBe(false)
    expect(el.scrollTop).toBe(0)
  })

  it('a held pointer (drag-select autoscroll) detaches for as long as it is held', async () => {
    const { el } = mountClamped()
    await settle()
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    // Held well past the input window: the hold itself is the intent.
    await vi.advanceTimersByTimeAsync(5000)
    el.scrollTop = 200
    scroll(el)
    await settle()
    expect(follows.at(-1)).toBe(false)
  })

  it('a released pointer keeps a flick tail counting while it keeps moving up', async () => {
    const { el } = mountClamped()
    await settle()
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointerup'))

    // Kinetic tail right after the release: the user's own scroll.
    await vi.advanceTimersByTimeAsync(300)
    el.scrollTop = 380
    scroll(el)
    await settle()
    expect(follows).not.toContain(false) // still within the 32px band
    // Each upward move refreshes the window, so the tail may outlast it.
    await vi.advanceTimersByTimeAsync(800)
    el.scrollTop = 300
    scroll(el)
    await settle()
    expect(follows.at(-1)).toBe(false)
  })

  it('a released pointer stops counting as intent once the window passes', async () => {
    const { el } = mountClamped()
    await settle()
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointerup'))
    await vi.advanceTimersByTimeAsync(1100)
    el.scrollTop = 100
    scroll(el)
    await settle()
    expect(follows).not.toContain(false)
    expect(el.scrollTop).toBe(400)
  })

  // A touch pan fires pointercancel once native panning starts, and a
  // release outside the window may surface only as a window blur: both end
  // the hold, so a later engine-driven move is no longer the user's.
  it.each([
    ['pointercancel', () => window.dispatchEvent(new PointerEvent('pointercancel'))],
    ['window blur', () => window.dispatchEvent(new Event('blur'))],
  ])('%s releases the pointer hold', async (_name, release) => {
    const { el } = mountClamped()
    await settle()
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    release()
    await vi.advanceTimersByTimeAsync(1100)
    el.scrollTop = 100
    scroll(el)
    await settle()
    expect(follows).not.toContain(false)
    expect(el.scrollTop).toBe(400)
  })
})

describe('ChatPane content resize', () => {
  // happy-dom lays nothing out, so its ResizeObserver never reports; a fake
  // records the observed elements and lets the test fire the callback.
  class FakeResizeObserver {
    static instances: FakeResizeObserver[] = []
    observed: Element[] = []
    constructor(readonly cb: () => void) {
      FakeResizeObserver.instances.push(this)
    }
    observe(el: Element): void {
      this.observed.push(el)
    }
    unobserve(): void {}
    disconnect(): void {
      this.observed = []
    }
  }

  beforeEach(() => {
    FakeResizeObserver.instances = []
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function liveObserver(): FakeResizeObserver {
    const ro = FakeResizeObserver.instances.find((o) => o.observed.length > 0)
    if (!ro) throw new Error('no live ResizeObserver')
    return ro
  }

  it('observes the message list, and its growth re-fits a following pane', async () => {
    const { el, target } = mountPane()
    await settle()
    const ro = liveObserver()
    expect(ro.observed).toContain(el)
    expect(ro.observed).toContain(target.querySelector('.chat-pane-content'))

    // An emote loaded after its message was snapped: the bottom moved down.
    stubGeometry(el, 1100, 600)
    ro.cb()
    expect(el.scrollTop).toBe(1100)
  })

  it('leaves a detached pane where the user put it', async () => {
    const { el } = mountPane()
    await settle()
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }))
    el.scrollTop = 0
    el.dispatchEvent(new Event('scroll', { bubbles: true }))
    await settle()
    expect(follows.at(-1)).toBe(false)

    stubGeometry(el, 1100, 600)
    liveObserver().cb()
    expect(el.scrollTop).toBe(0)
  })
})
