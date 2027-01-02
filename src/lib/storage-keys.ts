/*
 * Central registry of every localStorage key the app uses.
 *
 * Rules of engagement:
 *  - NEVER change a key's string value. localStorage has no migration layer:
 *    renaming a key silently wipes that slice of state for every existing
 *    user on their next launch. Four keys predate the `app-*-v1` convention
 *    (`twitch-favorites-v1`, `twitch-sidebar-visible-v3`,
 *    `fav-notif-channels-v1`, `pip-window-rect-v1`) and keep their
 *    historical names on purpose; unifying them is a deliberate future
 *    migration, not a refactor.
 *  - Every read/write/remove anywhere under src/ goes through this registry
 *    (enforced by storage-keys.test.ts — no string literals at call sites).
 *    One feature, one key: a duplicate value would mean two features
 *    silently overwriting each other.
 *  - `qualityPrefix` is a namespace, not a full key — per-channel quality
 *    is stored as `qualityPrefix + channel`.
 *  - The `legacy*` entries are migration sources only. They are listed so a
 *    future reader does not reintroduce them as live keys by accident.
 *
 * Having every key enumerated in one place is also what would make a
 * settings export/import (favorites backup already exists) a matter of
 * choosing entries here rather than hunting call sites.
 */
export const STORAGE_KEYS = {
  // ---- Player & playback
  volume: 'app-volume-v1',
  muted: 'app-muted-v1',
  qualityPrefix: 'app-quality:',
  lowLatency: 'app-low-latency-v1',
  keepAwake: 'app-keep-awake-v1',
  vodPositions: 'app-vod-positions-v1',
  // Historical name (predates the app- prefix); see header note.
  pipWindowRect: 'pip-window-rect-v1',
  // Experimental native video engine (feature-gated mpv build only)
  mpvEngine: 'app-mpv-engine-v1',
  mpvHwdec: 'app-mpv-hwdec-v1',

  // ---- Appearance & layout
  theme: 'app-theme-v1',
  customThemes: 'app-custom-themes-v1',
  uiScale: 'app-ui-scale-v1',
  // Extras of the gradient and animated themes (theme-frames.css, theme-fx.css)
  themeFrame: 'app-theme-frame-v1',
  themeFrameMotion: 'app-theme-frame-motion-v1',
  themeFrameSpeed: 'app-theme-frame-speed-v1',
  mvFrames: 'app-mv-frames-v1',
  glassOpacity: 'app-glass-opacity-v1',
  // The extras above, saved per theme
  themePresets: 'app-theme-presets-v1',
  barLines: 'app-bar-lines-v1',
  barLinesMotion: 'app-bar-lines-motion-v1',
  // Historical name (predates the app- prefix); see header note.
  sidebarVisible: 'twitch-sidebar-visible-v3',
  chatSize: 'app-chat-size-v1',

  // ---- Chat
  chatVisible: 'app-chat-visible-v1',
  chatTimestamps: 'app-chat-timestamps-v1',
  mentionUsername: 'app-mention-username-v1',
  // Tier 2 notice toggles (each falls back to legacyChatSubnotices while unset)
  chatNoticesSub: 'app-chat-notices-sub-v1',
  chatNoticesGift: 'app-chat-notices-gift-v1',
  chatNoticesRaid: 'app-chat-notices-raid-v1',
  chatNoticesAnnouncement: 'app-chat-notices-announcement-v1',
  chatNoticesStreak: 'app-chat-notices-streak-v1',
  chatRoomstate: 'app-chat-roomstate-v1',
  chatModeration: 'app-chat-moderation-v1',
  chatBits: 'app-chat-bits-v1',
  // Pinned chat messages (gates the fetch itself, unlike the toggles above)
  chatPinned: 'app-chat-pinned-v1',
  chatPinnedDismissed: 'app-chat-pinned-dismissed-v1',
  // Client-side chat mute list
  chatMutedUsers: 'app-chat-muted-v1',

  // ---- Favorites
  // Historical names (predate the app- prefix); see header note.
  favorites: 'twitch-favorites-v1',
  favNotifChannels: 'fav-notif-channels-v1',
  favSortMode: 'app-fav-sort-v1',

  // ---- App behaviour
  closeToTray: 'app-close-to-tray-v1',
  trayIcon: 'app-tray-icon-v1',
  checkUpdates: 'app-check-updates-v1',
  mediaChannel: 'app-media-channel-v1',
  mvStatusBarHidden: 'app-mv-statusbar-hidden-v1',

  // ---- Launch & language
  lastSeenVersion: 'app-last-seen-version-v1',
  locale: 'app-locale-v1',

  // ---- Chat badge art (weekly caches)
  badgeCache: 'app-badge-cache-v1',
  kickBadgeCache: 'app-kick-badge-cache-v1',

  // ---- Platforms
  kickEnabled: 'app-kick-enabled-v1',
  platformRings: 'app-platform-rings-v1',

  // ---- Browse
  browseLanguages: 'app-browse-languages-v1',

  // ---- LEGACY — migration sources only, never write, do not reuse
  // Superseded by the four chatNotices* toggles above; read while unset.
  legacyChatSubnotices: 'app-chat-subnotices-v1',
  // Theater mode no longer persists; removed once on startup.
  legacyTheater: 'app-theater-v1',
} as const

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS]

/**
 * What a storage helper may address: a registry key, or a per-channel entry
 * in the `app-quality:` namespace (`qualityPrefix` + channel). Typing the
 * safeRead/safeWrite wrappers with this makes an off-registry key a
 * compile error instead of a silent state island.
 */
export type StorageKeyArg = StorageKey | `${typeof STORAGE_KEYS.qualityPrefix}${string}`
