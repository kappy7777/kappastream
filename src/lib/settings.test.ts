import { describe, it, expect, beforeEach, vi } from 'vitest'

/*
 * Tier 2 chat-feature toggles (sections 1–6).
 *
 * The settings store is a singleton constructed at module load and reads from
 * localStorage at construction time, so each test re-imports the module
 * (`vi.resetModules`) on a clean localStorage to assert the TRUE defaults and
 * persistence — not the state left over by an earlier test.
 *
 * Acceptance criteria covered here:
 *  - every chat-feature toggle defaults to TRUE on a fresh store (flipped
 *    from opt-in; timestamps and pinned chat stay default-off — pinned gates
 *    a network fetch);
 *  - an explicit 'false' always survives (opt-out persists; the legacy
 *    single-toggle opt-out is honored through the split-key fallback);
 *  - each toggle persists to its own localStorage key and is independent of the
 *    others (toggling one never flips another);
 *  - Toggle C is retroactive: it gates only PRESENTATION, and the predicate
 *    `isMessageStricken` already proved (in irc.test.ts) that flipping the
 *    flag re-evaluates already-stored deletions. Here we assert the store half
 *    of that contract (the flag flips live, with no reconnect).
 */

type SettingsMod = typeof import('./settings.svelte')
let S: SettingsMod

beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  S = await import('./settings.svelte')
})

const KEYS = {
  noticesSub: 'app-chat-notices-sub-v1',
  noticesGift: 'app-chat-notices-gift-v1',
  noticesRaid: 'app-chat-notices-raid-v1',
  noticesAnnouncement: 'app-chat-notices-announcement-v1',
  noticesStreak: 'app-chat-notices-streak-v1',
  legacySubnotices: 'app-chat-subnotices-v1',
  roomstate: 'app-chat-roomstate-v1',
  moderation: 'app-chat-moderation-v1',
  bits: 'app-chat-bits-v1',
} as const

describe('chat-feature toggle defaults', () => {
  it('all chat-feature toggles default to true on a fresh store', () => {
    expect(S.settings.chatNoticesSub).toBe(true)
    expect(S.settings.chatNoticesGift).toBe(true)
    expect(S.settings.chatNoticesRaid).toBe(true)
    expect(S.settings.chatNoticesAnnouncement).toBe(true)
    expect(S.settings.chatNoticesStreak).toBe(true)
    expect(S.settings.chatRoomstate).toBe(true)
    expect(S.settings.chatModeration).toBe(true)
    expect(S.settings.chatBits).toBe(true)
  })

  it('a stored "false" is respected (opt-out persists across reloads)', async () => {
    localStorage.setItem(KEYS.moderation, 'false')
    localStorage.setItem(KEYS.bits, 'false')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.chatModeration).toBe(false)
    expect(mod.settings.chatBits).toBe(false)
    // The others remain on.
    expect(mod.settings.chatNoticesSub).toBe(true)
    expect(mod.settings.chatNoticesGift).toBe(true)
    expect(mod.settings.chatNoticesRaid).toBe(true)
    expect(mod.settings.chatNoticesAnnouncement).toBe(true)
    expect(mod.settings.chatNoticesStreak).toBe(true)
    expect(mod.settings.chatRoomstate).toBe(true)
  })

  it('a junk value is treated as true (default on)', async () => {
    localStorage.setItem(KEYS.noticesSub, 'garbage')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.chatNoticesSub).toBe(true)
  })

  it('timestamps and pinned chat keep their default-off (pinned gates a fetch)', () => {
    expect(S.settings.chatTimestamps).toBe(false)
    expect(S.settings.chatPinned).toBe(false)
  })
})

describe('notice-group split: legacy single-toggle migration', () => {
  it('a legacy "true" turns ALL five groups on (the user had notices enabled)', async () => {
    localStorage.setItem(KEYS.legacySubnotices, 'true')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.chatNoticesSub).toBe(true)
    expect(mod.settings.chatNoticesGift).toBe(true)
    expect(mod.settings.chatNoticesRaid).toBe(true)
    expect(mod.settings.chatNoticesAnnouncement).toBe(true)
    expect(mod.settings.chatNoticesStreak).toBe(true)
  })

  it('a legacy "false" keeps all groups off (an old opt-out survives the default flip)', async () => {
    localStorage.setItem(KEYS.legacySubnotices, 'false')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.chatNoticesSub).toBe(false)
    expect(mod.settings.chatNoticesGift).toBe(false)
    expect(mod.settings.chatNoticesRaid).toBe(false)
    expect(mod.settings.chatNoticesAnnouncement).toBe(false)
    expect(mod.settings.chatNoticesStreak).toBe(false)
  })

  it('an explicit group key OVERRIDES the legacy fallback for that group only', async () => {
    localStorage.setItem(KEYS.legacySubnotices, 'false')
    localStorage.setItem(KEYS.noticesSub, 'true')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.chatNoticesSub).toBe(true)
    // The untouched groups still follow the legacy opt-out.
    expect(mod.settings.chatNoticesGift).toBe(false)
    expect(mod.settings.chatNoticesRaid).toBe(false)
    expect(mod.settings.chatNoticesAnnouncement).toBe(false)
  })
})

describe('chat-feature toggle persistence + independence', () => {
  it('toggleChatModeration writes its own key and leaves the others alone', () => {
    S.settings.toggleChatModeration()
    expect(S.settings.chatModeration).toBe(false)
    expect(localStorage.getItem(KEYS.moderation)).toBe('false')
    // Independence: the other toggles stay on / unwritten.
    expect(S.settings.chatNoticesSub).toBe(true)
    expect(S.settings.chatRoomstate).toBe(true)
    expect(S.settings.chatBits).toBe(true)
    expect(localStorage.getItem(KEYS.noticesSub)).toBeNull()
    expect(localStorage.getItem(KEYS.roomstate)).toBeNull()
    expect(localStorage.getItem(KEYS.bits)).toBeNull()
  })

  it('each toggle persists and flips only itself', () => {
    S.settings.setChatNoticesSub(false)
    S.settings.setChatRoomstate(false)
    S.settings.setChatBits(false)
    expect(S.settings.chatNoticesSub).toBe(false)
    expect(S.settings.chatRoomstate).toBe(false)
    expect(S.settings.chatBits).toBe(false)
    expect(S.settings.chatModeration).toBe(true) // untouched
    expect(localStorage.getItem(KEYS.noticesSub)).toBe('false')
    expect(localStorage.getItem(KEYS.roomstate)).toBe('false')
    expect(localStorage.getItem(KEYS.bits)).toBe('false')
    expect(localStorage.getItem(KEYS.moderation)).toBeNull()
  })

  it('setters are idempotent on the same value', () => {
    S.settings.setChatModeration(true)
    S.settings.setChatModeration(true)
    expect(S.settings.chatModeration).toBe(true)
    expect(localStorage.getItem(KEYS.moderation)).toBe('true')
    S.settings.setChatModeration(false)
    expect(localStorage.getItem(KEYS.moderation)).toBe('false')
  })
})

describe('Toggle C is retroactive (live, no reconnect)', () => {
  it('flipping chatModeration re-evaluates presentation immediately', async () => {
    // The REAL render path: a message deleted earlier in the session is
    // stored with deleted=true (parsing is ungated by design), and ChatPane
    // gates the strike-through at RENDER time — so the toggle must hide and
    // reshow it on the already-mounted pane, with no reconnect or remount.
    const { ChatPaneTestEntries } = await import('./chat-pane-test-entries.svelte')
    const ChatPane = (await import('./ChatPane.svelte')).default
    // Same module cycle as the pane: a statically imported mount() would
    // carry the PRE-reset Svelte runtime and the component's effects would
    // be orphans under it.
    const { mount, unmount } = await import('svelte')
    const entries = new ChatPaneTestEntries([
      {
        key: 'm1',
        tileId: null,
        channel: null,
        override: null,
        msg: {
          kind: 'message',
          id: 'm1',
          username: 'user1',
          color: '#FF0000',
          raw: 'hello',
          parts: [{ type: 'text', text: 'hello' }],
          badges: [],
          isAction: false,
          emoteOnly: false,
          timestamp: 1,
          bits: null,
          userId: null,
          login: 'user1',
          deleted: true,
          deletedReason: 'removed by a moderator',
          systemText: null,
          noticeMsgId: null,
        },
      },
    ])
    const target = document.createElement('div')
    document.body.appendChild(target)
    const view = mount(ChatPane, {
      target,
      props: { entries: entries.current, placeholder: '', onlink: () => {}, resetKey: 'k' },
    })
    const flush = async (): Promise<void> => {
      await new Promise((r) => setTimeout(r, 0))
      await new Promise((r) => setTimeout(r, 0))
    }
    try {
      const messageClass = (): string => target.querySelector('.message')!.className
      expect(S.settings.chatModeration).toBe(true)
      expect(messageClass()).toContain('message--deleted')

      S.settings.toggleChatModeration()
      await flush()
      expect(messageClass()).not.toContain('message--deleted')

      S.settings.toggleChatModeration()
      await flush()
      expect(messageClass()).toContain('message--deleted')
    } finally {
      void unmount(view)
      document.body.innerHTML = ''
    }
  })
})

describe('update-check toggle (default on, opt-out)', () => {
  // The startup update check is the one outbound request that is not a direct
  // consequence of a user action, so it is the one worth gating. It defaults
  // ON (matches the pre-toggle v0.2.6 behaviour); only an explicit 'false'
  // opts out — same shape as close-to-tray.
  const KEY = 'app-check-updates-v1'

  it('defaults to true on a fresh store', () => {
    expect(S.settings.checkUpdates).toBe(true)
  })

  it('a stored "false" is respected (opt-out persists across reloads)', async () => {
    localStorage.setItem(KEY, 'false')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.checkUpdates).toBe(false)
  })

  it('a junk value is treated as true (default on)', async () => {
    localStorage.setItem(KEY, 'garbage')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.checkUpdates).toBe(true)
  })

  it('toggleCheckUpdates flips the value and persists', () => {
    expect(S.settings.checkUpdates).toBe(true)
    S.settings.toggleCheckUpdates()
    expect(S.settings.checkUpdates).toBe(false)
    expect(localStorage.getItem(KEY)).toBe('false')
    S.settings.toggleCheckUpdates()
    expect(S.settings.checkUpdates).toBe(true)
    expect(localStorage.getItem(KEY)).toBe('true')
  })
})

describe('mpv hardware decoding', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it('leaves the choice of decoder to mpv until one is picked', async () => {
    const { settings } = await import('./settings.svelte')
    expect(settings.mpvHwdec).toBe('auto-safe')
  })

  it('keeps software decoding where it was picked', async () => {
    localStorage.setItem('app-mpv-hwdec-v1', 'no')
    const { settings } = await import('./settings.svelte')
    expect(settings.mpvHwdec).toBe('no')
  })
})

describe('multi-view status bar hide/show (persists across reloads)', () => {
  const KEY = 'app-mv-statusbar-hidden-v1'

  it('defaults to shown (false) on a fresh store', () => {
    expect(S.settings.mvStatusBarHidden).toBe(false)
  })

  it('a stored "true" is respected (hidden persists across reloads)', async () => {
    localStorage.setItem(KEY, 'true')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.mvStatusBarHidden).toBe(true)
  })

  it('a junk value is treated as shown (default false)', async () => {
    localStorage.setItem(KEY, 'garbage')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.mvStatusBarHidden).toBe(false)
  })

  it('setMvStatusBarHidden flips the value and persists', () => {
    expect(S.settings.mvStatusBarHidden).toBe(false)
    S.settings.setMvStatusBarHidden(true)
    expect(S.settings.mvStatusBarHidden).toBe(true)
    expect(localStorage.getItem(KEY)).toBe('true')
    S.settings.setMvStatusBarHidden(false)
    expect(S.settings.mvStatusBarHidden).toBe(false)
    expect(localStorage.getItem(KEY)).toBe('false')
  })
})

/*
 * Client-side chat mute list.
 *
 * Matching is on the STABLE `login` field (the lowercased IRC nick), never on a
 * display name. The list is reactive: add/remove re-evaluates the render
 * predicate for messages already in the buffer (live, no reconnect). Input is
 * normalized (lowercased, non-login chars stripped) and deduped; the list is
 * capped so localStorage can't grow unbounded.
 */
const MUTE_KEY = 'app-chat-muted-v1'

describe('mute list defaults', () => {
  it('starts empty on a fresh store', () => {
    expect(S.settings.mutedUsers).toEqual([])
    expect(S.settings.isMuted('anyone')).toBe(false)
  })

  it('a stored list is loaded (opt-in persists across reloads)', async () => {
    localStorage.setItem(MUTE_KEY, JSON.stringify(['troll', 'spammer']))
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.mutedUsers).toEqual(['troll', 'spammer'])
    expect(mod.settings.isMuted('troll')).toBe(true)
  })

  it('junk in storage is dropped, not crash', async () => {
    localStorage.setItem(MUTE_KEY, '{not json')
    vi.resetModules()
    const mod = await import('./settings.svelte')
    expect(mod.settings.mutedUsers).toEqual([])
  })
})

describe('mute list matches on login, never display-name caps', () => {
  it('adding "@TrOlL!" mutes the login "troll" (normalization + stable field)', () => {
    expect(S.settings.addMutedUser('@TrOlL!')).toBe('troll')
    // The render predicate is fed the sender's LOGIN (already lowercased by the
    // IRC parser). A message from login "troll" is hidden regardless of how the
    // sender's display-name is capitalized.
    expect(S.settings.isMuted('troll')).toBe(true)
    expect(S.settings.isMuted('TROLL')).toBe(true)
    expect(S.settings.isMuted('TrOlL')).toBe(true)
  })

  it('a different login that happens to share a display name is NOT muted', () => {
    S.settings.addMutedUser('troll')
    // The match key is the login supplied to isMuted — a different login is not
    // affected even if its display-name visually matches.
    expect(S.settings.isMuted('someoneelse')).toBe(false)
  })

  it('an empty/null login (e.g. an anon USERNOTICE) is never muted', () => {
    S.settings.addMutedUser('troll')
    expect(S.settings.isMuted('')).toBe(false)
    expect(S.settings.isMuted(null)).toBe(false)
    expect(S.settings.isMuted(undefined)).toBe(false)
  })
})

describe('mute list live apply / unapply (retroactive, no reconnect)', () => {
  it('adding a mute immediately hides already-buffered senders', () => {
    expect(S.settings.isMuted('noise')).toBe(false)
    let presented = !S.settings.isMuted('noise')
    expect(presented).toBe(true)
    S.settings.addMutedUser('noise')
    presented = !S.settings.isMuted('noise')
    expect(presented).toBe(false) // hidden now, same buffer
  })

  it('removing a mute shows the sender again immediately', () => {
    S.settings.addMutedUser('noise')
    expect(S.settings.isMuted('noise')).toBe(true)
    S.settings.removeMutedUser('noise')
    expect(S.settings.isMuted('noise')).toBe(false)
  })
})

describe('mute list persistence + input validation', () => {
  it('persists to its own localStorage key', () => {
    S.settings.addMutedUser('troll')
    expect(JSON.parse(localStorage.getItem(MUTE_KEY) ?? '[]')).toEqual(['troll'])
    S.settings.addMutedUser('bot')
    expect(JSON.parse(localStorage.getItem(MUTE_KEY) ?? '[]')).toEqual(['troll', 'bot'])
  })

  it('rejects empty / whitespace-only / punctuation-only input', () => {
    expect(S.settings.addMutedUser('')).toBeNull()
    expect(S.settings.addMutedUser('   ')).toBeNull()
    expect(S.settings.addMutedUser('!!!')).toBeNull()
    expect(S.settings.mutedUsers).toEqual([])
    expect(localStorage.getItem(MUTE_KEY)).toBeNull()
  })

  it('rejects duplicates (case- and decoration-insensitive)', () => {
    S.settings.addMutedUser('troll')
    expect(S.settings.addMutedUser('TROLL')).toBeNull()
    expect(S.settings.addMutedUser('@troll!')).toBeNull()
    expect(S.settings.mutedUsers).toEqual(['troll'])
  })

  it('is capped at MAX_MUTED_USERS (no unbounded localStorage growth)', async () => {
    vi.resetModules()
    const mod = await import('./settings.svelte')
    for (let i = 0; i < mod.MAX_MUTED_USERS; i++) mod.settings.addMutedUser('u' + i)
    expect(mod.settings.mutedUsers).toHaveLength(mod.MAX_MUTED_USERS)
    // Over-cap add is rejected, list unchanged.
    expect(mod.settings.addMutedUser('overflow')).toBeNull()
    expect(mod.settings.mutedUsers).toHaveLength(mod.MAX_MUTED_USERS)
    expect(mod.settings.mutedUsers).not.toContain('overflow')
  })

  it('removeMutedUser is a no-op for an unknown name', () => {
    S.settings.addMutedUser('troll')
    S.settings.removeMutedUser('nobody')
    expect(S.settings.mutedUsers).toEqual(['troll'])
  })
})

describe('restoreVolume (unmute at volume 0)', () => {
  it('tracks the last non-zero volume set this session', async () => {
    const { settings } = await import('./settings.svelte')
    settings.setVolume(0.7)
    expect(settings.restoreVolume()).toBe(0.7)
    settings.setVolume(0)
    expect(settings.volume).toBe(0)
    expect(settings.restoreVolume()).toBe(0.7)
  })

  it('falls back to the persisted launch volume, then half', async () => {
    const { settings } = await import('./settings.svelte')
    expect(settings.restoreVolume()).toBe(1) // default launch volume
    settings.setVolume(0.4)
    vi.resetModules()
    localStorage.setItem('app-volume-v1', '0')
    const fresh = await import('./settings.svelte')
    expect(fresh.settings.volume).toBe(0)
    expect(fresh.settings.restoreVolume()).toBe(0.5)
  })
})

describe('theme revision (re-saving the active custom theme)', () => {
  // Effects that re-read computed theme colours (chat name contrast, the
  // mpv OSC / infoblock feeds, tile OSC feeds) key on themeRev, because the
  // reactive `theme` id does NOT change when the active custom theme is
  // saved again with new values — Svelte skips the equal write.
  it('every setTheme bumps the revision, including the SAME id', () => {
    const rev0 = S.settings.themeRev
    S.settings.setTheme('nord')
    expect(S.settings.theme).toBe('nord')
    expect(S.settings.themeRev).toBe(rev0 + 1)
    S.settings.setTheme('nord') // same id again — still a new application
    expect(S.settings.themeRev).toBe(rev0 + 2)
  })

  it('reapplyTheme (editor cancel/close) bumps too', () => {
    const rev0 = S.settings.themeRev
    S.settings.reapplyTheme()
    expect(S.settings.themeRev).toBe(rev0 + 1)
  })
})

describe('gradient and animated theme effects (document attributes)', () => {
  const root = () => document.documentElement

  it('a fresh store keeps the Amethyst default with no effects', () => {
    expect(S.settings.theme).toBe('amethyst')
    expect(root().dataset.theme).toBe('amethyst')
    expect(root().dataset.gradient).toBeUndefined()
    expect(root().dataset.motion).toBeUndefined()
  })

  it('a gradient theme sets data-gradient only; an animated one adds its motion', () => {
    S.settings.setTheme('nebula')
    expect(root().dataset.theme).toBe('nebula')
    expect(root().dataset.gradient).toBe('')
    expect(root().dataset.motion).toBeUndefined()

    S.settings.setTheme('nebula-drift')
    expect(root().dataset.theme).toBe('nebula-drift')
    expect(root().dataset.gradient).toBe('')
    expect(root().dataset.motion).toBe('drift')

    S.settings.setTheme('christmas')
    expect(root().dataset.motion).toBe('snow')
  })

  it('names the frame art of both groups, on the root and reactively', () => {
    S.settings.setTheme('nebula')
    expect(root().dataset.frameArt).toBe('drift')
    expect([S.settings.themeFrameArt, S.settings.themeMotion]).toEqual(['drift', undefined])
    S.settings.setTheme('jade-koi')
    expect(root().dataset.frameArt).toBe('koi')
    expect([S.settings.themeFrameArt, S.settings.themeMotion]).toEqual(['koi', 'koi'])
    S.settings.setTheme('nord')
    expect(root().dataset.frameArt).toBeUndefined()
    expect(S.settings.themeFrameArt).toBeUndefined()
  })

  it('switching back to a solid theme clears both attributes', () => {
    S.settings.setTheme('aurora-curtains')
    S.settings.setTheme('nord')
    expect(root().dataset.gradient).toBeUndefined()
    expect(root().dataset.motion).toBeUndefined()
  })

  it('a stored animated id survives a reload and re-applies its effects', async () => {
    S.settings.setTheme('synthwave-grid')
    delete root().dataset.gradient
    delete root().dataset.motion
    vi.resetModules()
    S = await import('./settings.svelte')
    expect(S.settings.theme).toBe('synthwave-grid')
    expect(root().dataset.gradient).toBe('')
    expect(root().dataset.motion).toBe('grid')
  })

  it('reapplyTheme restores effects a preview dropped', async () => {
    const fx = await import('./theme-fx')
    S.settings.setTheme('ember-rise')
    fx.clearThemeFx()
    expect(root().dataset.gradient).toBeUndefined()
    S.settings.reapplyTheme()
    expect(root().dataset.gradient).toBe('')
    expect(root().dataset.motion).toBe('rise')
  })
})

describe('theme extras settings', () => {
  const opacity = () => [
    document.documentElement.style.getPropertyValue('--glass-opacity'),
    document.documentElement.style.getPropertyValue('--glass-strip-opacity'),
  ]
  const reload = async () => {
    vi.resetModules()
    S = await import('./settings.svelte')
  }

  it('the frame moves unless it was switched off', async () => {
    expect(S.settings.themeFrameMotion).toBe(true)
    S.settings.toggleThemeFrameMotion()
    expect(localStorage.getItem('app-theme-frame-motion-v1')).toBe('false')
    await reload()
    expect(S.settings.themeFrameMotion).toBe(false)
    localStorage.setItem('app-theme-frame-motion-v1', 'garbage')
    await reload()
    expect(S.settings.themeFrameMotion).toBe(true)
  })

  it('keeps the screen awake unless turned off', async () => {
    expect(S.settings.keepAwake).toBe(true)
    S.settings.toggleKeepAwake()
    await reload()
    expect(S.settings.keepAwake).toBe(false)
    localStorage.setItem('app-keep-awake-v1', 'garbage')
    await reload()
    expect(S.settings.keepAwake).toBe(true)
  })

  it('the tray icon is purple until another one is chosen', async () => {
    expect(S.settings.trayIcon).toBe('purple')
    S.settings.setTrayIcon('black')
    await reload()
    expect(S.settings.trayIcon).toBe('black')
    S.settings.setTrayIcon('white')
    await reload()
    expect(S.settings.trayIcon).toBe('white')
    localStorage.setItem('app-tray-icon-v1', 'garbage')
    await reload()
    expect(S.settings.trayIcon).toBe('purple')
  })

  it('keeps the channel out of the media controls unless turned on', async () => {
    expect(S.settings.mediaChannel).toBe(false)
    S.settings.toggleMediaChannel()
    expect(localStorage.getItem('app-media-channel-v1')).toBe('true')
    await reload()
    expect(S.settings.mediaChannel).toBe(true)
    localStorage.setItem('app-media-channel-v1', 'garbage')
    await reload()
    expect(S.settings.mediaChannel).toBe(false)
  })

  it('the multi-view frames default to the gallery', async () => {
    expect(S.settings.mvFrames).toBe('gallery')
    S.settings.setMvFrames('grid')
    await reload()
    expect(S.settings.mvFrames).toBe('grid')
    localStorage.setItem('app-mv-frames-v1', 'garbage')
    await reload()
    expect(S.settings.mvFrames).toBe('gallery')
  })

  it('the frame’s speed is stepped, bounded and kept', async () => {
    expect(S.settings.themeFrameSpeed).toBe(100)
    S.settings.setThemeFrameSpeed(62)
    expect(S.settings.themeFrameSpeed).toBe(60)
    await reload()
    expect(S.settings.themeFrameSpeed).toBe(60)
    S.settings.setThemeFrameSpeed(400)
    expect(S.settings.themeFrameSpeed).toBe(200)
    S.settings.setThemeFrameSpeed(0)
    expect(S.settings.themeFrameSpeed).toBe(25)
    for (const [stored, read] of [
      ['999', 200],
      ['garbage', 100],
      ['-40', 100],
    ] as const) {
      localStorage.setItem('app-theme-frame-speed-v1', stored)
      await reload()
      expect(S.settings.themeFrameSpeed, stored).toBe(read)
    }
  })

  it('the bars keep the theme’s own opacity until it is set', async () => {
    expect(S.settings.glassOpacity).toBeNull()
    expect(opacity()).toEqual(['', ''])
    S.settings.setTheme('nebula-drift')
    expect(S.settings.shownGlassOpacity).toBe(70)
    S.settings.setTheme('jade-koi')
    expect(S.settings.shownGlassOpacity).toBe(60)

    S.settings.setGlassOpacity(40)
    expect(opacity()).toEqual(['40%', '26%'])
    expect(S.settings.shownGlassOpacity).toBe(40)
    await reload()
    expect(S.settings.glassOpacity).toBe(40)
    expect(opacity()).toEqual(['40%', '26%'])

    S.settings.resetGlassOpacity()
    expect(opacity()).toEqual(['', ''])
    expect(localStorage.getItem('app-glass-opacity-v1')).toBeNull()
  })

  it('an opacity is stepped and clamped, and junk reads as the theme’s own', async () => {
    S.settings.setGlassOpacity(43)
    expect(S.settings.glassOpacity).toBe(45)
    S.settings.setGlassOpacity(0)
    expect(S.settings.glassOpacity).toBe(10)
    S.settings.setGlassOpacity(Number.NaN)
    expect(S.settings.glassOpacity).toBe(10)
    for (const junk of ['', 'abc', '-5', '1e3', '0.4']) {
      localStorage.setItem('app-glass-opacity-v1', junk)
      await reload()
      expect(S.settings.glassOpacity, junk).toBeNull()
    }
    localStorage.setItem('app-glass-opacity-v1', '999')
    await reload()
    expect(S.settings.glassOpacity).toBe(100)
    S.settings.resetGlassOpacity()
  })

  it('above the theme’s own opacity the bars’ art is covered, up to fully at 100 %', async () => {
    const root = document.documentElement
    const cover = (): string | null =>
      root.dataset.glassCover === undefined ? null : root.style.getPropertyValue('--glass-cover')
    S.settings.setTheme('nebula-drift')
    expect(cover()).toBeNull()
    S.settings.setGlassOpacity(70)
    expect(cover()).toBeNull()
    S.settings.setGlassOpacity(40)
    expect(cover()).toBeNull()
    S.settings.setGlassOpacity(85)
    expect(cover()).toBe('0.5')
    S.settings.setGlassOpacity(100)
    expect(cover()).toBe('1')
    // A theme with thinner glass of its own counts from there.
    S.settings.setGlassOpacity(80)
    expect(cover()).toBe('0.333')
    S.settings.setTheme('jade-koi')
    expect(cover()).toBe('0.5')
    delete root.dataset.glassCover
    root.style.removeProperty('--glass-cover')
    await reload()
    expect(cover()).toBe('0.5')
    S.settings.resetGlassOpacity()
    expect(cover()).toBeNull()
    expect(root.style.getPropertyValue('--glass-cover')).toBe('')
  })
})

describe('Kick support toggle (default off, opt-in)', () => {
  const KEY = 'app-kick-enabled-v1'

  it.each([
    [null, false],
    ['true', true],
    ['false', false],
    ['junk', false],
  ])('a stored %s reads as %s', async (stored, expected) => {
    if (stored !== null) localStorage.setItem(KEY, stored)
    vi.resetModules()
    S = await import('./settings.svelte')
    expect(S.settings.kickEnabled).toBe(expected)
  })
})

describe('Browse languages (default all)', () => {
  it.each([
    [null, []],
    ['["de","fr"]', ['de', 'fr']],
    ['junk', []],
  ])('a stored %s reads as %j', async (stored, expected) => {
    if (stored !== null) localStorage.setItem('app-browse-languages-v1', stored)
    vi.resetModules()
    S = await import('./settings.svelte')
    expect(S.settings.browseLanguages).toEqual(expected)
  })
})

describe('platform rings (default off, only with Kick)', () => {
  const load = async (stored: Record<string, string>) => {
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value)
    vi.resetModules()
    const mark = await import('./platform-mark')
    return { ring: mark.platformRing('kick:chan1'), tag: mark.platformTag('kick:chan1') }
  }

  it('shows neither ring nor label without Kick', async () => {
    expect(await load({ 'app-platform-rings-v1': 'true' })).toEqual({ ring: undefined, tag: undefined })
  })

  it('shows the label with Kick', async () => {
    expect(await load({ 'app-kick-enabled-v1': 'true' })).toEqual({ ring: undefined, tag: 'kick' })
  })

  it('adds the ring when the rings are turned on', async () => {
    expect(await load({ 'app-kick-enabled-v1': 'true', 'app-platform-rings-v1': 'true' })).toEqual({
      ring: 'kick',
      tag: 'kick',
    })
  })
})
