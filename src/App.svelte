<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import Hls from 'hls.js'
  import { invoke, isTauri } from '@tauri-apps/api/core'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { renderMessage, isEmoteOnly, type Emote } from './lib/emotes'
  import './lib/emote.css'
  import { activeRoomModes, type ParsedMessage, type RoomState } from './lib/irc'
  import { ChatSession, type ChatMessage, type ChatConnectionStatus } from './lib/chat-session.svelte'
  import ChatPane from './lib/ChatPane.svelte'
  import ChatModesPill from './lib/ChatModesPill.svelte'
  import AboutModal from './lib/AboutModal.svelte'
  import ChannelInfoModal from './lib/ChannelInfoModal.svelte'
  import ShortcutsHelp from './lib/ShortcutsHelp.svelte'
  import { singleChatEntries } from './lib/merged-chat'
  import { UI_ZOOM_VAR, shouldCompensateViewportUnits, zoomDivisor } from './lib/ui-zoom'
  import Sidebar from './lib/Sidebar.svelte'
  import PlayerControls from './lib/PlayerControls.svelte'
  import Settings from './lib/Settings.svelte'
  import NotifyMenu from './lib/NotifyMenu.svelte'
  import SearchBox from './lib/SearchBox.svelte'
  import BrowseView from './lib/BrowseView.svelte'
  import ChannelContent from './lib/ChannelContent.svelte'
  import UpdateBanner from './lib/UpdateBanner.svelte'
  import WelcomeOverlay from './lib/WelcomeOverlay.svelte'
  import { updateStore } from './lib/update.svelte.ts'
  import { settings } from './lib/settings.svelte.ts'
  import { STORAGE_KEYS } from './lib/storage-keys'
  import { liveSourceUrl, toKsvodProxyUrl, shouldRecoverStallAfterPause } from './lib/playback'
  import { channelLabel, channelPageUrl, platformOf } from './lib/channel-name'
  import { PLATFORM_NAMES, platformRing, platformTag } from './lib/platform-mark'
  import { PlaybackSession, resolveLiveStream } from './lib/playback-session.svelte'
  import {
    HtmlVideoBackend,
    MpvBackend,
    selectVideoBackend,
    type MpvAvailability,
    type VideoBackend,
  } from './lib/video-backend'
  import { pipController } from './lib/pip-controller.svelte.ts'
  import { sleepTimer, formatSleepRemaining } from './lib/sleep-timer.svelte.ts'
  import { vodPositions } from './lib/vod-positions.svelte.ts'
  import { resolveShortcut } from './lib/shortcuts'
  import { firstLaunch } from './lib/first-launch.svelte'
  import {
    collabBadge,
    fetchLiveStatus,
    formatUptimeElapsed,
    type LiveStatus,
    favoritesStore,
    isValidChannelName,
    normalizeChannelName,
  } from './lib/favorites.svelte'
  import type { ChannelVideo, ChannelClip } from './lib/gql'
  import { fetchClipInfo } from './lib/channel-data'
  import { CHANNEL_ID_RE, fetchCollaborators, GQL_REFRESH_INTERVAL_MS, type Collaborator } from './lib/gql'
  import { VodPlaybackController, formatVodTime } from './lib/vod-playback.svelte.ts'
  import { VodChatController, fetchVodComments } from './lib/vodchat.svelte.ts'
  import { initBadgeRefresh } from './lib/badges'
  import { notifications } from './lib/notifications.svelte.ts'
  import { tooltipState } from './lib/tooltip.svelte.ts'
  import { tileStore } from './lib/tile-store.svelte.ts'
  import { bindMediaSessionPlayPause, setMediaSessionMetadata, type MediaSessionControls } from './lib/media-session'
  import { trackPlayback } from './lib/keep-awake'
  import {
    bindPageMprisActions,
    createPageMprisReporter,
    pageMediaElement,
    pageMediaState,
    watchMediaElement,
  } from './lib/page-mpris'
  import MultiView from './lib/MultiView.svelte'
  import PinnedMessage from './lib/PinnedMessage.svelte'
  import { pinnedChat } from './lib/pinned-chat.svelte'
  import { parseClipUrl } from './lib/chat-links'
  import { openExternal } from './lib/open-url'
  import { toast, currentToast } from './lib/toast.svelte'
  import { t } from './lib/i18n/index.svelte'
  import { initStreamlinkVersion, installedStreamlinkVersion, streamlinkFloorHint } from './lib/streamlink-floor'
  import { formatCompact, formatAge } from './lib/format'
  import { effectiveQualities, mpvQualities } from './lib/qualities'
  import { fitContentRect } from './lib/video-fit'
  import { setThemeFocus, themeFocus } from './lib/theme-focus.svelte'
  import { THEME_FRAME_GAP, THEME_FRAME_INSET } from './lib/theme-fx'
  import { frameRectIn, frameStateFor } from './lib/theme-frame'
  import ThemeBackdrop from './lib/ThemeBackdrop.svelte'
  import ThemeFrame from './lib/ThemeFrame.svelte'
  import BarEdge from './lib/BarEdge.svelte'
  import BarLayer from './lib/BarLayer.svelte'
  import ThemeLayers from './lib/ThemeLayers.svelte'
  import FocusBrackets from './lib/FocusBrackets.svelte'
  import StartStage from './lib/StartStage.svelte'
  import {
    apertureHoles,
    backdropRects,
    clearApertureHole,
    frameClipPath,
    setApertureHole,
    surfaceApertureHole,
    type ApertureRect,
  } from './lib/native-aperture.svelte'
  import { CHAT_SIZE_MAX, CHAT_SIZE_MIN, nextChatSize } from './lib/chat-size'
  import { mentionMatcher } from './lib/mention'

  // Tauri v2 webview origin differs by engine, and that changes whether a
  // DIRECT cross-origin XHR (hls.js fetching a live manifest) is allowed:
  //   Linux/macOS (WebKit) -> origin `tauri://localhost` (opaque scheme;
  //     WebKit is lenient about cross-origin XHR from a non-http origin, so
  //     the live CDN can be hit directly without CORS).
  //   Windows   (WebView2) -> origin `http://tauri.localhost` (a real origin;
  //     Chromium enforces CORS strictly). Twitch's live weaver playlist does
  //     not reliably send Access-Control-Allow-Origin, so a direct manifest
  //     GET fails with `networkError (manifestLoadError)`.
  // Fix: on Windows the live manifest (and its segments) are routed through
  // the ksvod Rust proxy (fetch via reqwest + CORS header), exactly like VODs.
  // VODs always go through the proxy on every platform; clips use native
  // <video> (CORS-exempt). See toKsvodProxyUrl / attachStream.
  //
  // `isWindows` is the switch that picks the routing above. It is resolved
  // AUTHORITATIVELY from the Rust binary's compile-time target via the
  // `target_os` command (std::env::consts::OS) — NOT from navigator.userAgent:
  // WebView2's UA is Chromium's and is not contractually stable, and this
  // codebase already overrides the UA for GQL, so a substring match was the
  // wrong tool for a load-bearing switch whose failure is silent and total
  // (manifestLoadError). isTauri() can't substitute either — it's true on both
  // Linux and Windows, so it can't tell the engines apart. Resolved once on
  // mount; every use site (attachStream, PiP, the proxy prefix in
  // toKsvodProxyUrl) is user-triggered and runs after that resolves.
  let isWindows = $state(false)

  // Whether the external-player handoff exists on this build: false inside
  // the Flatpak (the sandbox cannot start programs on the host), which
  // removes the PlayerControls mpv button. Default true; a failed probe
  // keeps the button (the Rust side denies the handoff anyway).
  let externalPlayerSupported = $state(true)

  onMount(() => {
    if (!isTauri()) return
    void invoke<string>('target_os')
      .then((os) => {
        isWindows = os === 'windows'
        // The platform also picks the out-of-the-box UI scale (Windows
        // starts at 1×, everywhere else at 1.25×).
        settings.notePlatformOs(os)
      })
      .catch((e) => {
        console.error('[platform] target_os failed; assuming non-Windows (live playback may regress on Windows)', e)
      })
    void invoke<boolean>('external_player_supported')
      .then((supported) => {
        externalPlayerSupported = supported
      })
      .catch((e) => {
        console.error('[platform] external_player_supported failed; keeping the handoff button', e)
      })
  })

  // Viewport-unit zoom compensation, decided per ENGINE at runtime. Whether
  // documentElement.style.zoom rescales viewport units differs by engine and
  // by version (see lib/ui-zoom.ts): WKWebView never rescales them, WebKitGTK
  // stops rescaling them from 2.54 on, WebView2 still does — and a wrong
  // platform guess either overflows the viewport or shrinks the UI to
  // 1/zoom × the window. So instead of branching on the platform we measure:
  // .vh-probe is a 100vh-tall fixed element, .vh-ref anchors to both viewport
  // edges; their height ratio is `zoom` exactly when the engine does NOT
  // rescale viewport units, ~1 when it does. The CSS divides viewport-unit
  // sizes by `var(--ui-zoom, 1)`; this effect writes the zoom divisor there
  // when the measurement says compensate, an explicit 1 otherwise (the same
  // value the `1` fallback already gives an unset variable). Reacts to the
  // live UI-scale value — settings applies the zoom synchronously before
  // effects re-run, so the probes measure the new zoom, not the old one.
  let vhProbeEl: HTMLElement | undefined = $state()
  let vhRefEl: HTMLElement | undefined = $state()

  $effect(() => {
    void settings.uiScale
    if (!vhProbeEl || !vhRefEl) return
    const scale = settings.uiScale
    const ratio = vhProbeEl.getBoundingClientRect().height / vhRefEl.getBoundingClientRect().height
    const compensate = shouldCompensateViewportUnits(ratio, scale)
    document.documentElement.style.setProperty(UI_ZOOM_VAR, compensate ? String(zoomDivisor(scale)) : '1')
    console.info(`[ui-zoom] vh ratio ${ratio.toFixed(3)} at scale ${scale}: compensate=${compensate}`)
  })

  // Sleep timer expiry = STOP playback completely (not just pause): tear down
  // the HLS player (no more segment fetches) and, on a live stream, also drop
  // the IRC chat connection and clear the buffer. VOD/clip playback has no live
  // chat to stop, so only the video/segments are torn down (channel identity is
  // kept so the user can resume / return to live).
  onMount(() => {
    sleepTimer.setOnFire(() => {
      if (multiView) {
        // Multi-view: the sleep timer stops ALL tiles (every tile's hls.js +
        // streamlink resolve + IRC session). Mode stays on with an empty grid.
        tileStore.exitAll()
        toast(t('toast_sleepStopped'))
        return
      }
      if (playback.kind === 'live') {
        disconnect()
      } else {
        disconnectStream()
      }
      toast(t('toast_sleepStopped'))
    })
  })

  type PlayerStatus = 'idle' | 'resolving' | 'loading' | 'playing' | 'paused' | 'offline' | 'error'

  let channelInput = $state('')
  let browseOpen = $state(false)
  let channelJoined: string | null = $state(null)
  // The single-stream IRC chat runs on ONE ChatSession — the SAME class
  // multi-view uses per tile (the socket + reconnect + dispatch copy that
  // used to live here was deleted in its favour). Created per
  // channel-connect in connect(), disposed on disconnect() and on the
  // VOD/clip takeover (stopChatOnly — the disposed object stays referenced
  // so its third-party emote map keeps feeding the VOD chat renderer).
  let chatSession = $state<ChatSession | null>(null)
  // Bumped on every connect(): a DIRECT live-to-live switch swaps the session
  // synchronously (disconnect + new session inside one handler), so the chat
  // status never observably passes through 'idle'. The pane's reset key needs
  // the JOIN identity (serial + channel), not just live-vs-idle, or the new
  // channel's chat inherits the old follow state — scrolled up, stale pill.
  let chatJoinSerial = $state(0)
  // UI reads of the session's reactive state; empty/idle fallbacks while no
  // session exists. All of these are only ever REASSIGNED inside the session
  // (never mutated in place), so property-read tracking is sufficient.
  const status = $derived<ChatConnectionStatus>(chatSession?.status ?? 'idle')
  const emoteStatus = $derived(chatSession?.emoteStatus ?? ('idle' as const))
  const roomState = $derived<RoomState>(chatSession?.roomState ?? {})
  // Third-party emote map (7TV/BTTV/FFZ, channel + global) for the chat
  // renderer + pinned-message banner. A $derived off the session so the
  // banner re-resolves when a channel's emotes land (message parts are baked
  // on arrival and are unaffected).
  const thirdPartyMap = $derived(chatSession?.thirdParty ?? new Map<string, Emote>())

  let playerStatus = $state<PlayerStatus>('idle')
  let playerError = $state('')
  let videoEl = $state<HTMLVideoElement | undefined>(undefined)
  // Multi-stream split view. ALWAYS OFF on startup and NEVER persisted
  // (starting in multi-view after a restart would be surprising and would
  // spawn up to 4 streamlink resolves + 4 hls.js instances on launch). When
  // on, MultiView.svelte renders the tile grid INSTEAD of App.svelte's
  // single-stream `.main`; the chat pane is the shared ChatPane component
  // either way. (The state itself is declared near the top of the script —
  // the native-engine selection reads it; see toggleMultiView for policy.)
  let multiView = $state(false)

  // ---- Native video engine (experimental, mpv-embed builds) ---------------
  // Available = the build carries the feature AND the native surface came up.
  // In default builds the mpv_available command does not exist — the
  // rejection maps to false and every gate below stays closed. The probe is
  // NOT a free read: it bootstraps engine 0 (a libmpv core, a GL context,
  // and the webview reparent into the shared GtkOverlay), so it only runs
  // while the engine is opted in — reactively, so flipping the toggle on
  // probes (and a default-off launch creates no engine at all).
  let mpvAvailable = $state(false)
  $effect(() => {
    if (!settings.mpvEngine || !isTauri()) return
    void invoke<MpvAvailability>('mpv_available')
      .then((a) => {
        mpvAvailable = a?.available === true
      })
      .catch(() => {
        mpvAvailable = false
      })
  })
  // The pure selection (unit-tested in video-backend.test.ts): the single
  // player uses mpv only when the user opted in, the engine is actually
  // there, and neither multi-view nor the PiP window owns playback.
  const mpvSelected = $derived(
    selectVideoBackend({
      mpvEngineOn: settings.mpvEngine,
      mpvAvailable,
      multiView,
      pipOpen: pipController.isOpen,
    }) === 'mpv',
  )
  // The native backend lives while it is selected (across streams); created
  // and disposed here so event subscriptions track the engine selection, not
  // individual loads.
  let mpvBackend = $state<MpvBackend | null>(null)
  $effect(() => {
    if (mpvSelected && !mpvBackend) {
      mpvBackend = new MpvBackend()
    } else if (!mpvSelected && mpvBackend) {
      const stale = mpvBackend
      mpvBackend = null
      void stale.dispose() // unsubscribes + mpv_stop (hides the surface)
    }
  })
  // True while a stream is actually loaded on the native engine — drives the
  // page's transparent "video hole" (CSS at the bottom) and the rect pusher.
  let nativeVideoActive = $state(false)
  // The native engine has presented its first frame (backend 'playing'),
  // mirroring the Rust-side surface reveal on PlaybackRestart: the aperture
  // hole opens only then, so the loading/error overlays render over the
  // normal themed page instead of over the black floor beneath the video.
  // Stays true across channel switches (the surface keeps showing the old
  // frame while the new one loads) and resets on teardown.
  let nativePresented = $state(false)
  // The last rect pushed to mpv_set_rect for engine 0 (visual px) — the
  // aperture hole derives from this exact geometry (clipped at the scroll
  // viewport's top), never a second computation.
  let nativeSurfaceRect = $state<{ x: number; y: number; w: number; h: number } | null>(null)
  // True while ANY native (mpv) surface is live: the single player's engine,
  // OR multi-view tiles (native whenever the engine setting is on and the
  // engine compiled in — the same condition MultiView derives as
  // tilesNative). Drives the app--native-video root class, whose aperture
  // rules (transparent canvas/.app/.video-pane/.player chain, invisible
  // <video> anchor, the backdrop, the fullscreen chrome hiding) must hold
  // in multi-view too.
  const anyNativeSurface = $derived(nativeVideoActive || (multiView && settings.mpvEngine && mpvAvailable))
  // Intrinsic display aspect (width/height) of the CURRENT stream. NaN until
  // the active backend reports dimensions (hls: the <video>'s metadata;
  // mpv: video-params via mpv://aspect). Feeds the shared content rect
  // below — 16/9 until known, reset by teardownPlayer.
  let videoAspect = $state(Number.NaN)

  // The playback backend every state read / transport write goes through
  // (VideoBackend in lib/video-backend.ts): the native backend while it
  // actually OWNS playback, otherwise the HTML wrapper over the single
  // player's <video> element (pure delegation). "Selected" is not enough: a
  // FAILED native load falls back to hls.js for the item (nativeVideoActive
  // stays false), and driving the idle engine from then on would leave the
  // fallback muted with play/pause/volume doing nothing. The element remounts
  // per stream ({#if playerActive} unmounts it), so the HTML backend is
  // derived from it and is recreated with it.
  const videoBackend = $derived.by((): VideoBackend | null => {
    if (mpvSelected && mpvBackend && nativeVideoActive) return mpvBackend
    return videoEl ? new HtmlVideoBackend(videoEl) : null
  })
  $effect(() => (videoBackend ? trackPlayback(videoBackend) : undefined))
  $effect(() => {
    if (isTauri()) void invoke('set_keep_awake', { on: settings.keepAwake }).catch(() => {})
  })
  // Last position seen on a timeupdate, whichever backend reported it — the
  // engine-flip effect below uses it to carry a VOD position across the swap.
  let lastVideoPosition = 0
  // The matching duration snapshot (NaN until known). The engine-flip save
  // needs it AFTER the selection already flipped, when the derived backend
  // resolves to the inert <video> and can no longer be asked.
  let lastVideoDuration = Number.NaN
  // Mirrors PlayerControls' effective visibility (visible && controlsShown) so
  // the VOD/clip "Back to live" banner can auto-hide with the controls during
  // playback and reappear on mouse activity. Defaults true so the banner shows
  // before the first callback lands.
  let controlsVisible = $state(true)
  let quality = $state<string>('best')
  let pendingQuality: string | null = $state(null)
  // Quality variants the joined channel ACTUALLY offers right now (the
  // stream_qualities streamlink probe), or null while unknown — the quality
  // menu lists only real variants (a channel transcoding 720p60 but not
  // 720p must not offer plain "720p"). See refreshAvailableQualities.
  let availableQualities = $state<string[] | null>(null)
  let qualitiesProbedFor = ''
  let activeStatus: LiveStatus = $state({ state: 'unknown' })

  /** The channel's avatar once a status fetch has landed (desktop media
   *  controls show it as cover art; null = unknown, keep the app icon). */
  function avatarOf(s: LiveStatus | null): string | null {
    if (!s || (s.state !== 'live' && s.state !== 'offline')) return null
    return s.avatarUrl || null
  }

  // VOD / clip playback mode. 'live' is the default (coupled chat + live
  // stream). 'vod' / 'clip' swap the player source to a past broadcast (HLS via
  // resolve_vod) or a clip (direct MP4 via GQL videoQualities) and STOP live
  // chat — a VOD/clip has no live chat. `playerActive` reuses the player
  // subtree (which otherwise renders only while a channel is joined) so the
  // <video> + controls exist in VOD/clip mode too. Restored to 'live' on any
  // channel (re)connect (see connect()).
  type Playback =
    | { kind: 'live' }
    | { kind: 'vod'; id: string; title: string; game: string; viewCount: number; createdAt: string }
    | { kind: 'clip'; slug: string; title: string; game: string; viewCount: number; createdAt: string }
  let playback = $state<Playback>({ kind: 'live' })
  // The scroll container that reveals the channel-content sections below the
  // fold. Reset to the top on every channel change.
  let videoScrollEl = $state<HTMLElement | null>(null)
  let contentRef = $state<HTMLElement | null>(null)

  // VOD playback support (scrub-bar extras, resume machinery, position
  // save/restore, the resume bar) lives in VodPlaybackController — extracted
  // from App.svelte; only the player lifecycle itself stays here. The
  // proxyUrl/getBackend indirection keeps the controller platform- and
  // engine-agnostic (it rewrites storyboard JSON reads through the ksvod
  // proxy and reads the playback backend's position at call time).
  const vodCtl = new VodPlaybackController({
    // Reads isWindows at call time (the shared helper is pure and takes the
    // flag as an argument) — same reactivity as the old local function.
    proxyUrl: (httpsUrl: string) => toKsvodProxyUrl(httpsUrl, isWindows),
    getBackend: () => videoBackend,
  })
  function currentVodId(): string | null {
    return playback.kind === 'vod' ? playback.id : null
  }

  // The quality menu the HTML bar offers. On the native engine the list is
  // the mpv variant (audio_only withheld — the native surface has no video
  // track to present, so switching to it leaves nothing in-frame), the hls
  // vocabulary otherwise. Clips have a fixed quality — no menu.
  const menuQualities = $derived(
    playback.kind === 'clip'
      ? undefined
      : nativeVideoActive
        ? mpvQualities(availableQualities)
        : effectiveQualities(availableQualities),
  )

  function loadSidebarMode(): 'full' | 'icons' | 'hidden' {
    try {
      const v = localStorage.getItem(STORAGE_KEYS.sidebarVisible)
      if (v === 'false') return 'hidden'
      if (v === 'icons') return 'icons'
      if (v === 'true') return 'full'
      if (v === 'full') return 'full'
      if (v === 'hidden') return 'hidden'
      return 'full'
    } catch {
      return 'full'
    }
  }
  let sidebarMode = $state(loadSidebarMode())
  // Auto-minimize: below this viewport width a 'full' sidebar renders in the
  // normal icons mode instead (the SAME mode the panel button switches to —
  // hover tooltips, centered avatars, everything). The user's persisted
  // sidebarMode is NOT overwritten: it is the preferred mode, and the
  // effective one below derives from it + the window size, so growing the
  // window restores 'full' by itself. (Replaces the old pure-CSS
  // @media (max-width: 900px) squeeze in Sidebar.svelte, which rendered a
  // 50px bar WITHOUT the icons-mode logic — no hover infos.)
  const SIDEBAR_COMPACT_WIDTH = 900
  let viewportWidth = $state(window.innerWidth)
  function onWindowResize(): void {
    viewportWidth = window.innerWidth
  }
  const compactViewport = $derived(viewportWidth < SIDEBAR_COMPACT_WIDTH)
  const effectiveSidebarMode = $derived(sidebarMode === 'full' && compactViewport ? 'icons' : sidebarMode)
  let aboutOpen = $state(false)
  // The channel-info (About-style) modal opened from the status-bar Info
  // button. The modal itself fetches its data on mount, so the only GQL
  // channel-info request is the one the button press triggers.
  let channelInfoOpen = $state(false)
  // Whether a Settings-owned overlay (the panel itself or the custom-theme
  // editor) is open — Settings reports it so player shortcuts stay
  // suppressed behind it, like about/browse/help.
  let settingsOverlayOpen = $state(false)
  // (multiView itself is declared near the top — the native-engine selection
  // reads it before this point. Full rationale comment there.)
  // The audio-authority tile's <video>, registered by Tile.svelte so the
  // keyboard shortcuts (space/k/m/arrows/f) target the AUTHORITY tile in
  // multi-view. The shortcut target deliberately follows the audio authority
  // (not the active chat tab): the shortcuts are media controls whose feedback
  // is audible, and only the authority tile persists volume/mute to settings.
  let authorityTileVideo = $state<HTMLVideoElement | null>(null)
  // The same tile's playback BACKEND while it runs the native engine (the
  // <video> is inert then — App's shortcuts drive the backend instead).
  let authorityTileBackend = $state<VideoBackend | null>(null)
  // The same tile's play/pause handle (Tile.togglePlay). The keyboard
  // shortcut routes through the TILE's session — its userPaused flag is what
  // the tile's own onPause stall-recovery watcher respects; pausing the
  // element from App's session looked like a stall and auto-resumed ~1 s
  // later, so Space/K never stuck on hls tiles.
  let authorityTileControls = $state<{ togglePlay: () => void; isPaused: () => boolean } | null>(null)
  // The authority tile's native ENGINE id (null while it plays hls) — only
  // consumed by the MPRIS authority effect below.
  let authorityTileEngine = $state<number | null>(null)
  let tooltipEl: HTMLElement | undefined = $state()
  let tooltipPos = $state({ left: 0, top: 0 })
  let probeEl: HTMLElement | undefined = $state()
  // k = visual pixels per CSS pixel for a position:fixed element under the
  // current UI-scale zoom. Chromium, webkit2gtk AND WKWebView (macOS) each
  // disagree on how documentElement zoom re-scales fixed elements, so instead
  // of assuming a formula we measure it with a hidden probe (see .zoom-probe
  // below). All tooltip math runs in VISUAL space (target/tip rects are
  // visual) and only divides by k at the very end to produce the CSS left/top
  // to set. (Some engines have a SECOND, separate zoom divergence: they do
  // not rescale viewport units with documentElement zoom — WKWebView always,
  // WebKitGTK from 2.54 on — which the --ui-zoom compensation below + the
  // calc(... / var(--ui-zoom, 1)) sizing in the stylesheets address. The two
  // divergences are independent.)
  let zoomK = $state(1)
  // The window box in VISUAL px (the documentElement rect — window.innerWidth
  // has an engine-dependent zoom space). The native-video backdrop computes
  // its painted rects in this space and divides by zoomK for styling, the
  // same discipline as the tooltip math below.
  let visualWinBox = $state({ w: 0, h: 0 })

  $effect(() => {
    // Recompute k when the UI scale changes (and once the probe mounts).
    void settings.uiScale
    if (!probeEl) return
    const r = probeEl.getBoundingClientRect()
    zoomK = r.left / 100 || 1
    const root = document.documentElement.getBoundingClientRect()
    visualWinBox = { w: Math.round(root.width), h: Math.round(root.height) }
  })

  // Window resizes move the visual box without a zoom change to re-run the
  // probe effect above.
  $effect(() => {
    const onResize = (): void => {
      const root = document.documentElement.getBoundingClientRect()
      visualWinBox = { w: Math.round(root.width), h: Math.round(root.height) }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  })

  $effect(() => {
    if (!tooltipState.visible || !tooltipState.rect || !tooltipEl) return
    void zoomK // reposition if the zoom factor changed while a tooltip is up
    const target = tooltipState.rect
    const tip = tooltipEl.getBoundingClientRect()
    // Visual viewport bounds — same visual space as target/tip. Using the
    // documentElement rect (not window.innerWidth, whose zoom space is also
    // engine-dependent) keeps the edge clamp consistent with the rects.
    const root = document.documentElement.getBoundingClientRect()
    const vw = root.width
    const vh = root.height
    const m = 8
    const k = zoomK || 1
    const halfW = tip.width / 2
    let left = target.left + target.width / 2
    let top = target.bottom + m
    if (left - halfW < m) left = halfW + m
    else if (left + halfW > vw - m) left = vw - halfW - m
    if (top + tip.height > vh - m) {
      const flipped = target.top - tip.height - m
      top = flipped >= m ? flipped : Math.max(m, vh - tip.height - m)
    }
    tooltipPos = { left: left / k, top: top / k }
  })

  function openAbout(): void {
    aboutOpen = true
  }

  function openChannelInfo(): void {
    channelInfoOpen = true
  }

  // ---- Custom title bar (the main window is decorations:false) ----
  // The top header doubles as the window's title bar: draggable via
  // data-tauri-drag-region, hosts the window controls (minimize/maximize/
  // close), and the window gets edge resize handles below — a borderless
  // window gets no server-side resize edges on Wayland. Mirrors PipWindow.
  function currentWin() {
    // Returns the Tauri Window handle, or null when not running under Tauri
    // (so callers' `?.` chains no-op cleanly outside the app shell).
    return isTauri() ? getCurrentWindow() : null
  }

  let isMaximized = $state(false)
  // Authoritative fullscreen state. Under Tauri this mirrors the real
  // window state via onResized (so exiting via the OS — Esc / menu bar —
  // still updates the control); outside Tauri it tracks the HTML5
  // Fullscreen API via the fullscreenchange event. Owned here (not in
  // PlayerControls) so the F shortcut and the button share one source.
  let isFullscreen = $state(false)
  const winResizeUnlisteners: Array<() => void> = []

  // Tauri's startResizeDragging takes a ResizeDirection union it doesn't
  // export, so derive the type from the typed method signature.
  type ResizeDirection = Parameters<ReturnType<typeof getCurrentWindow>['startResizeDragging']>[0]
  function winMinimize(): void {
    void currentWin()
      ?.minimize()
      .catch(() => {
        /* ignore */
      })
  }
  function winToggleMaximize(): void {
    void currentWin()
      ?.toggleMaximize()
      .catch(() => {
        /* ignore */
      })
  }
  function winClose(): void {
    void currentWin()
      ?.close()
      .catch(() => {
        /* ignore */
      })
  }
  function startWinResize(direction: ResizeDirection): void {
    void currentWin()
      ?.startResizeDragging(direction)
      .catch(() => {
        /* ignore */
      })
  }

  // Double-click on empty title-bar space toggles maximize. Tauri's drag.js
  // would also fire its own internal_toggle_maximize on double-click of a
  // drag region — but we deliberately do NOT grant allow-internal-toggle-
  // maximize (see capabilities), so this explicit handler is the sole path
  // (granting it would double-toggle: maximize then restore). Double-clicks
  // that land on an interactive control (buttons/inputs) are ignored.
  function onTitleDblClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null
    if (target && target.closest('button, input, a, [contenteditable="true"]')) return
    winToggleMaximize()
  }
  function closeAbout(): void {
    aboutOpen = false
  }
  function closeChannelInfo(): void {
    channelInfoOpen = false
  }

  // If the joined channel goes away while the info modal is open (stream
  // error / takeover), reset the flag too — otherwise the next join would
  // re-open the modal (and fire its fetch) without a button press.
  $effect(() => {
    if (!channelJoined) channelInfoOpen = false
  })
  let shortcutsHelpOpen = $state(false)

  // Player keyboard shortcuts (space/k play-pause, m mute, f fullscreen, t
  // theater, arrows seek-VOD / volume, ? help). Resolution is pure
  // (lib/shortcuts.ts) so suppression is testable; this handler owns the side
  // effects. Suppression: never while typing in any editable target, and never
  // behind an open modal/overlay (about / browse / this help). See shortcuts.ts.
  function toggleVideoPlay(): void {
    // Tiles stay element-driven (they own their own <video>/hls.js) EXCEPT
    // native-engine tiles, whose authority reports a playback BACKEND; the
    // single-stream player always goes through the backend abstraction.
    // BOTH tile paths go through the authority tile's OWN togglePlay so the
    // pause lands in the tile's session (see authorityTileControls).
    if (multiView) {
      const controls = authorityTileControls
      if (controls) controls.togglePlay()
      return
    }
    const backend = videoBackend
    if (!backend) return
    if (backend.paused) {
      playbackSession.userPaused = false
      void backend.play().catch(() => {
        /* ignore */
      })
    } else {
      // Flag the user pause BEFORE pausing so the live stall-recovery watcher
      // doesn't treat it as a stall and auto-resume.
      playbackSession.userPaused = true
      backend.pause()
    }
  }
  // OS media keys (keyboard pause/play, desktop media controls) route through
  // the same discipline as the on-screen controls — otherwise the engine
  // delivers the pause as a plain video event and live stall recovery undoes
  // it ~1s later. See lib/media-session.ts. The same controls also serve
  // the Rust MPRIS stand-in's play/pause event (below).
  function mediaControls(): MediaSessionControls | null {
    if (multiView) {
      const controls = authorityTileControls
      return controls ? { playing: () => !controls.isPaused(), toggle: controls.togglePlay } : null
    }
    const backend = videoBackend
    return backend ? { playing: () => !backend.paused, toggle: toggleVideoPlay } : null
  }
  onMount(() => bindMediaSessionPlayPause(mediaControls))

  // Desktop media controls show the stream they would act on: title plus
  // cover art (the channel avatar). This feeds the WEBVIEW's own media
  // session (the hls engine's bridge); native playback gets its art
  // through the MPRIS cache below. Unless the setting is on they only show
  // the app's name, which keeps the controls and the media keys working.
  function mediaMetadata(): { title: string | null; artUrl: string | null } {
    const authority = multiView ? tileStore.authority : null
    const key = channelJoined ?? authority?.channel ?? null
    const title = key === null ? null : channelLabel(key)
    if (!settings.mediaChannel) return { title: title === null ? null : 'Kappastream', artUrl: null }
    const live = multiView ? (authority?.liveStatus ?? null) : activeStatus
    return { title, artUrl: avatarOf(live) }
  }
  $effect(() => {
    const meta = mediaMetadata()
    setMediaSessionMetadata(meta.title, meta.artUrl)
  })

  // Native-engine media keys are served by the Rust MPRIS service, and it
  // acts on the AUDIO-AUTHORITY engine — the same target as the keyboard
  // shortcuts (0 = the single-view player; multi-view off resets to it).
  // Reject-safe: the command only exists in builds with the engine.
  $effect(() => {
    if (!isTauri()) return
    const id = multiView ? (authorityTileEngine ?? 0) : 0
    void invoke('mpris_set_authority', { id }).catch(() => {})
  })

  // The MPRIS service holds back titles and art by the same setting.
  $effect(() => {
    if (isTauri()) void invoke('mpris_set_named', { on: settings.mediaChannel }).catch(() => {})
  })

  // Cover art for the SINGLE-PLAYER native engine (engine 0): the MPRIS
  // service downloads the avatar to the app cache and reports it as
  // mpris:artUrl. Reject-safe, and inert in multi-view (engine 0 is idle
  // there — the per-tile art feed lives in Tile.svelte).
  $effect(() => {
    if (!isTauri() || multiView) return
    const url = settings.mediaChannel ? avatarOf(activeStatus) : null
    void invoke('mpris_set_art', { id: 0, url }).catch(() => {})
  })

  // Inside the flatpak the webview's own media-session bridge never
  // registers, so the Rust MPRIS service stands in and the page reports
  // its playback to it (see lib/page-mpris.ts). The command answers false
  // outside the flatpak and the reporter goes quiet, so native behavior
  // is unchanged. Reports follow the element's own events plus any
  // metadata/status change; a native-engine surface (no element here)
  // reports "stopped", leaving the name to the engines.
  const pageMpris = createPageMprisReporter()
  let pageMediaTick = $state(0)
  const pageMediaEl = $derived(
    pageMediaElement({ multiView, authorityVideo: authorityTileVideo, backend: videoBackend }),
  )
  $effect(() => {
    const el = pageMediaEl
    if (!el) return
    return watchMediaElement(el, () => {
      pageMediaTick++
    })
  })
  $effect(() => {
    void pageMediaTick
    const failed = !multiView && (playerStatus === 'error' || playerStatus === 'offline')
    const meta = mediaMetadata()
    pageMpris.report({ state: pageMediaState(pageMediaEl, failed), ...meta })
  })
  onMount(() => bindPageMprisActions(currentWin()?.label, mediaControls))

  function toggleVideoMute(): void {
    if (multiView) {
      // The authority tile owns the global mute → M toggles it. Unmuting at
      // volume 0 must become audible here too (the tile grid drives the same
      // persisted volume): restore a level instead of flipping a silent
      // flag — setVolume also clears the mute on its own.
      if (settings.volume === 0) {
        settings.setVolume(settings.restoreVolume())
        return
      }
      settings.toggleMuted()
      return
    }
    const backend = videoBackend
    if (!backend) return
    // Unmuting at volume 0 must become audible — restore the last non-zero
    // volume instead of flipping a flag that changes nothing.
    if (backend.muted || backend.volume === 0) {
      if (backend.volume === 0) backend.setVolume(settings.restoreVolume())
      backend.setMuted(false)
      return
    }
    backend.setMuted(true)
  }
  function toggleVideoFullscreen(): void {
    if (multiView && !authorityTileBackend) {
      // Per-tile fullscreen via the HTML5 API on the authority tile's element
      // (the native-window `.app--fullscreen .player` lift has no `.player` in
      // multi-view). WebKitGTK supports element fullscreen.
      const el = authorityTileVideo
      if (!el) return
      const target = (el.closest('.mv-tile') as HTMLElement | null) ?? el.parentElement
      if (document.fullscreenElement) void document.exitFullscreen()
      else if (target) void target.requestFullscreen?.()
      return
    }
    // Single view, or a native-engine tile grid (the tiles' native surfaces
    // are window-relative, so the WINDOW going fullscreen — with the tile
    // rect pushers following — is the only correct form of fullscreen).
    const el = multiView ? null : videoEl
    if (!el) {
      const win = currentWin()
      if (!win) return
      void win
        .isFullscreen()
        .then((fs) => win.setFullscreen(!fs))
        .catch(() => {
          /* ignore */
        })
      return
    }
    const win = currentWin()
    if (win) {
      // Native window fullscreen. The HTML5 Fullscreen API
      // (Element.requestFullscreen) is a no-op on macOS WKWebView and
      // unreliable across the other webview backends inside Tauri, so the
      // Tauri window API is the single path under the app shell — it drives
      // real OS-level fullscreen on every platform (Lion-style own-Space on
      // macOS). isFullscreen is reflected via the onResized handler below.
      void win
        .isFullscreen()
        .then((fs) => win.setFullscreen(!fs))
        .catch(() => {
          /* ignore */
        })
    } else if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      const target = el.parentElement ?? el
      void target.requestFullscreen?.()
    }
  }
  function seekVideoBy(delta: number): void {
    if (multiView) {
      const backend = authorityTileBackend
      if (backend) {
        let next = backend.currentTime + delta
        if (Number.isFinite(backend.duration) && backend.duration > 0) next = Math.min(next, backend.duration)
        backend.seek(Math.max(0, next))
        return
      }
      const el = authorityTileVideo
      if (!el) return
      let next = el.currentTime + delta
      if (Number.isFinite(el.duration) && el.duration > 0) next = Math.min(next, el.duration)
      try {
        el.currentTime = Math.max(0, next)
      } catch {
        /* ignore */
      }
      return
    }
    const backend = videoBackend
    if (!backend) return
    let next = backend.currentTime + delta
    if (Number.isFinite(backend.duration) && backend.duration > 0) next = Math.min(next, backend.duration)
    try {
      backend.seek(Math.max(0, next))
    } catch {
      /* ignore */
    }
  }
  function nudgeVolume(delta: number): void {
    if (multiView) {
      // Volume follows the global setting (the authority tile's volume).
      settings.setVolume(Math.max(0, Math.min(1, settings.volume + delta)))
      return
    }
    const backend = videoBackend
    if (!backend) return
    const cur = backend.muted ? 0 : backend.volume
    const next = Math.max(0, Math.min(1, cur + delta))
    backend.setVolume(next)
    if (next > 0 && backend.muted) backend.setMuted(false)
  }

  function onGlobalKeydown(e: KeyboardEvent): void {
    const action = resolveShortcut(e, {
      aboutOpen,
      channelInfoOpen,
      browseOpen,
      helpOpen: shortcutsHelpOpen,
      // The welcome/what's-new overlay must suppress player shortcuts and win
      // the Escape race.
      welcomeOpen: firstLaunch.visible,
      // Settings reports this (panel or custom-theme editor open).
      settingsOpen: settingsOverlayOpen,
      isLive: playback.kind === 'live',
    })
    if (!action) return
    switch (action.type) {
      case 'close-about':
        e.preventDefault()
        closeAbout()
        return
      case 'close-channel-info':
        e.preventDefault()
        closeChannelInfo()
        return
      case 'close-help':
        e.preventDefault()
        shortcutsHelpOpen = false
        return
      case 'close-welcome':
        e.preventDefault()
        firstLaunch.close()
        return
      case 'toggle-help':
        shortcutsHelpOpen = !shortcutsHelpOpen
        return
      case 'play-pause':
        e.preventDefault()
        toggleVideoPlay()
        return
      case 'toggle-mute':
        toggleVideoMute()
        return
      case 'toggle-fullscreen':
        toggleVideoFullscreen()
        return
      case 'toggle-theater':
        // Theater is nonsensical over a tile grid — ignored in multi-view.
        if (!multiView) settings.toggleTheaterMode()
        return
      case 'seek':
        e.preventDefault()
        seekVideoBy(action.delta)
        return
      case 'volume':
        e.preventDefault()
        nudgeVolume(action.delta)
        return
    }
  }

  // Keep the PiP controller aware of the main video element so it can mute it
  // while the floating PiP window is open and restore it on close.
  $effect(() => {
    pipController.setVideoElement(videoEl)
  })

  // The floating window's quality menu asks THIS window to switch (see
  // switchPipQuality below) — a static callback, wired once.
  onMount(() => {
    pipController.onQualityRequest = (q, position) => void switchPipQuality(q, position)
    return () => {
      pipController.onQualityRequest = null
    }
  })

  // PiP runs in a SEPARATE Tauri webview with its own <video>/hls.js, so taking
  // over the stream does not require the main player to keep fetching segments.
  // When PiP opens we disconnect the main player (freeing its network/CPU); when
  // PiP closes we resume the main stream automatically. `mainStoppedForPip`
  // distinguishes a PiP-driven stop (auto-resumed) from a deliberate Stop-button
  // press (stays stopped until the user hits Resume).
  let mainStoppedForPip = false
  // PiP is the player while it is open, for live AND VOD/clip alike: the main
  // copy stops (freeing its segment fetches +, on the native engine, hiding
  // the surface — no half-alive blank hole) and resumes when PiP closes. The
  // handoff carries the position BOTH ways: the floating window continues a
  // VOD/clip at the watched position (updatePosition below), and its last
  // position on close becomes the checkpoint the main player resumes from.
  // The stop is idempotent through mainStoppedForPip rather than keyed to the
  // isOpen transition: a VOD opened in the main window while PiP already
  // holds the LIVE stream (PiP owned the player since before the load) must
  // keep playing in main, not be stopped the moment it reaches 'playing'.
  $effect(() => {
    const pipOpen = pipController.isOpen
    if (pipOpen) {
      if (mainStoppedForPip) return
      if (playerStatus !== 'playing' && playerStatus !== 'paused') return
      if (playback.kind === 'live' && !channelJoined) return
      if (playback.kind !== 'live' && lastVideoPosition > 0.5) {
        // lastVideoPosition, not a live backend read: on the native engine
        // the backend disposal runs EARLIER in this same flush (PiP
        // unselects mpv), and the inert <video> would report 0.
        pipController.updatePosition(lastVideoPosition)
      }
      disconnectStream(true)
      mainStoppedForPip = true
      return
    }
    if (!mainStoppedForPip) return
    mainStoppedForPip = false
    // Restore only a main player actually sitting stopped from the takeover
    // (see above — the VOD-opened-while-PiP-held-live case keeps playing).
    if (playerStatus !== 'idle') return
    const closed = pipController.closedMedia
    if (playback.kind === 'vod' && closed && closed.position >= 1) {
      // Land the floating window's last position as the checkpoint the
      // restore replays from (mpv's start option / vodCtl.restore both read
      // it, and the replayed chat aligns to it too).
      vodPositions.save(playback.id, closed.position, closed.duration)
    }
    if (channelJoined) resumeStream()
  })

  function resumeStream(): void {
    // Replay whatever the idle overlay interrupted — a live stream is only
    // one of the three kinds that can sit stopped behind it (mpv handoff,
    // sleep timer). A VOD must go back through playVod (chat replay, extras,
    // the saved resume position), a clip through playClip; loading the live
    // stream here would play live under the VOD UI and let its timeupdate
    // overwrite the VOD's saved position.
    if (playback.kind === 'vod' && lastPlayedVideo && lastPlayedVideo.id === playback.id) {
      void playVod(lastPlayedVideo)
      return
    }
    if (playback.kind === 'clip' && lastPlayedClip && lastPlayedClip.slug === playback.slug) {
      void playClip(lastPlayedClip)
      return
    }
    if (channelJoined) void loadStream(channelJoined, quality)
  }

  // Arm the sleep timer against the CURRENT stream identity (channel +
  // playback kind), so a later channel change / VOD switch cancels it (see
  // the $effect below). The generation is deliberately NOT part of the key:
  // a quality switch, low-latency toggle or variant fallback reloads the
  // same stream and must not cancel an armed timer. Multi-view arms against
  // the tile grid (the single player sits idle there — see the effect below)
  // — outside multi-view there must be something to stop, so arming with
  // nothing playing is refused with a toast instead of silently counting
  // down to a no-op.
  function armSleep(minutes: number): void {
    if (!multiView && (playerStatus === 'idle' || playerStatus === 'offline' || playerStatus === 'error')) {
      toast(t('toast_sleepNothingPlaying'))
      return
    }
    sleepTimer.arm({ channel: channelJoined, playbackKind: playback.kind }, minutes)
  }

  // A stale armed timer must never fire against a different stream than the one
  // it was set for: cancel when the channel or playback kind changes, or when
  // the player stops / the stream ends (idle / offline / error). Transient
  // resolving/loading states within the SAME stream do not cancel. Multi-view
  // skips the idle cancel entirely: the single player is ALWAYS idle while
  // the tile grid owns playback, and the timer's whole multi-view job is to
  // stop those tiles. The timer calls run under untrack because cancel() /
  // cancelIfStale() read the `armed` $state — tracked, ARMING itself re-ran
  // this effect, which saw 'idle' and cancelled the timer the moment it was
  // set (the sleep timer could never be armed in multi-view at all).
  $effect(() => {
    void channelJoined
    void playback.kind
    void playerStatus
    void multiView
    if (!multiView && (playerStatus === 'idle' || playerStatus === 'offline' || playerStatus === 'error')) {
      untrack(() => sleepTimer.cancel())
      return
    }
    const channel = channelJoined
    const kind = playback.kind
    untrack(() => sleepTimer.cancelIfStale(channel, kind))
  })

  // VOD resume: force-flush the current position when the user LEAVES a VOD
  // (switches channel, opens another VOD/clip, or returns to live). Captures
  // the previous VOD id so the final checkpoint lands before the source swaps.
  let prevVodId: string | null = null
  $effect(() => {
    const currentId = playback.kind === 'vod' ? playback.id : null
    if (prevVodId !== null && prevVodId !== currentId) {
      vodCtl.save(prevVodId, true)
      vodCtl.dismissResumeBar()
    }
    prevVodId = currentId
  })

  // Reset the channel-content scroll position to the top whenever the joined
  // channel changes (so a new channel always starts at the player, not partway
  // down the previous channel's content).
  $effect(() => {
    void channelJoined
    if (videoScrollEl) videoScrollEl.scrollTop = 0
  })

  // The playback engine — hls.js attach / manifest timeout / stall recovery /
  // teardown / the resolve_stream transport — lives in the shared
  // PlaybackSession (lib/playback-session.svelte.ts), the same class every
  // multi-view tile runs on. App keeps only POLICY: which URL to load (the
  // Windows ksvod routing), the playerStatus transitions, VOD callbacks and
  // the PiP handoff.
  const playbackSession = new PlaybackSession()

  // Load staleness, independent of playbackSession.generation on purpose:
  // generation is ALSO bumped by the teardownPlayer() that attachMediaHls /
  // attachClipMp4 run mid-load (an engine-swap bookkeeping bump, not a "user
  // moved on" bump), so it cannot double as the load token. Every load start
  // (loadStream / loadVod / playClip) bumps and captures the token; the
  // leave/stop paths (disconnect / disconnectStream / backToLive) bump it to
  // invalidate any load still awaiting its resolve or attach. A stale load
  // must return silently — it may not touch playerStatus, playerError,
  // nativeVideoActive, pipController or vodCtl, which by then belong to
  // whatever the user moved on to.
  let loadToken = 0
  // Engine-ownership ticket for the native path. attachMpv resolves its
  // loadfile LATE relative to the caller's awaits, and every App load shares
  // ONE mpv engine, so "stale" alone cannot say whether stopping is safe: a
  // NEWER loadfile may already be queued on the same engine (a stop now would
  // kill it), or nobody may own the engine at all (the stop raced past
  // teardown, which could not stop a backend it had not armed yet — the
  // stale load must stop itself). Issuers capture the ticket before the
  // attachMpv call; after the await, a mismatch means a newer load owns the
  // engine (leave it alone), a match on a stale load means stop it.
  let mpvLoadSeq = 0

  // Stall self-recovery for live playback (esp. low-latency, whose tiny
  // buffer underruns on any hiccup). Because the live edge keeps advancing
  // while stalled, currentTime falls behind the live window and the element
  // hangs — in webkit2gtk it actually goes to `paused`, so we watch BOTH
  // `waiting` (underrun) and a non-user `pause`. After a short grace the
  // session snaps to the live edge and resumes. Cleared on `playing` and on
  // teardown.
  function onVideoWaiting(): void {
    // Stall recovery is live-only — VOD/clip buffering resumes natively —
    // and hls-only: mpv recovers its own underruns (force-seeking the inert
    // <video> element would do nothing).
    if (playback.kind !== 'live' || mpvSelected) return
    // Buffer underrun — schedule recovery (a momentary blip refills and
    // fires `playing`, cancelling this).
    if (videoEl) playbackSession.scheduleStallRecover(videoEl)
  }

  function onVideoPause(): void {
    // Flush the VOD resume checkpoint on any pause (works for every kind).
    vodCtl.save(currentVodId(), true)
    // Stall recovery is live-only (never force-seek a paused VOD/clip) and
    // skips user-initiated pauses (togglePlay sets userPaused BEFORE
    // pausing). A stall-induced pause in webkit2gtk lands here with
    // userPaused still false — recover it. Never on the native engine (see
    // onVideoWaiting).
    if (!mpvSelected && shouldRecoverStallAfterPause(playback.kind === 'live', playbackSession.userPaused) && videoEl) {
      playbackSession.scheduleStallRecover(videoEl)
    }
  }

  function onVideoPlaying(): void {
    playbackSession.clearStallRecover()
    playbackSession.userPaused = false
    // The native engine reports playback through the backend events; mirror
    // it into the player status (the HTML paths transition via their attach
    // callbacks instead).
    if (nativeVideoActive && playerStatus === 'loading') playerStatus = 'playing'
    // First frame presented → the surface revealed (Rust reveals on
    // PlaybackRestart) → open the aperture hole.
    if (nativeVideoActive) nativePresented = true
  }

  function onVideoTimeUpdate(): void {
    // Throttled VOD position checkpoint (live + clips are ignored inside) +
    // the cross-engine position snapshot for the settings-flip re-home.
    const backend = videoBackend
    if (backend) {
      lastVideoPosition = backend.currentTime
      lastVideoDuration = backend.duration
    }
    vodCtl.save(currentVodId())
  }

  function onVideoError(): void {
    // Mid-playback native-engine failure (load failures are handled at the
    // attach sites instead). Surface it exactly like an HTML attach failure.
    if (!nativeVideoActive) return
    const backend = videoBackend
    if (!(backend instanceof MpvBackend)) return
    playerStatus = 'error'
    playerError = backend.lastError ?? 'native engine error'
  }

  // A live source that died mid-playback (fatal hls error) or ran to the end
  // of its playlist (the broadcast ended — ENDLIST) re-resolves: the
  // resolve's offline branch lands on the offline state, anything else
  // reloads the stream at its fresh edge. Without this the player sat black
  // while still claiming "playing". The kind guard also covers the window
  // where a VOD/clip load has already flipped `playback` but not yet torn
  // this stream's generation down.
  function reloadLiveStream(): void {
    if (playback.kind !== 'live') return
    const channel = channelJoined
    if (!channel) return
    teardownPlayer()
    void loadStream(channel, quality)
  }

  function onVideoEnded(): void {
    // A LIVE playlist only "ends" when the broadcast did; VODs and clips end
    // at their authored end — the 'pause' right before 'ended' already
    // flushed the resume checkpoint, and the frozen last frame is the
    // expected end state there. Subscribed through the backend, so the
    // native engine's ended report drives the same reload.
    reloadLiveStream()
  }

  // Intrinsic dimensions arrived/changed (element 'resize'/'loadedmetadata',
  // or mpv's aspect mirror which emits the same signal). Re-read the value
  // so the shared content rect re-fits.
  function onVideoAspectChange(): void {
    videoAspect = videoBackend?.aspect ?? Number.NaN
  }

  // A user scrub (or a programmatic seek). The `seeking` event fires ONLY for
  // real seeks, not normal 1x playback, so it is the clean signal to discard
  // the replay buffer and refetch at the new offset. Rapid scrubbing collapses
  // to one request via the controller's seek debounce.
  function onVideoSeeking(): void {
    if (playback.kind !== 'vod') return
    const backend = videoBackend
    if (!backend) return
    vodChat.seek(backend.currentTime)
  }

  // The <video> event handlers above are subscribed through the playback
  // backend (not template attributes) so the same signals drive whatever
  // backend is active. Subscriptions live exactly as long as the backend
  // (i.e. the current <video> element, or the engine selection, does).
  $effect(() => {
    const backend = videoBackend
    if (!backend) return
    const unsubs = [
      backend.on('waiting', onVideoWaiting),
      backend.on('playing', onVideoPlaying),
      backend.on('pause', onVideoPause),
      backend.on('timeupdate', onVideoTimeUpdate),
      backend.on('seeking', onVideoSeeking),
      backend.on('error', onVideoError),
      backend.on('ended', onVideoEnded),
      backend.on('loadedmetadata', onVideoAspectChange),
      backend.on('resize', onVideoAspectChange),
    ]
    return () => {
      for (const u of unsubs) u()
    }
  })

  // ---- Engine-flip re-home -------------------------------------------------
  // Toggling the native-engine setting mid-playback (or any selection flip
  // like leaving multi-view with the engine on) re-homes the CURRENT item on
  // the other backend: live reloads at the fresh edge, VODs carry the
  // position over (mpv's start option on the way in, the saved checkpoint on
  // the way out), clips just reload. PiP and multi-view manage their own
  // teardown + reload — never fight them here.
  // (lastPlayedClip / lastPlayedVideo: playClip/playVod record the full
  // ChannelClip/ChannelVideo objects; the playback state only carries a
  // subset, and replaying (engine flip, the idle overlay's Resume button)
  // needs it all.)
  let lastPlayedClip: ChannelClip | null = null
  let lastPlayedVideo: ChannelVideo | null = null
  let prevMpvSelected: boolean | null = null
  let prevPipOpen: boolean | null = null
  $effect(() => {
    const selected = mpvSelected
    const pipOpen = pipController.isOpen
    // A selection flip CAUSED by PiP opening/closing belongs to the PiP
    // takeover effect: on close it restores the item itself (landing the
    // floating window's position first), and a re-home here would race it
    // with a second, position-less load that also overwrites the
    // just-saved checkpoint with the stale pre-PiP one.
    const pipDroveIt = prevPipOpen !== null && prevPipOpen !== pipOpen
    prevPipOpen = pipOpen
    if (prevMpvSelected === null) {
      prevMpvSelected = selected
      return
    }
    if (selected === prevMpvSelected) return
    prevMpvSelected = selected
    if (pipDroveIt || pipOpen || multiView) return
    if (playback.kind === 'vod') {
      const pos = lastVideoPosition
      if (pos > 1) {
        // vodPositions directly, NOT vodCtl.save: the selection already
        // flipped, so the derived backend resolves to the INERT <video>
        // (native mode never played through it) and a save through it would
        // read position 0.
        vodPositions.save(playback.id, pos, Number.isFinite(lastVideoDuration) ? lastVideoDuration : 0)
      }
      teardownPlayer()
      void loadVod(playback.id, quality, pos > 1 ? Math.floor(pos) : undefined)
    } else if (playback.kind === 'clip' && lastPlayedClip && lastPlayedClip.slug === playback.slug) {
      // The stored ChannelClip (playClip records it): position carry-over is
      // meaningless for ~30 s clips, they just reload.
      teardownPlayer()
      void playClip(lastPlayedClip)
    } else if (channelJoined && playerStatus !== 'idle') {
      teardownPlayer()
      void loadStream(channelJoined, quality)
    }
  })

  // ---- Video content rect (shared source of truth) --------------------------
  // The .player SECTION is a 16:9-aspected box that goes WIDER than 16:9
  // whenever the available height binds (short window, chat open): the video
  // letterboxes inside it and the box shows themed bars on the sides. Every
  // consumer that must align to the video PICTURE — the mpv surface rect,
  // the control bar and the in-video banners via the --video-* CSS custom
  // properties — reads the ONE fitted content rect computed here
  // (lib/video-fit.ts), never its own fit: two computations with different
  // rounding could desync the controls from the video by a pixel.
  //
  // playerBox is the .player rect in VISUAL px (getBoundingClientRect inside
  // the zoomed subtree — exactly what the .zoom-probe measurement relies
  // on); GDK logical px == webview visual px, so the same numbers also map
  // 1:1 onto the native window coordinates mpv_set_rect expects (on Windows
  // the Rust side scales them to the display). Tracking:
  // a ResizeObserver for size changes, the scroll container for position
  // changes (the stage scrolls inside .video-scroll), and the probe-measured
  // zoom factor for UI-scale changes (which move/resize the stage in visual
  // pixels WITHOUT a layout change the observer would see). The fold is
  // observed as well: the player is vertically centered inside .player-fold,
  // so a status-bar height change (its rows mount on the first join, then
  // grow when the live status lands) TRANSLATES the player without resizing
  // it — a move the stage observer cannot see and, at scrollTop 0, neither
  // can the scroll listener — while the fold's own box resizes in that same
  // layout pass. Coalesced to one measure per animation frame;
  // engine-independent (the hls overlays need the rect as much as the native
  // surface does).
  let playerVideoEl = $state<HTMLElement | null>(null)
  let playerFoldEl = $state<HTMLElement | null>(null)
  let playerBox = $state({ x: 0, y: 0, w: 0, h: 0 })
  let foldBox = $state({ x: 0, y: 0, w: 0, h: 0 })
  // The scroll viewport's top edge in visual px (== the top bar's bottom):
  // the line where .video-scroll's overflow clip starts hiding the fold. The
  // native SURFACE ignores it — it slides under the top bar unclipped and
  // GDK hides whatever passes the window edge — but the aperture HOLE is
  // clipped here, so the opaque backdrop (not the bar's own, possibly
  // translucent paint) covers the folded rows: the same pixels .video-scroll
  // hides on the hls path. 0 means "no clip" — the window's own top, which
  // GDK enforces on the surface natively. Fullscreen lifts the player out of
  // the scroll flow (position: fixed), so nothing clips there.
  let stageClipTop = $state(0)
  $effect(() => {
    const stage = playerVideoEl
    const fold = playerFoldEl
    if (!stage) return
    void zoomK
    const fullscreen = isFullscreen
    const scroll = videoScrollEl
    let frame = 0
    const measure = () => {
      frame = 0
      if (!stage.isConnected) return
      const clip = fullscreen ? 0 : (scroll?.getBoundingClientRect().top ?? 0)
      if (clip !== stageClipTop) stageClipTop = clip
      const f = fold?.getBoundingClientRect()
      if (f && (f.left !== foldBox.x || f.top !== foldBox.y || f.width !== foldBox.w || f.height !== foldBox.h)) {
        foldBox = { x: f.left, y: f.top, w: f.width, h: f.height }
      }
      const r = stage.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return
      // Identity-stable writes: the push effect below re-fires on every
      // playerBox replacement, so skip no-op measures (scroll ticks land
      // here every frame while the fold is being scrolled).
      if (r.left === playerBox.x && r.top === playerBox.y && r.width === playerBox.w && r.height === playerBox.h) return
      playerBox = { x: r.left, y: r.top, w: r.width, h: r.height }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const ro = new ResizeObserver(schedule)
    ro.observe(stage)
    if (fold) ro.observe(fold)
    ro.observe(document.documentElement)
    scroll?.addEventListener('scroll', schedule, { passive: true })
    schedule()
    return () => {
      if (frame) cancelAnimationFrame(frame)
      ro.disconnect()
      scroll?.removeEventListener('scroll', schedule)
    }
  })

  // The fitted content rect as .player CSS custom properties (percentages of
  // the box — they survive window resizes and the UI-scale zoom without a JS
  // round-trip, and are consumed by .controls/.theater-info here and in
  // PlayerControls, the playback banner, and the resume bar). Zero-rect box
  // (not measured yet) keeps every var at 0% — the historical full-box
  // behavior.
  const videoRectStyle = $derived.by(() => {
    const b = playerBox
    if (b.w < 1 || b.h < 1) return ''
    const c = fitContentRect(b.w, b.h, videoAspect)
    const pct = (v: number): string => `${+(v * 100).toFixed(4)}%`
    return (
      `--video-left: ${pct(c.x / b.w)}; ` +
      `--video-right: ${pct((b.w - c.x - c.w) / b.w)}; ` +
      `--video-top: ${pct(c.y / b.h)}; ` +
      `--video-bottom: ${pct((b.h - c.y - c.h) / b.h)}; ` +
      `--video-width: ${pct(c.w / b.w)}`
    )
  })

  // The fitted content rect in the same visual-px window space as playerBox
  // — the one rect the native surface and the aperture hole must both ride.
  const videoContentRect = $derived.by(() => {
    const c = fitContentRect(playerBox.w, playerBox.h, videoAspect)
    return { x: playerBox.x + c.x, y: playerBox.y + c.y, w: c.w, h: c.h }
  })

  // The opt-in frame around the picture (gradient and animated themes). The
  // fold gives up the room for it, so the player shrinks and the frame stays
  // clear of the bars. Fullscreen is the picture alone and the start screen
  // has none: no frame there.
  const playerFramed = $derived(
    settings.themeFrame !== 'off' &&
      settings.themeFrameArt !== undefined &&
      (channelJoined !== null || playback.kind !== 'live') &&
      !isFullscreen,
  )
  const playerFrameRect = $derived.by(() => {
    if (!playerFramed || playerBox.w < 1 || foldBox.w < 1) return null
    const r = nativeVideoActive && nativeSurfaceRect ? nativeSurfaceRect : videoContentRect
    return r.w < 2 || r.h < 2 ? null : frameRectIn(r, foldBox, zoomK)
  })
  // The animated themes frame the video picture (lib/theme-focus.svelte.ts).
  // Multi-view publishes its grid instead; playerBox goes stale while the
  // single view is unmounted, so the player entry clears there.
  $effect(() => {
    if (multiView || playerBox.w < 1 || playerBox.h < 1) setThemeFocus('player', null)
    else {
      // With a frame on, what the art sits around is the frame's outside.
      const m = playerFramed ? THEME_FRAME_INSET[settings.themeFrame] * (zoomK || 1) : 0
      const r = videoContentRect
      setThemeFocus('player', {
        x: r.x - m,
        y: r.y - m,
        w: r.w + 2 * m,
        h: r.h + 2 * m,
        ceiling: stageClipTop,
      })
    }
  })
  $effect(() => () => setThemeFocus('player', null))
  // The same two rects for the art in the bars (ThemeLayers.svelte): the
  // picture, and the picture with its frame but without the frame's gap.
  const layerPicture = $derived(
    (channelJoined !== null || playback.kind !== 'live') && videoContentRect.w >= 2 ? videoContentRect : null,
  )
  const layerFramed = $derived.by(() => {
    const r = layerPicture
    if (!r || !playerFramed) return r
    const m = (THEME_FRAME_INSET[settings.themeFrame] - THEME_FRAME_GAP[settings.themeFrame]) * (zoomK || 1)
    return { x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m }
  })

  // The native surface tracks the full, UNCLIPPED content rect: mpv then
  // fills its surface edge to edge — no mpv-painted black bars — and the
  // page paints the letterbox where the bars used to be (via the aperture
  // backdrop below — identical pixels to the hls path's side bars). The rect
  // is never shrunk to the scroll viewport's visible band: the surface sits
  // BELOW the webview, so whatever scrolls under the top bar is covered by
  // the page's opaque chrome (and, past the window edge, by GDK itself).
  // The GLArea therefore keeps its size through a scroll — mpv's render
  // target and picture fit stay constant, with nothing to fold or re-fit.
  $effect(() => {
    if (!nativeVideoActive) return
    const r = videoContentRect
    if (r.w < 2 || r.h < 1) return
    const rect = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }
    nativeSurfaceRect = rect
    void invoke('mpv_set_rect', {
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
    }).catch(() => {})
  })

  // ---- Native aperture (the transparent hole the video shows through) ------
  // The webview sits ABOVE the native surfaces (linux.rs, win32.rs); the page
  // is opaque everywhere except the hole(s) the aperture registry carves.
  // Engine 0's hole is the surface rect pushed above, clipped at the scroll
  // viewport's top edge (surfaceApertureHole): the surface itself slides
  // under the top bar, but the hole must stop at the clip line so the
  // backdrop covers the folded rows. The hole opens only once the first
  // frame presented (nativePresented) — loading/error overlays then render
  // over the normal themed page, exactly like the hls path.
  $effect(() => {
    if (!nativeVideoActive || !nativePresented) {
      clearApertureHole(0)
      return
    }
    const r = nativeSurfaceRect
    const hole = r ? surfaceApertureHole(r, stageClipTop) : null
    if (hole) setApertureHole(0, hole)
    else clearApertureHole(0)
  })
  // Unmount safety: the hole must never outlive this component (the test
  // suite mounts the real App).
  $effect(() => () => clearApertureHole(0))

  // The canvas-transparent mode rides the same signal as the root class:
  // html/body's background is the deepest opaque paint over the aperture
  // (see the :global(html.ks-native-video) rule), and the backdrop already
  // repaints that exact color around every hole.
  $effect(() => {
    const on = anyNativeSurface
    document.documentElement.classList.toggle('ks-native-video', on)
    return () => document.documentElement.classList.remove('ks-native-video')
  })

  // The painted chrome around every open hole, in VISUAL px. Positioning a
  // fixed element under the UI-scale zoom is engine-dependent (see zoomK), so
  // the styling pass divides by k — the same discipline as the tooltip math.
  const appBackdropRects = $derived.by(() => {
    const holeList = Object.values(apertureHoles()).filter((r): r is ApertureRect => r !== undefined)
    return backdropRects({ x: 0, y: 0, w: visualWinBox.w, h: visualWinBox.h }, holeList)
  })
  const fmtBackdropPx = (v: number): string => String(+(v / (zoomK || 1)).toFixed(2))
  // The animated themes' tint around the video (.player-fold::before) paints
  // above the native surface, so it carries the same hole as the aperture:
  // the pushed (rounded) surface rect, since the fitted one would tint or
  // bare part of a row at the video's edges. On hls the opaque <video> covers
  // it and no hole is cut.
  const stageFillStyle = $derived.by(() => {
    const r = nativeSurfaceRect
    if (!nativeVideoActive || !nativePresented || !r || foldBox.w < 1 || foldBox.h < 1) return undefined
    return `--stage-fill-clip: ${frameClipPath(foldBox, r, fmtBackdropPx, window.devicePixelRatio)}`
  })
  // The gradient/animated theme backdrop (theme-fx.css) paints the whole
  // window just above the native backdrop, so in native mode it is held to
  // that backdrop's region and never covers a hole. Before the window box is
  // measured the native backdrop paints nothing, so neither does it.
  const themeBackdropRects = $derived.by(() => {
    if (!anyNativeSurface) return null
    if (visualWinBox.w <= 0 || visualWinBox.h <= 0) return []
    return appBackdropRects
  })
  // The framed rect as the layer's --focus-* custom properties, in the
  // layer's own px (the same zoom division as the backdrop rects). Unset
  // until a surface publishes one; theme-fx.css then centres a default.
  // --focus-r is the gap from the rect's right edge to the window's, which
  // the chat-side art anchors on. It is measured here rather than derived in
  // CSS as 100cqw minus the rect: under the UI-scale zoom, container units
  // and px lengths need not share a space (engines split on it the way they
  // do for viewport units), and the mismatch pushed that art off-screen.
  const themeFocusStyle = $derived.by(() => {
    const f = themeFocus()
    if (!f) return undefined
    const px = fmtBackdropPx
    const right = visualWinBox.w > 0 ? ` --focus-r: ${px(Math.max(0, visualWinBox.w - f.x - f.w))}px;` : ''
    return (
      `--focus-x: ${px(f.x)}px; --focus-y: ${px(f.y)}px; --focus-w: ${px(f.w)}px; --focus-h: ${px(f.h)}px; ` +
      `--focus-ceiling: ${px(f.ceiling)}px;${right}`
    )
  })

  // ---- Native surface pointer input -----------------------------------------
  // The webview is the topmost window, so every pointer event over the
  // native surface reaches the PAGE natively: the invisible anchor <video>
  // element carries PlayerControls' hover/wheel/click handlers exactly as on
  // the hls path (the engine has no on-screen controller of its own anymore
  // — the controls are the HTML overlay).

  // (Page UI over the native video needs no compositing since the webview
  // sits ABOVE the surfaces: dialogs, dropdowns, tooltips and toasts are
  // ordinary DOM painting over the aperture hole. The snapshot/ducking
  // machinery the old above-page design needed is retired.)

  // The info block over native video is PlayerControls' .theater-info —
  // plain DOM painting over the aperture hole, identical markup on both
  // engines (the old engine drew it as a webview-rasterized bitmap because
  // libass could not select color-emoji fonts; the HTML path renders them
  // natively).

  // The same quality-menu feed for the floating PiP window (the hls
  // vocabulary — PiP never runs the native engine, so audio_only stays in,
  // unlike the native feed above). Clips push an EMPTY list: like the main
  // player's gear, the floating window's quality button hides when there is
  // nothing to choose. The push doubles as the late-probe refresh
  // (availableQualities starts null → full vocabulary, and sharpens when
  // the probe answers).
  $effect(() => {
    const list = playback.kind === 'clip' ? [] : effectiveQualities(availableQualities)
    pipController.pushQualityMenu(list, quality)
  })

  // VOD scrubber extras (chapter marks, muted spans, the storyboard hover
  // preview) render from the same vodCtl state PlayerControls already
  // consumes on the hls path — identical markup over the aperture hole.

  // ---- VOD chat replay ----------------------------------------------------
  // Past-broadcast chat, synced to the playhead. Each replay comment is
  // normalized to the same ChatMessage shape the live renderer uses, so there
  // is ONE render path for live + replay. Live IRC is structurally bypassed in
  // VOD mode (playVod/playClip call stopChatOnly and never openSocket); a past
  // broadcast carries no Tier-2 events (USERNOTICE/ROOMSTATE/CLEARMSG/
  // CLEARCHAT), so those toggles are simply inert during replay.
  function pmToChatMessage(pm: ParsedMessage): ChatMessage {
    const parts = renderMessage({ message: pm.message, thirdParty: thirdPartyMap, twitchRanges: pm.twitchEmotes })
    const emoteOnly = isEmoteOnly(parts)
    return {
      kind: 'message',
      id: pm.id,
      username: pm.displayName,
      color: pm.color,
      raw: pm.message,
      parts,
      badges: pm.badges,
      isAction: pm.isAction,
      emoteOnly,
      timestamp: pm.timestamp,
      bits: pm.bits,
      userId: pm.userId,
      login: pm.username,
      deleted: false,
      deletedReason: null,
      systemText: null,
      noticeMsgId: null,
    }
  }

  const vodChat = new VodChatController<ChatMessage>({
    fetchPage: async (videoId, offset, signal) => {
      const ch = channelJoined ?? ''
      const page = await fetchVodComments(videoId, ch, offset, signal)
      return {
        comments: page.comments.map((c) => ({ offset: c.offset, id: c.id, msg: pmToChatMessage(c.pm) })),
        maxOffset: page.maxOffset,
        ended: page.ended,
      }
    },
    getPlayhead: () => (videoBackend ? videoBackend.currentTime : 0),
    getPaused: () => playback.kind !== 'vod' || !videoBackend || videoBackend.paused,
    getChatVisible: () => settings.chatVisible,
  })

  // Per-channel custom badge override: setID -> { version -> image uuid }.
  // Applied at RENDER time (inside the shared ChatPane, against each entry's
  // override) ON TOP of the global map, so a channel's custom
  // subscriber/founder art overrides the global default. ONE fetch owns it:
  // the ChatSession's own loadBadges (single view runs exactly one session
  // per join; multi-view reads the same field per tile). Reactive: when the
  // fetch lands, every buffered message (including ones parsed before it
  // completed) re-renders with the override — and the derived falls back to
  // null the moment the session is swapped, so a previous channel's custom
  // badges can never bleed into the new one. Declared BEFORE chatEntries,
  // which reads it.
  const channelBadgeOverride = $derived(chatSession?.badgeOverride ?? null)

  // The single chat render source feeding the shared ChatPane: replay
  // comments while a VOD is playing, the live IRC buffer otherwise. Entry
  // form (singleChatEntries) so the SAME pane component serves single-view
  // and multi-view; the per-channel badge override rides each entry (VOD
  // replay comments resolve against it too, exactly as before). The buffer
  // is read INSIDE the derived so session pushes (in-place mutations of the
  // session's $state array) re-run it — a pass-through derived would go
  // stale. `messages` stays empty in VOD mode (playVod clears it and the
  // session never appends); vodChat.visible stays empty otherwise.
  const chatEntries = $derived.by(() => {
    const buffer = playback.kind === 'vod' ? vodChat.visible : (chatSession?.messages ?? [])
    return singleChatEntries(buffer, channelBadgeOverride)
  })

  // Placeholder / reset keys for the shared ChatPane (state text is composed
  // here; the pane owns the rendering). resetKey changes at every session-
  // swap boundary: idle (disconnect / VOD-clip takeover) or a new join serial
  // (a direct live-to-live switch never passes through idle).
  const chatPlaceholder = $derived(
    playback.kind === 'vod'
      ? vodChat.failed
        ? t('vod_chatUnavailable')
        : vodChat.ended && vodChat.visible.length === 0
          ? t('vod_noChat')
          : t('vod_chatLoading')
      : status === 'connected'
        ? t('chat_waitingMessages')
        : status === 'connecting'
          ? t('chat_connecting')
          : status === 'disconnected'
            ? t('chat_disconnected')
            : t('chat_joinToSee'),
  )
  const chatResetKey = $derived(status === 'idle' ? 'idle' : `live:${chatJoinSerial}:${chatSession?.channel ?? ''}`)

  // The pane's follow state drives the chat buffer's trim. While the user is
  // scrolled UP reading history, the active buffer — the live session, or the
  // VOD replay while a VOD plays — must not drop entries from the front: the
  // WebKit engines have no scroll anchoring, so every trimmed line slides the
  // visible text up (in a busy channel ~10 rows/s). It holds the trim at a
  // higher ceiling instead and trims back once the pane follows the bottom
  // again. The inactive buffer is always released so it keeps the normal cap.
  let chatFollowing = $state(true)
  $effect(() => {
    const following = chatFollowing
    const kind = playback.kind
    const session = chatSession
    untrack(() => {
      const hold = !following
      vodChat.setHoldTrim(hold && kind === 'vod')
      session?.setHoldTrim(hold && kind !== 'vod')
    })
  })

  let mainEl = $state<HTMLElement | undefined>(undefined)
  let stacked = $state(false)

  function toggleStacked(): void {
    stacked = !stacked
  }

  // Chat box size — user-resizable in both layout modes. Persists across
  // sessions/streams via localStorage. The current value is used as the
  // default when opening a new stream.
  function loadChatSize(): number {
    try {
      const v = localStorage.getItem(STORAGE_KEYS.chatSize)
      if (v) {
        const n = parseInt(v, 10)
        if (Number.isFinite(n) && n >= CHAT_SIZE_MIN && n <= CHAT_SIZE_MAX) return n
      }
    } catch {
      /* ignore */
    }
    return 220
  }
  function saveChatSize(v: number): void {
    try {
      localStorage.setItem(STORAGE_KEYS.chatSize, String(v))
    } catch {
      /* ignore */
    }
  }

  let chatSize = $state(loadChatSize())
  let isChatResizing = $state(false)
  let chatResizeStart = { x: 0, y: 0, size: 0 }

  function onChatResizerPointerDown(e: PointerEvent): void {
    e.preventDefault()
    isChatResizing = true
    chatResizeStart = { x: e.clientX, y: e.clientY, size: chatSize }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    document.addEventListener('pointermove', onChatResizerPointerMove)
    document.addEventListener('pointerup', onChatResizerPointerUp)
    document.addEventListener('pointercancel', onChatResizerPointerUp)
  }

  function onChatResizerPointerMove(e: PointerEvent): void {
    if (!isChatResizing) return
    // The resizer only exists side-by-side (stacked mode hides it): dragging
    // left widens the chat column.
    const dx = e.clientX - chatResizeStart.x
    const next = chatResizeStart.size - dx
    chatSize = Math.max(CHAT_SIZE_MIN, Math.min(CHAT_SIZE_MAX, next))
  }

  function onChatResizerPointerUp(): void {
    if (!isChatResizing) return
    isChatResizing = false
    document.removeEventListener('pointermove', onChatResizerPointerMove)
    document.removeEventListener('pointerup', onChatResizerPointerUp)
    document.removeEventListener('pointercancel', onChatResizerPointerUp)
  }

  // The resizer is a focusable role="slider" — the keyboard path steps the
  // same clamped value the pointer drag writes.
  function onChatResizerKey(e: KeyboardEvent): void {
    const next = nextChatSize(e.key, chatSize)
    if (next === null) return
    e.preventDefault()
    chatSize = next
  }

  $effect(() => {
    saveChatSize(chatSize)
  })

  function toggleSidebar(): void {
    if (settings.theaterMode) settings.setTheaterMode(false)
    // Cycle the EFFECTIVE mode: while the window is narrow, 'full' renders as
    // icons, so the click must step from what the user SEES (icons → hidden;
    // hidden → 'full', which shows icons again while narrow — as much sidebar
    // as fits — and the full sidebar once the window grows).
    sidebarMode = effectiveSidebarMode === 'full' ? 'icons' : effectiveSidebarMode === 'icons' ? 'hidden' : 'full'
  }

  $effect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.sidebarVisible, sidebarMode)
    } catch {
      /* ignore */
    }
  })

  function teardownPlayer(keepPip = false): void {
    // No stream anymore; close the floating PiP window if it is open (unless
    // we are stopping the main player *because* PiP just took over — then the
    // PiP stream must keep playing).
    if (!keepPip) pipController.clearStream()
    // Generation bump, timer cancels, pending-attach cancel, hls destroy,
    // mpv stop (hides the native surface) and the <video> reset all live in
    // the shared session now.
    playbackSession.teardown(videoEl)
    nativeVideoActive = false
    nativePresented = false
    nativeSurfaceRect = null
    // The next stream's aspect arrives with its own metadata / video-params;
    // until then the shared content rect falls back to 16/9 (a 9:16 VOD
    // must not impose its shape on the next stream's first frames).
    videoAspect = Number.NaN
  }

  // Centralized video-only disconnect: tears down HLS + the <video> element and
  // returns the player to its idle state, but leaves the IRC chat connection
  // intact. This is the single entry point shared by the Stop button, the mpv
  // handoff, close-to-tray (via disconnect()), and the PiP takeover.
  // `keepPip` keeps the floating PiP window alive (used when stopping the main
  // player because PiP just became the active player).
  function disconnectStream(keepPip = false): void {
    loadToken++
    teardownPlayer(keepPip)
    vodChat.stop()
    playerStatus = 'idle'
    playerError = ''
    // Re-joining the same channel later must re-probe its variant list.
    qualitiesProbedFor = ''
  }

  // (The resolve_stream transport is the shared resolveLiveStream in
  // lib/playback-session.svelte.ts — same class module the tiles use.)

  async function handoffToPlayer(): Promise<void> {
    // Live-only by design (both control bars hide the button during
    // VOD/clip playback): the external mpv gets the live stream; VODs and
    // clips stay in-app, where the PiP handoff covers floating-window
    // playback instead.
    if (playback.kind !== 'live') return
    const channel = channelJoined
    if (!channel) return
    try {
      const r = (await invoke('launch_player', {
        channel,
        quality,
        lowLatency: settings.lowLatency,
      })) as { ok: boolean; error?: string | null }
      if (r.ok) {
        // mpv is now the sole player; stop the in-app stream (HLS + video) to
        // free network/system resources. The IRC chat connection is left intact.
        disconnectStream()
        toast(t('toast_launchingMpv'))
      } else {
        toast(r.error || t('toast_mpvFailed'))
      }
    } catch (err) {
      const msg = typeof err === 'string' ? err : ((err as Error)?.message ?? t('toast_mpvFailed'))
      toast(msg)
    }
  }

  function isCurrentStream(generation: number, channel: string, q: string): boolean {
    return generation === playbackSession.generation && channelJoined === channel && quality === q
  }

  async function attachStream(
    channel: string,
    q: string,
    url: string,
    generation: number,
    token: number,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    // The token matters as much as the generation here: the native VOD/clip
    // attaches run WITHOUT a generation bump, so a live load that lost the
    // race to one still looks current by generation + channel + quality —
    // and would fire its loadfile over the just-attached VOD before noticing.
    if (token !== loadToken || !isCurrentStream(generation, channel, q)) {
      return { ok: false, error: 'stale stream request' }
    }

    // Native engine: the RAW resolved URL — mpv fetches it itself (no
    // browser, no CORS, no ksvod proxy). A failed load falls through to the
    // HTML path for THIS item (toast + toggle stays on).
    const mpv = mpvSelected ? mpvBackend : null
    if (mpv) {
      const seq = ++mpvLoadSeq
      const attach = await playbackSession.attachMpv(mpv, {
        url,
        kind: 'live',
        hwdec: settings.mpvHwdec,
        title: channel,
      })
      if (token !== loadToken) {
        // The load lost the race while the engine was taking our loadfile.
        // Only stop the engine when no newer load claimed it (see mpvLoadSeq)
        // — a newer loadfile queued behind ours must not be killed.
        if (seq === mpvLoadSeq) void mpv.stop()
        return { ok: false, error: 'stale stream request' }
      }
      if (attach.ok) {
        nativeVideoActive = true
        return attach
      }
      toast(t('toast_mpvEngineFailed', { error: attach.error }))
    }

    if (token !== loadToken) return { ok: false, error: 'stale stream request' }
    if (!videoEl) return { ok: false, error: 'no video element' }

    // On Windows the live manifest must go through the ksvod proxy (Chromium
    // WebView2 enforces CORS on the real `http://tauri.localhost` origin and
    // Twitch's live CDN doesn't send CORS headers — a direct GET fails with a
    // manifestLoadError). Linux keeps the direct fetch (lower latency; WebKit
    // allows it). macOS (WKWebView, `tauri://localhost`) shares WebKit's CORS
    // model with WebKitGTK, so it falls into this same non-Windows / direct-
    // fetch branch by default. If live playback ever fails on macOS with a
    // manifestLoadError, the fix is to also route macOS through the proxy:
    // `(isWindows || os === 'macos')` here and at the PiP mirror below. The
    // ksvod scheme FORM is unaffected (macOS already uses `ksvod://localhost/`,
    // same as Linux — see toKsvodProxyUrl). See isWindows. Kick always takes
    // the proxy (liveSourceUrl).
    const sourceUrl = liveSourceUrl(url, channel, isWindows)

    const current = () => isCurrentStream(generation, channel, q)
    if (Hls.isSupported()) {
      return await playbackSession.attachHls({
        video: videoEl,
        url: sourceUrl,
        lowLatency: settings.lowLatency,
        isCurrent: current,
        onManifestParsed: () => {
          playerStatus = 'loading'
        },
        onPlayed: () => {
          playerStatus = 'playing'
        },
        onPlayBlocked: () => {
          playerStatus = 'paused'
        },
        // A playing stream that dies (playlist 404s once the broadcast ends,
        // network blip, fragment retries exhausted) re-resolves — the same
        // policy as a live playlist that runs to its ENDLIST.
        onFatalAfterStart: () => {
          reloadLiveStream()
        },
      })
    }

    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      return await playbackSession.attachNative(videoEl, sourceUrl, {
        isCurrent: current,
        errorPrefix: 'native HLS play failed: ',
        onPlayed: () => {
          playerStatus = 'playing'
        },
      })
    }

    return { ok: false, error: 'HLS playback is not supported' }
  }

  async function startStream(channel: string): Promise<void> {
    const savedQ = settings.getQualityFor(channel)
    quality = savedQ ?? pendingQuality ?? quality
    // The native engine never offers audio_only (its surface has no video
    // track to present); a preference saved while on the hls engine must
    // not strand an mpv load in it. Storage is left untouched so
    // switching back to hls restores it.
    if (mpvSelected && quality === 'audio_only') quality = 'best'
    pendingQuality = null
    await loadStream(channel, quality)
  }

  /** Ask streamlink which variants this channel actually offers right now
   *  (`stream_qualities` — a `--json` listing probe). Fire-and-forget: until
   *  it answers (or if it fails/offline) the menu shows the full vocabulary,
   *  so the probe can only sharpen the menu, never break it. The result is
   *  dropped if the user already moved on to another channel. */
  async function refreshAvailableQualities(channel: string): Promise<void> {
    try {
      const r = (await invoke('stream_qualities', {
        channel,
        lowLatency: settings.lowLatency,
      })) as unknown
      if (channelJoined !== channel) return
      availableQualities = Array.isArray(r) ? (r as string[]) : null
    } catch {
      if (channelJoined === channel) availableQualities = null
    }
  }

  /** Same probe for a VOD: each VOD transodes independently of the live
   *  stream, so its menu needs its OWN variant list (a channel live at
   *  1080p60 can have VODs capped at 720p). Fire-and-forget like the live
   *  probe — until it answers the menu shows the full vocabulary. */
  async function refreshVodQualities(videoId: string): Promise<void> {
    try {
      const r = (await invoke('vod_qualities', { videoId })) as unknown
      if (playback.kind !== 'vod' || playback.id !== videoId) return
      availableQualities = Array.isArray(r) ? (r as string[]) : null
    } catch {
      if (playback.kind === 'vod' && playback.id === videoId) availableQualities = null
    }
  }

  async function loadStream(channel: string, q: string): Promise<void> {
    const generation = playbackSession.nextGeneration()
    const token = ++loadToken
    playerError = ''
    playerStatus = 'resolving'
    playbackSession.clearStallRecover()
    // A new stream load implies the user wants playback; clear any stale
    // pause-intent from the previous channel so stalls on the new one recover.
    playbackSession.userPaused = false
    // Probe the channel's real variant list once per join (not on quality
    // switches of the same channel). Reset to unknown while it runs.
    if (qualitiesProbedFor !== channel) {
      qualitiesProbedFor = channel
      availableQualities = null
      void refreshAvailableQualities(channel)
    }

    const resolved = await resolveLiveStream(channel, q, settings.lowLatency)
    if (token !== loadToken || !isCurrentStream(generation, channel, q)) return
    if (!resolved.ok) {
      if (resolved.offline) {
        playerStatus = 'offline'
        playerError = ''
        return
      }
      if (resolved.unavailable) {
        // streamlink rejected the requested quality (e.g. channel doesn't have
        // 720p60 today, only audio_only + 480p). Falling back to "best" gets
        // the user back to a watchable stream without forcing them to switch
        // channels. FOR THIS LOAD ONLY: unavailability is often transient at
        // stream start, and persisting 'best' would silently discard the
        // user's bandwidth-driven choice. We only fall back once per
        // loadStream call so a pathological failure on "best" itself still
        // surfaces as an error.
        if (q !== 'best') {
          quality = 'best'
          toast(t('toast_qualityFallback', { q, source: t('pc_sourceQuality') }))
          // The probe list just proved stale (it offered a variant that
          // vanished) — re-probe so the menu stops offering it.
          void refreshAvailableQualities(channel)
          await loadStream(channel, 'best')
          return
        }
        playerStatus = 'error'
        playerError = t('player_qualityUnavailableError', { q })
        return
      }
      playerStatus = 'error'
      playerError = resolved.error ?? 'failed to resolve stream'
      return
    }

    playerStatus = 'loading'
    const attach = await attachStream(channel, q, resolved.url, generation, token)
    if (token !== loadToken || !isCurrentStream(generation, channel, q)) return
    if (attach.ok) {
      // Hand the resolved playlist URL to the PiP controller. If the floating
      // window is open it reloads; otherwise it is ready for the next open.
      // Mirror attachStream: route through the ksvod proxy on Windows so the
      // PiP WebView2 can load the manifest (it would hit the same CORS block).
      const pipUrl = liveSourceUrl(resolved.url, channel, isWindows)
      // isLive gates PiP's stall recovery (never force-seek a VOD/clip);
      // lowLatency rides along so the floating window's hls.js config always
      // matches the playlist this resolve just produced.
      pipController.setStream({
        url: pipUrl,
        channel,
        quality: q,
        isLive: playback.kind === 'live',
        lowLatency: settings.lowLatency,
      })
      return
    }
    playerStatus = 'error'
    playerError = attach.error
  }

  async function changeQuality(newQuality: string): Promise<void> {
    if (newQuality === quality) return
    quality = newQuality
    // VOD: re-resolve at the new quality (not persisted as a channel pref),
    // continuing at the watched position — capture it BEFORE the teardown
    // resets the element, and hand it over as a quiet internal-reload start
    // (no "Resumed from" bar: the user never left).
    if (playback.kind === 'vod') {
      const backend = videoBackend
      const pos = backend && Number.isFinite(backend.currentTime) ? backend.currentTime : lastVideoPosition
      teardownPlayer()
      await loadVod(playback.id, newQuality, pos > 1 ? Math.floor(pos) : undefined)
      return
    }
    // Clip quality is fixed (best available from videoQualities).
    if (playback.kind === 'clip') return
    if (channelJoined) settings.setQualityFor(channelJoined, newQuality)
    if (!channelJoined) {
      pendingQuality = newQuality
      return
    }
    teardownPlayer()
    await loadStream(channelJoined, quality)
  }

  // Quality switching for the floating PiP window (ks://pip-quality). The
  // re-resolve happens HERE, never in the floating window: only this side
  // knows the platform proxy routing, the per-channel quality preference,
  // and the unavailable→best fallback ladder. The result goes back as a
  // normal ks://pip-stream reload; the main player is NOT touched (it is
  // stopped while PiP owns the stream) — but main's `quality` selection
  // updates anyway, so the resume-on-close and the live per-channel
  // preference follow the floating window's choice.
  async function switchPipQuality(q: string, position?: number): Promise<void> {
    if (!pipController.isOpen || q === quality) return
    // Clip quality is fixed (best available from videoQualities) — the
    // floating menu is never offered there; a stray request is a no-op too.
    if (playback.kind === 'clip') return
    quality = q
    if (playback.kind === 'vod') {
      await resolveVodForPip(playback.id, q, position)
      return
    }
    const channel = channelJoined
    if (!channel) return
    settings.setQualityFor(channel, q)
    await resolveLiveForPip(channel, q)
  }

  async function resolveLiveForPip(channel: string, q: string): Promise<void> {
    if (!channel) return
    const resolved = await resolveLiveStream(channel, q, settings.lowLatency)
    // Closed (or re-opened against another stream) while resolving — a late
    // setStream must not land on whatever the controller holds now.
    if (!pipController.isOpen) return
    if (!resolved.ok) {
      // Same one-shot fallback as loadStream: an unavailable rung switches
      // back to best (the probe list proved stale — re-probe), any other
      // failure leaves the floating window on its current stream.
      if (resolved.unavailable && q !== 'best') {
        quality = 'best'
        toast(t('toast_qualityFallback', { q, source: t('pc_sourceQuality') }))
        void refreshAvailableQualities(channel)
        await resolveLiveForPip(channel, 'best')
      }
      return
    }
    // Mirror loadStream's PiP routing: through the ksvod proxy on Windows so
    // the floating WebView2 can fetch the manifest.
    pipController.setStream({
      url: liveSourceUrl(resolved.url, channel, isWindows),
      channel,
      quality: q,
      isLive: true,
      lowLatency: settings.lowLatency,
    })
  }

  async function resolveVodForPip(videoId: string, q: string, position?: number): Promise<void> {
    type ResolveRaw = { ok?: boolean; url?: string | null; unavailable?: boolean }
    let raw: ResolveRaw
    try {
      raw = (await invoke('resolve_vod', { videoId, quality: q })) as ResolveRaw
    } catch {
      return // the floating window keeps its current stream
    }
    // Superseded (another VOD/clip/live opened, or PiP closed) mid-resolve.
    if (!pipController.isOpen || playback.kind !== 'vod' || playback.id !== videoId) return
    if (!raw.ok || !raw.url) {
      // Same one-shot fallback as loadVod, carrying the position so the
      // retry still continues where the floating window is.
      if (raw.unavailable && q !== 'best') {
        quality = 'best'
        toast(t('toast_qualityFallback', { q, source: t('pc_sourceQuality') }))
        await resolveVodForPip(videoId, 'best', position)
      }
      return
    }
    pipController.setStream({
      url: toKsvodProxyUrl(raw.url, isWindows),
      channel: channelJoined ?? '',
      quality: q,
      isLive: false,
      startAt: position && position > 0.5 ? position : undefined,
      vodId: videoId,
    })
  }

  // ---- Chat connection (single ChatSession; the socket + reconnect +
  //      dispatch discipline lives in chat-session.svelte.ts, shared with
  //      multi-view) ----

  /** A Kick name is as good as invalid while Kick is off. */
  function canOpen(channel: string): boolean {
    return isValidChannelName(channel) && (settings.kickEnabled || platformOf(channel) === 'twitch')
  }

  // Switching Kick off ends everything that still talks to it.
  let kickWasOn = settings.kickEnabled
  $effect(() => {
    const on = settings.kickEnabled
    if (on === kickWasOn) return
    kickWasOn = on
    untrack(() => {
      favoritesStore.kickToggled()
      if (on) return
      if (channelJoined && platformOf(channelJoined) === 'kick') {
        pipController.closeWindow()
        disconnect()
      }
      for (const tile of [...tileStore.tiles]) {
        if (platformOf(tile.channel) === 'kick') tileStore.close(tile.id)
      }
    })
  })

  function connect(): void {
    const channel = normalizeChannelName(channelInput)
    if (!canOpen(channel)) {
      toast(t('toast_invalidChannel'))
      return
    }
    // Any (re)connect returns to live mode — clears a prior VOD/clip playback
    // (disconnect() owns that reset so the position lands while the backend
    // still reports it).
    disconnect()

    // Record the join and start the video HERE, not on the chat socket: an
    // unreachable irc-ws.chat.twitch.tv (network filter, IRC outage, or the
    // reconnect budget exhausted) must not leave the player empty while the
    // channel is joined — chat reconnects on its own and needs no help from
    // the player path either way.
    channelJoined = channel
    void startStream(channel)

    chatJoinSerial += 1
    chatSession = new ChatSession(channel, {
      // The self-check compares the LOGIN (the mention username setting is a
      // login); the display name may differ in case or entirely.
      onPrivmsg: (ev) => fireMentionNotification(ev.message, ev.username, ev.color),
    })
    chatSession.start() // sets status 'connecting' + kicks the emote load
    channelInput = ''
  }

  function disconnect(): void {
    loadToken++
    chatSession?.dispose()
    chatSession = null // deriveds (status/emoteStatus/roomState/…) fall back to idle
    // Leaving through this path (channel switch, entering multi-view,
    // close-to-tray, app teardown) must not strand VOD MODE: the player
    // subtree keys off playback.kind and would keep the "Past broadcast"
    // badge, a Resume button with nothing to replay (channelJoined is cleared
    // below), and VOD keybindings on a live-less player. Force the position
    // checkpoint BEFORE the teardown — after it the element reports 0 — then
    // return to live. (The sleep-timer's disconnectStream-only stop is the
    // deliberate exception: VOD mode survives so Resume can replay it.)
    if (playback.kind !== 'live') {
      vodCtl.save(currentVodId(), true)
      vodCtl.clearExtras()
      vodCtl.dismissResumeBar()
      playback = { kind: 'live' }
    }
    disconnectStream()
    mainStoppedForPip = false
    channelJoined = null
  }

  function selectChannel(name: string): void {
    channelInput = name
    void connect()
  }

  // ---- Multi-stream split view -------------------------------------------
  // The SINGLE channel-open entry point every call site funnels through
  // (sidebar / search / browse). The name is normalized + validated HERE, once,
  // so both views get the same rule: search-box text like `#chan`, ` chan `
  // or `a,b` used to skip connect()'s validation in the multi-view branch and
  // become a broken tile (failed resolve, a ChatSession joining the raw text).
  // With multi-view OFF it is exactly the existing single-stream path.
  function openChannel(name: string): void {
    const channel = normalizeChannelName(name)
    if (!canOpen(channel)) {
      toast(t('toast_invalidChannel'))
      return
    }
    if (multiView) {
      tileStore.addOrReplace(channel, 'best', settings.volume)
      return
    }
    selectChannel(channel)
  }

  // Connect from Browse — opens via the shared router, then closes the overlay.
  function browseOpenChannel(name: string): void {
    openChannel(name)
    browseOpen = false
  }

  function toggleMultiView(): void {
    if (!multiView) {
      // Enter: tear down the single stream (frees its hls.js + chat) and seed
      // tile[0] with the channel currently watching, if any. Theater is
      // nonsensical with a tile grid, so it is forced off on entry.
      const ch = channelJoined
      multiView = true
      settings.setTheaterMode(false)
      if (ch) {
        disconnect()
        tileStore.addOrReplace(ch, 'best', settings.volume)
      }
    } else {
      exitMultiView()
    }
  }

  // The OTHER channels of the active session (host excluded), capped at the
  // 3 remaining grid slots (4-tile grid). Both sources are the SAME
  // collaboration roster query: the join-time per-channel fetch (lands
  // immediately) and the favorites store's roster patch (refreshed every
  // poll, fills the gap if the join-time fetch failed). Session LEADER
  // first, then the roster's own order.
  const sessionOthers = $derived.by(() => {
    const host = channelJoined
    if (!host) return []
    const s = activeStatus
    // The join-time roster fetch runs once per joined channel and is never
    // refreshed, so the list is gated on the session still standing: the
    // store's current session signal for favorites, the join-time dissolve
    // verdict for everyone else. A dissolved session's stale join-time
    // roster must not keep this list — and the watch-together button —
    // alive.
    if (collabSessionEnded) return []
    if (s.state !== 'live' || (s.collabViewers == null && !s.collabOthers)) return []
    const byLogin = new Map<string, { role: string }>()
    for (const m of collabRoster ?? []) {
      byLogin.set(m.login, { role: m.role })
    }
    if (s.collabMembers) {
      for (const m of s.collabMembers) {
        if (!byLogin.has(m.login)) byLogin.set(m.login, { role: m.role ?? '' })
      }
    }
    byLogin.delete(host)
    return Array.from(byLogin.entries())
      .map(([login, info]) => ({ login, ...info }))
      .sort((a, b) => (b.role === 'LEADER' ? 1 : 0) - (a.role === 'LEADER' ? 1 : 0))
      .slice(0, 3)
  })

  // "Watch together": switch to the multi-view grid with every channel of the
  // active Stream Together / costream session (up to the 4 grid slots).
  // Entering via toggleMultiView() seeds tile[0] with the channel currently
  // watching; the roster's other channels fill the remaining slots.
  // The member list MUST be captured BEFORE toggleMultiView(): entering calls
  // disconnect(), which clears channelJoined, and sessionOthers is a $derived
  // that would re-evaluate to [] on the next read — the co-streamer tiles
  // would never be added.
  function openSessionInMultiView(): void {
    const members = sessionOthers
    if (members.length === 0) return
    if (!multiView) toggleMultiView()
    for (const m of members) {
      tileStore.addOrReplace(m.login, 'best', settings.volume)
    }
    // Every addOrReplace moves the audio authority to the newly added tile,
    // so after the loop the LAST member would be the audible one. The
    // session was opened from THIS channel's status bar — put the authority
    // (and the chat pointer) back on the first tile (the host; members are
    // sorted leader-first behind it). Exactly ONE stream starts audible.
    const first = tileStore.tiles[0]
    if (first) tileStore.focusTile(first.id)
  }

  // Leave multi-view. Restores the audio-authority tile's channel as the single
  // stream (when one is still present — e.g. the manual toggle); when the LAST
  // tile closed (onShouldExit) there is no authority tile, so it falls back to
  // the idle single-stream view. Tearing down tiles happens via Svelte
  // lifecycle: setting multiView=false unmounts MultiView, whose Tile onDestroy
  // calls destroy hls.js and whose reconcile-effect cleanup disposes every
  // ChatSession.
  function exitMultiView(): void {
    const ch = tileStore.authority?.channel ?? null
    multiView = false
    tileStore.exitAll()
    authorityTileVideo = null
    authorityTileBackend = null
    authorityTileControls = null
    authorityTileEngine = null
    if (ch) selectChannel(ch)
  }

  onMount(() => {
    // Closing the last remaining tile exits multi-view back to single-stream.
    tileStore.onShouldExit = () => exitMultiView()
  })

  // (Keyboard shortcuts target the authority tile's element in multi-view and
  // the playback backend otherwise — see toggleVideoPlay/seekVideoBy/nudgeVolume.)

  // ---- VOD / clip playback -------------------------------------------------
  // A VOD/clip has no live chat, so entering playback STOPS the IRC socket but
  // deliberately keeps `channelJoined` so "Back to live" can restore the same
  // channel. The live stream + chat are re-attached via the normal connect()
  // path (backToLive → selectChannel). Stall recovery is live-only.

  // Stop the IRC chat connection without clearing `channelJoined` or the video
  // element (the caller swaps the player source). Only the SOCKET closes —
  // the session object stays referenced (chatSession) and its in-flight emote
  // + badge loads keep running, so their results keep feeding the VOD chat
  // renderer (replay comments still render the channel's emotes; a VOD
  // opened right after joining gets them too). The buffer + room modes are
  // reset here; backToLive creates a fresh session anyway.
  function stopChatOnly(): void {
    if (!chatSession) return
    chatSession.closeSocket()
    chatSession.messages = []
    chatSession.roomState = {}
  }

  // Attach an HLS source (VOD playlist) with a non-low-latency config and no
  // live generation coupling. Reuses the live hls.js path's error discipline.
  // The staleness predicate is checked BEFORE the destructive teardownPlayer()
  // and handed to the session for its async callbacks: a load that lost the
  // race (user went back to live, opened another VOD, stopped the player)
  // must not destroy the CURRENT stream's hls instance to make room for a
  // playlist nobody wants anymore.
  async function attachMediaHls(
    url: string,
    isCurrent: () => boolean,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isCurrent()) return { ok: false, error: 'stale stream request' }
    if (!videoEl) return { ok: false, error: 'no video element' }
    teardownPlayer()
    if (Hls.isSupported()) {
      return await playbackSession.attachHls({
        video: videoEl,
        url,
        lowLatency: false,
        isCurrent,
        // The VOD error taxonomy predates the shared engine and stays: a
        // plain 'media error: <type>', no networkish split, no details
        // suffix.
        formatFatalError: (d) => 'media error: ' + d.type,
        // A VOD that dies mid-playback does not self-heal — surface it
        // exactly like a load-time attach failure.
        onFatalAfterStart: (error) => {
          playerStatus = 'error'
          playerError = error
        },
      })
    }
    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      return await playbackSession.attachNative(videoEl, url, {
        isCurrent,
        errorPrefix: 'playback failed: ',
      })
    }
    return { ok: false, error: 'HLS playback is not supported' }
  }

  // Attach a direct MP4 (clip) — native <video>, no hls.js. Same staleness
  // discipline as attachMediaHls: the teardown must never run for a load the
  // user has already moved on from.
  async function attachClipMp4(
    url: string,
    isCurrent: () => boolean,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isCurrent()) return { ok: false, error: 'stale stream request' }
    if (!videoEl) return { ok: false, error: 'no video element' }
    teardownPlayer()
    try {
      videoEl.src = url
      await videoEl.play()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: 'clip playback failed: ' + (err as Error).message }
    }
  }

  // (The ksvod URL rewrite is the shared toKsvodProxyUrl in lib/playback.ts;
  // VOD resume / save / restore / extras all live in vodCtl — the
  // VodPlaybackController near the top of this file.)

  // Returns whether THIS load is still the current one when it finishes
  // (false = superseded somewhere along the way — the caller must not run
  // its per-VOD follow-ups against playback state that moved on). A load
  // that fails while still current returns true: the failure UI belongs to
  // this VOD.
  async function loadVod(videoId: string, q: string, startAt?: number): Promise<boolean> {
    const token = ++loadToken
    playerError = ''
    playerStatus = 'resolving'
    type ResolveRaw = {
      ok?: boolean
      url?: string | null
      error?: string | null
      offline?: boolean
      unavailable?: boolean
    }
    let raw: ResolveRaw
    try {
      raw = (await invoke('resolve_vod', { videoId, quality: q })) as ResolveRaw
    } catch (err) {
      if (token !== loadToken) return false
      const msg = typeof err === 'string' ? err : err instanceof Error ? err.message : JSON.stringify(err)
      playerStatus = 'error'
      playerError = 'invoke failed: ' + msg
      return true
    }
    if (token !== loadToken) return false
    if (!raw.ok || !raw.url) {
      if (raw.unavailable) {
        // Same policy as the live path's one-shot fallback: the requested
        // rung isn't offered for THIS VOD (a quality carried over from live
        // is the usual culprit — VODs transcode independently). Fall back to
        // best for this load only, without persisting the choice.
        if (q !== 'best') {
          quality = 'best'
          toast(t('toast_qualityFallback', { q, source: t('pc_sourceQuality') }))
          return await loadVod(videoId, 'best')
        }
      }
      playerStatus = 'error'
      const base = raw.error ?? 'failed to load video'
      const hint = raw.offline || raw.unavailable ? null : streamlinkFloorHint(installedStreamlinkVersion())
      playerError = hint ? `${base}\n${hint}` : base
      return true
    }
    playerStatus = 'loading'
    // Native engine: the RAW cloudfront/ttvnw URL (no proxy — mpv fetches it
    // itself) with the resume position as mpv's `start` load option. A fresh
    // load without an explicit startAt resumes from the saved checkpoint,
    // mirroring the HTML path's vodCtl.restore.
    const mpv = mpvSelected ? mpvBackend : null
    if (mpv) {
      const resume = startAt ?? vodPositions.get(videoId)?.position ?? 0
      const seq = ++mpvLoadSeq
      const attach = await playbackSession.attachMpv(mpv, {
        url: raw.url,
        kind: 'vod',
        hwdec: settings.mpvHwdec,
        startAt: resume > 0.5 ? resume : undefined,
        title: playback.kind === 'vod' ? playback.title : undefined,
      })
      if (token !== loadToken) {
        // Same ownership rule as attachStream's native branch: stop only
        // when no newer loadfile claimed the shared engine behind ours.
        if (seq === mpvLoadSeq) void mpv.stop()
        return false
      }
      if (attach.ok) {
        playerStatus = 'playing'
        nativeVideoActive = true
        // An explicit startAt marks an internal reload (quality change,
        // engine flip): continue there WITHOUT the "Resumed from" bar.
        if (resume >= 30 && startAt === undefined) vodCtl.showResumeBar(videoId, resume)
        // Prime PiP with this VOD (resume position included) unless an OPEN
        // PiP already owns the main player — pushing then would restart the
        // floating window (which is holding live) at the VOD while main
        // keeps it too.
        if (channelJoined && (!pipController.isOpen || !mainStoppedForPip))
          pipController.setStream({
            url: toKsvodProxyUrl(raw.url, isWindows),
            channel: channelJoined,
            quality: q,
            isLive: false,
            startAt: resume,
            vodId: videoId,
          })
        return true
      }
      toast(t('toast_mpvEngineFailed', { error: attach.error }))
    }
    // Rewrite the cloudfront/ttvnw URL through the ksvod proxy: the VOD CDN
    // doesn't send CORS headers so hls.js's XHR is blocked. The ksvod scheme
    // is handled by a Rust URI-scheme protocol (vod_proxy.rs) that fetches via
    // reqwest and adds Access-Control-Allow-Origin. Relative segment URLs in
    // the manifest resolve against the ksvod base URL automatically. The exact
    // scheme form differs per platform (see toKsvodProxyUrl).
    const proxyUrl = toKsvodProxyUrl(raw.url, isWindows)
    const attach = await attachMediaHls(proxyUrl, () => token === loadToken)
    if (token !== loadToken) return false
    if (attach.ok) {
      playerStatus = 'playing'
      // Prime PiP with this VOD — same ownership gate as the native branch
      // above (an open PiP that already owns the main player keeps live).
      if (channelJoined && (!pipController.isOpen || !mainStoppedForPip)) {
        const pipStart = startAt ?? vodPositions.get(videoId)?.position ?? 0
        pipController.setStream({
          url: proxyUrl,
          channel: channelJoined,
          quality: q,
          isLive: false,
          startAt: pipStart > 0.5 ? pipStart : undefined,
          vodId: videoId,
        })
      }
      if (startAt !== undefined && startAt > 0.5) {
        // Internal reload (quality change / engine flip): land at the carried
        // position, quietly — the saved-checkpoint "Resumed from" bar is for
        // the user coming BACK to a VOD, not for staying in it.
        vodCtl.restore(videoId, { startAt, quiet: true })
      } else {
        vodCtl.restore(videoId)
      }
      return true
    }
    playerStatus = 'error'
    playerError = attach.error
    return true
  }

  async function playVod(video: ChannelVideo): Promise<void> {
    if (!channelJoined) return
    vodChat.stop()
    lastPlayedVideo = video
    playback = {
      kind: 'vod',
      id: video.id,
      title: video.title || t('vod_pastBroadcast'),
      game: video.game,
      viewCount: video.viewCount,
      createdAt: video.createdAt,
    }
    stopChatOnly()
    playbackSession.userPaused = false
    if (videoScrollEl) videoScrollEl.scrollTop = 0
    // The menu's variant list is per-VOD; unknown (null) until its probe
    // answers, same transitional contract as the live probe.
    availableQualities = null
    void refreshVodQualities(video.id)
    // A superseded load must not start its follow-ups: the user already
    // moved on to another VOD/live/clip, and this VOD's chat replay loop +
    // extras would run over (and later overwrite) whatever replaced it.
    if (!(await loadVod(video.id, quality))) return
    void vodCtl.loadExtras(video.id)
    // Begin replay chat at the saved resume offset (or 0). restoreVodPosition
    // (inside loadVod) seeks the video to the same spot BEFORE this point, so
    // its `seeking` event is ignored by an un-started controller and chat/video
    // align from the first frame. Later user scrub fires `seeking` -> vodChat.seek.
    const saved = vodPositions.get(video.id)
    vodChat.start(video.id, saved && saved.position >= 1 ? Math.floor(saved.position) : 0)
  }

  async function playClip(clip: ChannelClip): Promise<void> {
    if (!channelJoined) return
    const token = ++loadToken
    vodChat.stop()
    vodCtl.clearExtras()
    lastPlayedClip = clip
    playback = {
      kind: 'clip',
      slug: clip.slug,
      title: clip.title || t('vod_clip'),
      game: clip.game,
      viewCount: clip.viewCount,
      createdAt: clip.createdAt,
    }
    stopChatOnly()
    playbackSession.userPaused = false
    if (videoScrollEl) videoScrollEl.scrollTop = 0
    playerError = ''
    playerStatus = 'resolving'
    type ResolveRaw = {
      ok?: boolean
      url?: string | null
      error?: string | null
      offline?: boolean
      unavailable?: boolean
    }
    let raw: ResolveRaw
    try {
      raw = (await invoke('resolve_clip', { slug: clip.slug, quality: 'best' })) as ResolveRaw
    } catch (err) {
      if (token !== loadToken) return
      const msg = typeof err === 'string' ? err : err instanceof Error ? err.message : JSON.stringify(err)
      playerStatus = 'error'
      playerError = 'invoke failed: ' + msg
      return
    }
    if (token !== loadToken) return
    if (!raw.ok || !raw.url) {
      playerStatus = 'error'
      const base = raw.error ?? 'failed to load clip'
      const hint = raw.offline || raw.unavailable ? null : streamlinkFloorHint(installedStreamlinkVersion())
      playerError = hint ? `${base}\n${hint}` : base
      return
    }
    playerStatus = 'loading'
    // Twitch clips are one MP4 file; Kick's are HLS like its other video,
    // except for the oldest.
    const clipIsHls = new URL(raw.url).pathname.endsWith('.m3u8')
    const pipClip = {
      url: clipIsHls ? toKsvodProxyUrl(raw.url, isWindows) : raw.url,
      quality: 'best',
      mediaKind: clipIsHls ? ('hls' as const) : ('mp4' as const),
    }
    // Native engine: the resolved URL directly.
    const mpv = mpvSelected ? mpvBackend : null
    if (mpv) {
      const seq = ++mpvLoadSeq
      const attach = await playbackSession.attachMpv(mpv, {
        url: raw.url,
        kind: 'clip',
        hwdec: settings.mpvHwdec,
        title: playback.kind === 'clip' ? playback.title : undefined,
      })
      if (token !== loadToken) {
        // Same ownership rule as attachStream's native branch.
        if (seq === mpvLoadSeq) void mpv.stop()
        return
      }
      if (attach.ok) {
        playerStatus = 'playing'
        nativeVideoActive = true
        // Prime PiP with the clip (same ownership gate as loadVod's
        // branches); isLive is a literal false by necessity — playClip
        // flow-narrows `playback` to the clip variant.
        if (channelJoined && (!pipController.isOpen || !mainStoppedForPip))
          pipController.setStream({
            ...pipClip,
            channel: channelJoined,
            isLive: false,
          })
        return
      }
      toast(t('toast_mpvEngineFailed', { error: attach.error }))
    }
    const current = () => token === loadToken
    const attach = clipIsHls
      ? await attachMediaHls(toKsvodProxyUrl(raw.url, isWindows), current)
      : await attachClipMp4(raw.url, current)
    if (token !== loadToken) return
    if (attach.ok) {
      playerStatus = 'playing'
      // isLive is a literal false here by necessity: playClip flow-narrows
      // `playback` to the clip variant, so the `playback.kind === 'live'`
      // derivation used at the other call sites is a TS no-overlap error in
      // this scope — the type system proves a clip is never live.
      if (channelJoined && (!pipController.isOpen || !mainStoppedForPip))
        pipController.setStream({
          ...pipClip,
          channel: channelJoined,
          isLive: false,
        })
      return
    }
    playerStatus = 'error'
    playerError = attach.error
  }

  function scrollToContent(): void {
    if (contentRef && videoScrollEl) {
      const refTop = contentRef.getBoundingClientRect().top
      const scrollTop = videoScrollEl.getBoundingClientRect().top
      const offset = refTop - scrollTop + videoScrollEl.scrollTop
      videoScrollEl.scrollTo({ top: offset, behavior: 'smooth' })
    }
  }

  // Restore the live stream + chat for the current channel.
  function backToLive(): void {
    loadToken++
    const ch = channelJoined
    vodChat.stop()
    // Same leave-the-VOD discipline as disconnect(): flush the checkpoint
    // while the backend still reports the position.
    vodCtl.save(currentVodId(), true)
    vodCtl.clearExtras()
    vodCtl.dismissResumeBar()
    playback = { kind: 'live' }
    if (ch) selectChannel(ch)
  }

  function onStopClick(): void {
    // In VOD/clip mode, Stop returns to the live channel.
    if (playback.kind !== 'live') {
      backToLive()
      return
    }
    disconnect()
  }

  function onMpvClick(): void {
    void handoffToPlayer()
  }

  // --------------------------------------------------------------------------

  // Chat modes currently in effect for the joined channel (Toggle B), as
  // ordered label keys — shared logic with MultiView's pill (activeRoomModes
  // in irc.ts is the single source of the per-mode activation rules). The
  // message list itself, its sticky-bottom discipline and the notice/mute/
  // moderation/bits render gating live in the shared ChatPane component.
  const chatModeKeys = $derived(activeRoomModes(roomState))

  // Re-sort the sidebar when the sort mode flips. refresh() re-sorts and
  // notifies every subscriber; untrack keeps those reads (and the
  // subscribers' own — this effect sits in App) from becoming dependencies
  // here, or it re-ran on every join, live/VOD switch and list edit,
  // re-sorting the whole list and letting the cached snapshot overwrite a
  // fresher join-time status.
  $effect(() => {
    void settings.sortMode
    untrack(() => favoritesStore.refresh())
  })

  // Low-latency toggle: re-resolve the current stream so streamlink re-fetches
  // with/without --twitch-low-latency and hls.js re-attaches with the matching
  // live-sync config. The prev-value guard ensures this only fires on an actual
  // toggle, not on unrelated channel/quality changes (which load the stream
  // themselves). LIVE only: a VOD/clip keeps `channelJoined` on purpose (the
  // back-to-live path needs it), and reloading the live stream mid-VOD would
  // swap the player source while the UI — title, chat replay, position saves —
  // stays in VOD mode.
  let prevLowLatency = settings.lowLatency
  $effect(() => {
    const ll = settings.lowLatency
    if (ll === prevLowLatency) return
    prevLowLatency = ll
    if (playback.kind === 'live' && channelJoined) void loadStream(channelJoined, quality)
  })

  let activeStatusToken = 0
  // Which channel the current activeStatus belongs to (plain, non-reactive):
  // only a CHANNEL change may reset it. A favorites-membership flip must not
  // — resetting there blanked the status bar, the pinned-message banner and
  // the Back-to-live banner until a refetch landed (and a failed one left
  // them blank); the last-known status simply stays.
  let activeStatusChannel: string | null = null
  // Status-bar badge data for the active channel: the store badge,
  // upgraded by the per-channel roster fetch the moment it lands (real "other
  // channels" count + a real co-streamer avatar, with no favorites dependency).
  // A join-time dissolve verdict (collabSessionEnded) suppresses it entirely.
  const activeCollab = $derived.by(() => {
    const badge = collabSessionEnded ? null : collabBadge(activeStatus)
    if (!badge) return null
    const host = channelJoined
    const others = (collabRoster ?? []).filter((m) => m.login !== host)
    if (others.length > 0) {
      return { others: others.length, avatar: others[0].avatarUrl || badge.avatar }
    }
    return badge
  })
  // Stream Together / costream roster for the ACTIVE channel (ALL session
  // participants, with logins + avatars + roles) — powers the "watch
  // together" button and the avatar badge. Uses the same anonymous
  // channel(id:).collaboration query twitch.tv's channel page runs, keyed by
  // the numeric user ID the status batch already carries. Fired at most ONCE
  // per joined channel: the per-channel flags below keep the 150s poll's
  // activeStatus refreshes from re-triggering the fetch. A channel without a
  // session never fetches; a failed fetch just leaves the store's
  // roster values in place.
  let collabRoster = $state<Collaborator[] | null>(null)
  let collabRosterChannel: string | null = '' // plain (non-reactive): which channel the state belongs to
  let collabRosterAttempted = false
  let collabRosterToken = 0
  // Join-time dissolve verdict for channels the favorites store does NOT own
  // (non-favorites refresh activeStatus via the interval, which carries the
  // raw batch count and no roster authority): when the status claimed a
  // session but the join-time roster fetch answers "no ACTIVE session", that
  // count is stale — suppress this channel's session UI until the status
  // itself stops claiming one. The store keeps the same per-poll verdict for
  // favorites (collabDissolved).
  let collabSessionEnded = $state(false)
  $effect(() => {
    const channel = channelJoined
    if (channel !== collabRosterChannel) {
      collabRosterChannel = channel
      collabRosterAttempted = false
      collabRosterToken++
      collabRoster = null
      collabSessionEnded = false
    }
    const s = activeStatus
    // Same recovery rules as the store's latch: the verdict expires once the
    // status stops claiming a session, AND on positive evidence that the
    // session is real — non-empty collabMembers can only come from a served
    // roster (the raw batch mapping never sets it), so a store roster
    // re-detection heals a false join-time verdict within one poll.
    if (
      collabSessionEnded &&
      (s.state !== 'live' || (s.collabMembers?.length ?? 0) > 0 || (s.collabViewers == null && !s.collabOthers))
    ) {
      collabSessionEnded = false
    }
    if (!channel || collabRosterAttempted) return
    // Fires when the join-time fetch or a poll refresh first reports a live
    // session for this channel.
    if (s.state !== 'live') return
    if (s.collabViewers == null && !s.collabOthers) return
    const userId = s.userId ?? ''
    // Only a numerically-shaped id is queryable (fetchCollaborators filters
    // on the same shape) — an unqueryable id must NOT be fetched, or its
    // guaranteed-empty answer would read as a dissolve verdict.
    if (!CHANNEL_ID_RE.test(userId)) return
    collabRosterAttempted = true
    const myToken = collabRosterToken
    void (async () => {
      try {
        const rosters = await fetchCollaborators([userId])
        if (myToken !== collabRosterToken || channelJoined !== channel) return
        collabRoster = rosters.get(userId) ?? null
        // The roster is the ACTIVE-session authority: a successful answer
        // that does not list this channel means the claimed session is over
        // and the batch's count is stale.
        if (collabRoster === null) collabSessionEnded = true
      } catch {
        /* no verdict this cycle — favorites keep the store's roster values;
           a non-favorite keeps the raw status claim (no roster ran) */
      }
    })()
  })

  $effect(() => {
    const channel = channelJoined
    // Membership drives ONLY the polling branch below (favorites refresh via
    // the sidebar's batch; non-favorites need the interval). Reading it keeps
    // this effect re-running on a membership flip — the flip must start or
    // stop the poll, never reset the status itself.
    const isFavorite = channelIsFavorite
    if (channel !== activeStatusChannel) {
      activeStatusChannel = channel
      if (!channel) {
        activeStatus = { state: 'unknown' }
        return
      }
      const cached = favoritesStore.getStatus(channel)
      if (cached && cached.status.state !== 'unknown') {
        activeStatus = cached.status
      } else {
        activeStatus = { state: 'unknown' }
      }
      const myToken = ++activeStatusToken
      void (async () => {
        const s = await fetchLiveStatus(channel)
        if (myToken !== activeStatusToken) return
        // A failed fetch NEVER overwrites the last known status: fetchLiveStatus
        // resolves {state:'error'} instead of throwing, and assigning it would
        // blank the bar (title/viewers render only for live/offline) and drop
        // the pinned-chat target until the next good poll. Keep the cached /
        // placeholder status instead.
        if (s.state === 'error') return
        activeStatus = s
      })()
    }
    // A favorite's status refreshes with the sidebar's poll batch (the
    // subscribe below feeds those snapshots in for free). A NON-favorite
    // would otherwise freeze at the join-time snapshot forever — poll it
    // directly on the same cadence.
    if (!channel || isFavorite) return
    const poll = setInterval(() => {
      const tickToken = ++activeStatusToken
      void (async () => {
        const s = await fetchLiveStatus(channel)
        if (tickToken !== activeStatusToken) return
        // Same rule as the join-time fetch: an error result keeps the last
        // known status (the next tick retries).
        if (s.state === 'error') return
        activeStatus = s
      })()
    }, GQL_REFRESH_INTERVAL_MS)
    return () => clearInterval(poll)
  })

  // The live status bar tracks the favorites poll: a channel's title/game/
  // viewers refresh every GQL_REFRESH_INTERVAL via the SAME batched request that
  // refreshes the sidebar, so subscribing here keeps the status bar fresh WITHOUT
  // an extra network request (the data was already fetched for the sidebar).
  // Scoped to live playback so VOD/clip status bars stay untouched; the join-time
  // fetchLiveStatus above covers the initial freshen (incl. channels that aren't
  // favorites, which the poll won't cover).
  onMount(() => {
    // The favorites poll is owned HERE, not by the Sidebar: the sidebar is not
    // mounted in theater mode or with a persisted 'hidden' sidebar, and in
    // those states a sidebar-owned poll would never start — no go-live
    // notifications, no status refresh for a joined favorite, no pinned-chat
    // ticks for the whole session. start() is idempotent, so remounts are
    // covered too.
    favoritesStore.start()
    const unsubscribe = favoritesStore.subscribe((snapshot) => {
      // Pinned messages ride the SAME 150s poll cadence when it runs: every
      // favorites cycle nudges the store, whose internal throttle caps any
      // single channel at one request per cycle. (The store also keeps its
      // own interval while a target is set — this poll never fires for an
      // empty favorites list.)
      pinnedChat.tick()
      if (playback.kind !== 'live') return
      const channel = channelJoined
      if (!channel) return
      const found = snapshot.find((s) => s.name === channel)
      if (found && found.status.state !== 'unknown') {
        activeStatus = found.status
      }
    })
    return unsubscribe
  })

  // The status bar's "Up …" line formats from the stream's startedAt against
  // a ticking clock — the fetch-time `uptime` string is frozen for up to one
  // poll interval between refreshes. One 1s interval, armed only while a live
  // startedAt is actually on display.
  let uptimeNow = $state(Date.now())
  $effect(() => {
    const s = activeStatus
    if (s.state !== 'live' || s.startedAt == null) return
    const timer = setInterval(() => {
      uptimeNow = Date.now()
    }, 1000)
    return () => clearInterval(timer)
  })
  const activeUptime = $derived.by(() => {
    const s = activeStatus
    if (s.state !== 'live') return ''
    return s.startedAt != null ? formatUptimeElapsed(uptimeNow - s.startedAt) : s.uptime
  })

  // ---- Pinned chat messages (single-stream view) ---------------------------
  // The banner follows the joined channel while live. The numeric id is the
  // one the status data already carries (activeStatus.userId rides the same
  // GQL batch as the status bar) — it is never re-resolved; until it lands
  // the store simply holds off. MultiView owns the target while multi-view
  // is on (its active chat tab): this effect writes NOTHING in that window —
  // two writers made the store's state depend on which component's effect
  // flushed first across the toggle. With the toggle off the store issues no
  // request at all (and hides any pin immediately).
  $effect(() => {
    if (multiView) return
    void settings.chatPinned // a toggle flip re-targets at once
    const channel = channelJoined
    const s = activeStatus
    const live = playback.kind === 'live'
    const userId = live && s.state === 'live' ? (s.userId ?? null) : null
    pinnedChat.setTarget(live && userId ? channel : null, userId)
  })
  const activePin = $derived(settings.chatPinned ? pinnedChat.visiblePin : null)
  // Whether the chat-mode banner (Toggle B) renders at the bottom of the chat
  // panel. Also lifts the shared ChatPane's jump pill above the banner so it
  // stays uncovered — the open-on-Twitch pill stays on the banner's row,
  // beside it. (The banner is a fixed-height one-liner — ChatModesPill
  // marquees overflowing labels instead of wrapping — so a constant lift is
  // correct.)
  const chatModesShown = $derived(settings.chatRoomstate && !!channelJoined && chatModeKeys.length > 0)

  onMount(() => () => {
    disconnect()
    vodCtl.dispose()
  })

  // Suppress the webview's native right-click context menu. It renders as
  // its own popup whose Reload entry reloads the page out from under the
  // running app (native mpv surfaces, tray, window state all live on the
  // Rust side) — observed to take the whole UI down. The app has no
  // right-click affordance of its own except the favorites remove action,
  // which preventDefaults and confirms on its own; capture phase makes the
  // suppression cover every surface including inputs (copy/paste stay on
  // keyboard shortcuts).
  onMount(() => {
    const prevent = (e: MouseEvent): void => e.preventDefault()
    document.addEventListener('contextmenu', prevent, { capture: true })
    return () => document.removeEventListener('contextmenu', prevent, { capture: true })
  })

  // Track maximize + fullscreen state so the title-bar control shows
  // restore vs. maximize and the player control shows exit vs. enter
  // fullscreen. Both can change without our buttons (maximize via the OS,
  // fullscreen via Esc / the macOS menu bar), so we poll the real window
  // state on every resize. isFullscreen() is queried (not assumed) for the
  // same reason.
  onMount(() => {
    const win = currentWin()
    if (win) {
      void win
        .isMaximized()
        .then((m) => {
          isMaximized = m
        })
        .catch(() => {
          /* ignore */
        })
      void win
        .isFullscreen()
        .then((f) => {
          isFullscreen = f
        })
        .catch(() => {
          /* ignore */
        })
      void win
        .onResized(() => {
          void win
            .isMaximized()
            .then((m) => {
              isMaximized = m
            })
            .catch(() => {
              /* ignore */
            })
          void win
            .isFullscreen()
            .then((f) => {
              isFullscreen = f
            })
            .catch(() => {
              /* ignore */
            })
        })
        .then((un) => {
          if (un) winResizeUnlisteners.push(un)
        })
        .catch(() => {
          /* ignore */
        })
    } else {
      // Non-Tauri fallback (browser/archive): track the HTML5 Fullscreen API.
      const onFs = () => {
        isFullscreen = !!document.fullscreenElement
      }
      document.addEventListener('fullscreenchange', onFs)
      winResizeUnlisteners.push(() => document.removeEventListener('fullscreenchange', onFs))
    }
    return () => {
      for (const u of winResizeUnlisteners) {
        try {
          u()
        } catch {
          /* ignore */
        }
      }
      winResizeUnlisteners.length = 0
    }
  })

  // Close-to-tray: when enabled (default), intercept the window close so it
  // hides to the tray instead of quitting — keeping the app running in the
  // background so favorite live-notifications still fire. The process is
  // fully quit via the tray's Quit menu item. Reading settings.closeToTray
  // at event time keeps this reactive to the Settings toggle. Before hiding we
  // tear down the stream (video AND chat) so nothing keeps downloading
  // segments or playing audio while the window is hidden.
  onMount(() => {
    if (!isTauri()) return
    let unlistenClose: (() => void) | null = null
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (settings.closeToTray) {
          event.preventDefault()
          if (multiView) tileStore.exitAll()
          disconnect()
          void getCurrentWindow()
            .hide()
            .catch(() => {
              /* ignore */
            })
        }
      })
      .then((un) => {
        unlistenClose = un
      })
      .catch(() => {
        /* ignore */
      })
    return () => {
      try {
        unlistenClose?.()
      } catch {
        /* ignore */
      }
    }
  })

  // Check for an app update on startup (non-blocking, silent on failure). On a
  // network error or a 404 on latest.json the store stays `idle` and nothing is
  // shown; on an AUR build the updater plugin isn't registered and the call
  // rejects immediately (swallowed) — no AUR user ever sees a prompt. Gated on
  // settings.checkUpdates (default on): this is the one outbound request that
  // isn't a direct consequence of a user action, so it's user-toggleable.
  onMount(() => {
    if (settings.checkUpdates) void updateStore.check()
    // Weekly global badge refresh: install cached/baseline map synchronously,
    // refresh in the background if stale. Never blocks startup; silent on
    // failure (degrades to baseline). No new host (reuses gql.twitch.tv).
    void initBadgeRefresh()
    // Streamlink version for the old-install hint appended to resolve
    // failures; fetched once, silent when unavailable.
    void initStreamlinkVersion()
  })

  // Player overlay headline per status. A function (not a const map) so the
  // text re-renders live when the language changes. idle/playing render nothing.
  function playerLabel(ps: PlayerStatus): string {
    switch (ps) {
      case 'resolving':
        return t('player_resolving')
      case 'loading':
        return t('player_loadingStream')
      case 'paused':
        return t('player_paused')
      case 'offline':
        return t('player_offline')
      case 'error':
        return t('player_streamError')
      default:
        return ''
    }
  }

  // Channel membership/notification state for the JOINED channel. Both read
  // the favorites store reactively ($state.raw entries + SvelteSet), so they
  // flip no matter WHERE the change came from (sidebar, import) — not just
  // App's own toggles.
  let channelNotifOn = $derived.by(() => {
    return channelJoined ? favoritesStore.hasNotifEnabled(channelJoined) : false
  })

  // A twitch.tv or kick.com link clicked in chat or in the pinned-message
  // banner. CLIP links play IN-APP through the same player path ChannelContent clips use
  // (playClip; back-to-live restores the current channel afterwards); every
  // other page opens through the existing robust opener. Other sites' URLs are
  // never interactive in the first place (chat-links.ts), so this
  // handler only ever receives an open_url_robust-compatible URL.
  function openChatLink(url: string): void {
    if (channelJoined) {
      const slug = parseClipUrl(url)
      if (slug) {
        // A synthetic ChannelClip: the player only needs the slug (resolve +
        // playback); the empty metadata falls back to the generic clip title.
        void playClip({
          id: '',
          slug,
          title: '',
          game: '',
          viewCount: 0,
          createdAt: '',
          durationSeconds: 0,
          thumbnailUrl: '',
          curator: '',
        })
        // The link only carried the slug — fetch the real title/game/views
        // and patch them into the status bar while this clip still plays.
        // Silent on failure (unknown/unindexed clip or transport error):
        // the generic placeholder stays.
        void fetchClipInfo(slug)
          .then((info) => {
            if (!info) return
            if (playback.kind === 'clip' && playback.slug === slug) {
              playback.title = info.title || playback.title
              playback.game = info.game
              playback.viewCount = info.viewCount
              playback.createdAt = info.createdAt
            }
          })
          .catch(() => {})
        return
      }
    }
    openExternal(url)
  }

  function openChatPopout(): void {
    if (!channelJoined) return
    openExternal(channelPageUrl(channelJoined))
  }

  async function ensureNotifPermission(): Promise<boolean> {
    try {
      const mod = await import('@tauri-apps/plugin-notification')
      let granted = await mod.isPermissionGranted()
      if (!granted) {
        const permission = await mod.requestPermission()
        granted = permission === 'granted'
      }
      return granted
    } catch {
      return false
    }
  }

  function notifId(key: string): number {
    let h = 0
    for (let i = 0; i < key.length; i++) {
      h = ((h << 5) - h + key.charCodeAt(i)) | 0
    }
    return h
  }

  function sendNotif(title: string, opts: { body?: string; tag?: string; icon?: string }): void {
    void import('@tauri-apps/plugin-notification')
      .then(({ sendNotification }) => {
        try {
          const id = opts.tag ? notifId(opts.tag) : undefined
          sendNotification({ title, body: opts.body, id })
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        /* ignore */
      })
  }

  function fireMentionNotification(raw: string, username: string, _color: string): void {
    const target = settings.mentionUsername
    if (!target) return
    if (username.toLowerCase() === target) return
    const re = mentionMatcher(target)
    if (!re || !re.test(raw)) return
    const channel = channelJoined ? '#' + channelLabel(channelJoined) : 'chat'
    const preview = raw.replace(/\s+/g, ' ').trim().slice(0, 120)
    notifications.record(
      'mention',
      t('notif_mentioned', { channel }),
      t('notif_mentionedBody', { user: username, preview }),
      channelJoined,
    )
    sendNotif(t('notif_mentioned', { channel }), {
      body: t('notif_mentionedBody', { user: username, preview }),
      tag: 'mention:' + channelJoined,
      icon: '/favicon.svg',
    })
  }

  async function toggleChannelNotif(): Promise<void> {
    if (!channelJoined) return
    const channel = channelJoined
    if (favoritesStore.hasNotifEnabled(channel)) {
      favoritesStore.setNotifEnabled(channel, false)
      return
    }
    const granted = await ensureNotifPermission()
    if (!granted) {
      toast(t('toast_notificationsDenied'))
      return
    }
    favoritesStore.setNotifEnabled(channel, true)
    toast(t('toast_willNotify', { channel }))
  }

  let channelIsFavorite = $derived.by(() => {
    return channelJoined ? favoritesStore.has(channelJoined) : false
  })

  function toggleChannelFavorite(): void {
    if (!channelJoined) return
    const channel = channelJoined
    if (favoritesStore.has(channel)) {
      favoritesStore.remove(channel)
      toast(t('toast_removedFavorite', { channel }))
    } else {
      const ok = favoritesStore.add(channel)
      toast(ok ? t('toast_addedFavorite', { channel }) : t('toast_favoritesLimit'))
    }
  }

  const isPlayerBusy = $derived(playerStatus === 'resolving' || playerStatus === 'loading')
  // The player subtree (video + controls) renders while a channel is joined
  // OR a VOD/clip is playing. It is derived from the JOINED CHANNEL, never
  // the chat socket: an IRC drop flips status to 'connecting' on its way to
  // a reconnect, and unmounting the <video> for that window pauses the
  // detached media (WebKit) while the reconnect path deliberately never
  // restarts the stream — a black player with live controls. Declared
  // alongside the other player deriveds (after channelJoined has been
  // reassigned in connect()/disconnect(), so it is not control-flow-narrowed
  // to its initial literal).
  const ring = $derived(channelJoined ? platformRing(channelJoined) : undefined)
  const platform = $derived(channelJoined ? platformTag(channelJoined) : undefined)
  const playerActive = $derived(channelJoined !== null || playback.kind !== 'live')
  const showPlayerOverlay = $derived(
    playerStatus === 'resolving' ||
      playerStatus === 'loading' ||
      playerStatus === 'offline' ||
      playerStatus === 'error',
  )
</script>

<svelte:window onkeydown={onGlobalKeydown} onresize={onWindowResize} />

<div
  class="app"
  class:app--sidebar-icons={effectiveSidebarMode === 'icons'}
  class:app--sidebar-hidden={effectiveSidebarMode === 'hidden'}
  class:app--fullscreen={isFullscreen}
  class:app--native-video={anyNativeSurface}
>
  {#if anyNativeSurface && visualWinBox.w > 0 && visualWinBox.h > 0}
    <!-- The native-video backdrop: paints the page's opaque chrome around
         the aperture holes (see lib/native-aperture.svelte.ts). Sits at the
         very bottom of the page's paint order — every real element paints
         over it — and is the ONLY thing allowed to paint behind a hole. -->
    <div class="native-backdrop" aria-hidden="true">
      {#each appBackdropRects as r, i (i)}
        <div
          class="native-backdrop-rect"
          style={`left:${fmtBackdropPx(r.left)}px; top:${fmtBackdropPx(r.top)}px; width:${fmtBackdropPx(r.width)}px; height:${fmtBackdropPx(r.height)}px;`}
        ></div>
      {/each}
    </div>
  {/if}
  <!-- Stays mounted so a theme switch never remounts it. -->
  <ThemeBackdrop
    focusStyle={themeFocusStyle}
    rects={themeBackdropRects}
    win={visualWinBox}
    fmt={fmtBackdropPx}
    whole={isWindows}
  />
  <ThemeLayers
    rects={themeBackdropRects}
    picture={layerPicture}
    framed={layerFramed}
    win={visualWinBox}
    zoom={zoomK}
    backend={videoBackend}
  />
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <!-- Double-click on empty title-bar space toggles maximize (mouse-only
       convenience; the dedicated maximize button is the accessible path). -->
  <header class="bar edge-host" data-tauri-drag-region ondblclick={onTitleDblClick}>
    <BarLayer part="title" />
    <BarEdge bar="title" />
    <div class="bar-left" data-tauri-drag-region>
      <button type="button" class="logo logo-btn" onclick={openAbout} aria-label={t('tb_about')}>
        <img src="/kappa.png" alt="" />
      </button>
      <button
        type="button"
        class="sidebar-toggle"
        onclick={toggleSidebar}
        aria-label={effectiveSidebarMode === 'full'
          ? t('tb_minimizeFavorites')
          : effectiveSidebarMode === 'icons'
            ? t('tb_hideFavorites')
            : t('tb_showFavorites')}
      >
        <!-- Direction-neutral panel icon (same glyph in every state — the
             old Unicode triangles '◀'/'⏵'/'▶' had font-metric side bearings
             that made the button look off-center depending on which way
             they pointed). The aria-label carries the state. -->
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <rect x="2" y="2" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4" />
          <rect x="3.7" y="3.7" width="3.4" height="8.6" rx="0.7" fill="currentColor" />
        </svg>
      </button>
      <button type="button" class="browse-btn" onclick={() => (browseOpen = true)} aria-label={t('tb_browseChannels')}>
        {t('browse')}
      </button>
    </div>
    <div class="bar-center" data-tauri-drag-region>
      <SearchBox onselect={openChannel} />
    </div>
    <div class="bar-right" data-tauri-drag-region>
      <NotifyMenu />
      {#if sleepTimer.armed}
        <button
          type="button"
          class="sleep-chip"
          onclick={() => sleepTimer.cancel()}
          aria-label={t('tb_sleepTimerAria', { time: formatSleepRemaining(sleepTimer.remainingMs) })}
        >
          <svg
            viewBox="0 0 16 16"
            width="12"
            height="12"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="8" cy="9" r="5" />
            <path d="M8 6.5V9l1.6 1.6M6 1h4M8 1v2" />
          </svg>
          <span class="sleep-chip-time">{formatSleepRemaining(sleepTimer.remainingMs)}</span>
        </button>
      {/if}
      {#if !multiView}
        <button
          type="button"
          class="layout-toggle"
          onclick={toggleStacked}
          aria-label={stacked ? t('tb_switchSideBySide') : t('tb_stackChat')}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            {#if stacked}
              <rect x="2" y="2" width="6" height="12" rx="1" fill="currentColor" />
              <rect x="9" y="2" width="5" height="12" rx="1" fill="currentColor" opacity="0.4" />
            {:else}
              <rect x="2" y="2" width="12" height="6" rx="1" fill="currentColor" />
              <rect x="2" y="9" width="12" height="5" rx="1" fill="currentColor" opacity="0.4" />
            {/if}
          </svg>
        </button>
      {/if}
      <button
        type="button"
        class="layout-toggle"
        class:layout-toggle--active={multiView}
        onclick={toggleMultiView}
        aria-label={multiView ? t('mv_exitMultiView') : t('mv_multiView')}
        aria-pressed={multiView}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" fill="currentColor" />
          <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" fill="currentColor" />
          <rect x="1.5" y="9" width="5.5" height="5.5" rx="1" fill="currentColor" />
          <rect x="9" y="9" width="5.5" height="5.5" rx="1" fill="currentColor" />
        </svg>
      </button>
      <Settings onarmsleep={armSleep} onoverlay={(v) => (settingsOverlayOpen = v)} helpOpen={shortcutsHelpOpen} />
      <div class="win-controls">
        <button type="button" class="win-btn" onclick={winMinimize} aria-label={t('tb_minimize')}>
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <rect x="3" y="7.4" width="10" height="1.6" rx="0.8" fill="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          class="win-btn"
          onclick={winToggleMaximize}
          aria-label={isMaximized ? t('tb_restore') : t('tb_maximize')}
        >
          {#if isMaximized}
            <svg
              viewBox="0 0 16 16"
              width="12"
              height="12"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
            >
              <rect x="5.5" y="2.5" width="8" height="8" rx="1.2" />
              <rect x="2.5" y="5.5" width="8" height="8" rx="1.2" fill="var(--bg-panel)" />
              <rect x="2.5" y="5.5" width="8" height="8" rx="1.2" />
            </svg>
          {:else}
            <svg
              viewBox="0 0 16 16"
              width="12"
              height="12"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
            >
              <rect x="3" y="3" width="10" height="10" rx="1.5" />
            </svg>
          {/if}
        </button>
        <button type="button" class="win-btn win-btn--close" onclick={winClose} aria-label={t('tb_closeWin')}>
          <svg
            viewBox="0 0 16 16"
            width="12"
            height="12"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          >
            <path d="M4 4 L12 12 M12 4 L4 12" />
          </svg>
        </button>
      </div>
    </div>
  </header>

  <UpdateBanner />
  <WelcomeOverlay />

  {#if emoteStatus === 'loading'}
    <div class="banner">{t('chat_loadingEmotes')}</div>
  {:else if emoteStatus === 'error'}
    <div class="banner banner--error">{t('chat_emotesFailed')}</div>
  {/if}

  <div class="body">
    {#if !settings.theaterMode && effectiveSidebarMode !== 'hidden'}
      <Sidebar
        currentChannel={channelJoined}
        onselect={openChannel}
        iconsOnly={effectiveSidebarMode === 'icons'}
        {zoomK}
      />
    {/if}
    {#if multiView}
      <MultiView
        {isWindows}
        {chatSize}
        {mpvAvailable}
        {zoomK}
        onAuthorityVideo={(el) => {
          authorityTileVideo = el
        }}
        onAuthorityBackend={(b) => {
          authorityTileBackend = b
        }}
        onAuthorityControls={(h) => {
          authorityTileControls = h
        }}
        onAuthorityEngine={(id) => {
          authorityTileEngine = id
        }}
      />
    {:else}
      <div class="main" class:main--stacked={stacked} bind:this={mainEl}>
        <div class="video-pane">
          <div class="video-scroll" bind:this={videoScrollEl}>
            <div class="player-stage">
              <!-- The controls bar overlays the video on BOTH engines: on
                   the native engine it paints over the aperture hole as
                   ordinary DOM (the page sits above the surface), driven by
                   the same VideoBackend abstraction as the hls path. -->
              {#snippet controlsBar()}
                <PlayerControls
                  video={videoEl}
                  backend={videoBackend}
                  visible={playerActive && (playerStatus === 'playing' || playerStatus === 'paused')}
                  {quality}
                  qualities={menuQualities}
                  showEngineBadge={nativeVideoActive}
                  aspect={videoAspect}
                  onqualitychange={(q) => void changeQuality(q)}
                  onmpv={externalPlayerSupported ? onMpvClick : undefined}
                  onstop={onStopClick}
                  onplayintent={(p) => {
                    playbackSession.userPaused = !p
                  }}
                  oncontrolsvisible={(v) => {
                    controlsVisible = v
                  }}
                  {activeStatus}
                  platform={ring}
                  {isFullscreen}
                  ontogglefullscreen={toggleVideoFullscreen}
                  live={playback.kind === 'live'}
                  chapters={vodCtl.chapters}
                  mutedSpans={vodCtl.mutedSpans}
                  storyboard={vodCtl.storyboard}
                />
              {/snippet}
              {#snippet playbackBanner(title: string)}
                <div class="playback-banner">
                  <button type="button" class="playback-back" onclick={backToLive}>{t('backToLive')}</button>
                  <span class="playback-title">{title}</span>
                </div>
              {/snippet}
              {#snippet resumeBar()}
                <div class="resume-bar" role="status">
                  <span class="resume-bar-text"
                    >{t('player_resumedFrom', { time: formatVodTime(vodCtl.resumeBar!.position) })}</span
                  >
                  <button type="button" class="resume-bar-btn" onclick={() => vodCtl.restart(currentVodId())}
                    >{t('player_restart')}</button
                  >
                  <button
                    type="button"
                    class="resume-bar-close"
                    onclick={() => vodCtl.dismissResumeBar()}
                    aria-label={t('player_dismissResume')}>×</button
                  >
                </div>
              {/snippet}
              <div
                class="player-fold"
                class:player-fold--framed={playerFramed}
                style={stageFillStyle}
                bind:this={playerFoldEl}
              >
                <BarLayer part="stage" />
                {#if playerFrameRect}
                  <div class="tf-layer">
                    <ThemeFrame
                      {...playerFrameRect}
                      state={frameStateFor(playerStatus)}
                      channel={channelJoined}
                      backend={videoBackend}
                    />
                  </div>
                {/if}
                <!-- The .player section is the video BOX (a 16:9-aspected
                     flex item that goes wider than 16:9 when height binds).
                     The --video-* custom properties on it carry the fitted
                     content rect so every overlay can align to the video
                     picture; in native mode the mpv surface tracks that
                     same content rect (see the geometry section). -->
                <section
                  class="player"
                  class:player--active={playerActive}
                  style={videoRectStyle}
                  bind:this={playerVideoEl}
                >
                  {#if playerActive}
                    <video bind:this={videoEl} class="video" autoplay muted playsinline></video>
                    <!-- The controls bar rides the anchor <video> element on
                         BOTH engines: it is the shared input surface (hover,
                         wheel, click) and — invisible in native mode — the
                         element the backend abstracts behind when mpv owns
                         playback. -->
                    {@render controlsBar()}
                    {#if showPlayerOverlay}
                      <div class="player-overlay" class:player-overlay--error={playerStatus === 'error'}>
                        {#if isPlayerBusy}
                          <div class="spinner" aria-hidden="true"></div>
                          <p class="overlay-text">{playerLabel(playerStatus)}</p>
                        {:else if playerStatus === 'offline'}
                          <p class="overlay-title">{playerLabel('offline')}</p>
                          <p class="overlay-sub">{t('player_waitingLive')}</p>
                        {:else if playerStatus === 'error'}
                          <p class="overlay-title">{playerLabel('error')}</p>
                          <p class="overlay-sub">{playerError}</p>
                        {/if}
                      </div>
                    {:else if playerStatus === 'idle' && pipController.isOpen}
                      <div class="player-overlay">
                        <p class="overlay-title">{t('player_pipActive')}</p>
                        <p class="overlay-sub">{t('player_pipActiveSub')}</p>
                      </div>
                    {:else if playerStatus === 'idle'}
                      <div class="player-overlay">
                        <p class="overlay-title">{t('player_streamStopped')}</p>
                        <button type="button" class="overlay-action" onclick={resumeStream}
                          >{t('player_resumeStream')}</button
                        >
                      </div>
                    {/if}
                    {#if playback.kind !== 'live' && activeStatus.state === 'live' && (playerStatus !== 'playing' || controlsVisible)}
                      <!-- Must be a .player descendant, not a stage-level
                         sibling: the control bar's immediate hide rides
                         .player's pointerleave, so a banner outside it
                         would unmount under the cursor the moment the
                         pointer crossed onto it — and the --video-* vars
                         its geometry reads resolve only here. -->
                      {@render playbackBanner(playback.title)}
                    {/if}
                    {#if vodCtl.resumeBar}
                      {@render resumeBar()}
                    {/if}
                  {:else}
                    <StartStage onselect={openChannel} onbrowse={() => (browseOpen = true)} />
                  {/if}
                </section>
              </div>
              {#if !settings.theaterMode}
                <div class="stream-info edge-host">
                  <BarLayer part="status" />
                  <BarEdge bar="status" />
                  {#snippet platformLabel()}
                    {#if platform}
                      <span class="platform-tag" data-platform-color={platform}>{PLATFORM_NAMES[platform]}</span>
                    {/if}
                  {/snippet}
                  {#if playback.kind === 'vod' || playback.kind === 'clip'}
                    <div class="stream-info-row stream-info-row--main">
                      {#if (activeStatus.state === 'live' || activeStatus.state === 'offline') && activeStatus.avatarUrl}
                        {@const collab = activeCollab}
                        <span class="stream-info-avatar-wrap">
                          <img class="stream-info-avatar" data-platform={ring} src={activeStatus.avatarUrl} alt="" />
                          {#if collab}
                            <span class="stream-info-avatar-collab" aria-hidden="true">
                              {#if collab.avatar}
                                <img src={collab.avatar} alt="" loading="lazy" />
                              {:else}
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path
                                    d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"
                                    fill="currentColor"
                                  />
                                </svg>
                              {/if}
                            </span>
                          {/if}
                        </span>
                      {/if}
                      <span class="stream-info-badge"
                        >{playback.kind === 'vod' ? t('vod_pastBroadcast') : t('vod_clip')}</span
                      >
                      <span class="stream-info-title">{playback.title}</span>
                    </div>
                    <div class="stream-info-row stream-info-row--meta">
                      {@render platformLabel()}
                      {#if playback.game}<span class="stream-info-game">{playback.game}</span>{/if}
                      {#if playback.game && (playback.viewCount > 0 || playback.createdAt)}<span class="stream-info-dot"
                          >·</span
                        >{/if}
                      {#if playback.viewCount > 0}<span class="stream-info-viewers"
                          >{formatCompact(playback.viewCount)} {t('views')}</span
                        >{/if}
                      {#if playback.createdAt && playback.viewCount > 0}<span class="stream-info-dot">·</span>{/if}
                      {#if playback.createdAt}<span class="stream-info-age">{formatAge(playback.createdAt)}</span>{/if}
                    </div>
                  {:else if activeStatus.state === 'live'}
                    <div class="stream-info-row stream-info-row--main">
                      {#if activeStatus.avatarUrl}
                        {@const collab = activeCollab}
                        <span class="stream-info-avatar-wrap">
                          <img class="stream-info-avatar" data-platform={ring} src={activeStatus.avatarUrl} alt="" />
                          {#if collab}
                            <span class="stream-info-avatar-collab" aria-hidden="true">
                              {#if collab.avatar}
                                <img src={collab.avatar} alt="" loading="lazy" />
                              {:else}
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path
                                    d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"
                                    fill="currentColor"
                                  />
                                </svg>
                              {/if}
                            </span>
                          {/if}
                        </span>
                      {/if}
                      <span class="stream-info-live"><span class="stream-info-live-dot"></span>{t('liveBadge')}</span>
                      <span class="stream-info-title">{activeStatus.title || t('live')}</span>
                    </div>
                    <div class="stream-info-row stream-info-row--meta">
                      {@render platformLabel()}
                      {#if activeStatus.game}<span class="stream-info-game">{activeStatus.game}</span>{/if}
                      <span class="stream-info-dot">·</span>
                      <span class="stream-info-viewers">{formatCompact(activeStatus.viewers)} {t('viewers')}</span>
                      {#if !collabSessionEnded && activeStatus.collabViewers != null}
                        <span class="stream-info-dot">·</span>
                        <span class="stream-info-collab-viewers"
                          >{formatCompact(activeStatus.collabViewers)} {t('si_collabViewers')}</span
                        >
                      {/if}
                      {#if activeUptime}
                        <span class="stream-info-dot">·</span>
                        <span class="stream-info-uptime">{t('si_uptime', { uptime: activeUptime })}</span>
                      {/if}
                      {#if activeStatus.followers != null}
                        <span class="stream-info-dot">·</span>
                        <span class="stream-info-followers"
                          >{formatCompact(activeStatus.followers)} {t('si_followers')}</span
                        >
                      {/if}
                    </div>
                  {:else if activeStatus.state === 'offline' && channelJoined}
                    <div class="stream-info-row stream-info-row--offline">
                      {#if activeStatus.avatarUrl}
                        <img
                          class="stream-info-avatar stream-info-avatar--offline"
                          data-platform={ring}
                          src={activeStatus.avatarUrl}
                          alt=""
                        />
                      {/if}
                      <span class="stream-info-offline">{t('offline')}</span>
                      <span class="stream-info-channel">{channelLabel(channelJoined)}</span>
                      {@render platformLabel()}
                    </div>
                  {:else if channelJoined}
                    <div class="stream-info-row stream-info-row--loading">
                      <span class="stream-info-channel">{channelLabel(channelJoined)}</span>
                      {@render platformLabel()}
                    </div>
                  {/if}
                  {#if channelJoined}
                    <div class="stream-info-actions">
                      <button
                        type="button"
                        class="notif-toggle favorite-toggle"
                        class:favorite-toggle--on={channelIsFavorite}
                        aria-pressed={channelIsFavorite}
                        onclick={toggleChannelFavorite}
                      >
                        <svg class="notif-toggle-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                          {#if channelIsFavorite}
                            <path
                              d="M8 13.5l-1.2-.95C3.4 9.55 1 7.4 1 4.7 1 2.55 2.74 1 5 1c1.34 0 2.62.6 3.5 1.62A4.62 4.62 0 0 1 11 1c2.26 0 4 1.55 4 3.7 0 2.7-2.4 4.85-5.8 7.85L8 13.5z"
                              fill="currentColor"
                            />
                          {:else}
                            <path
                              d="M8 13.5l-1.2-.95C3.4 9.55 1 7.4 1 4.7 1 2.55 2.74 1 5 1c1.34 0 2.62.6 3.5 1.62A4.62 4.62 0 0 1 11 1c2.26 0 4 1.55 4 3.7 0 2.7-2.4 4.85-5.8 7.85L8 13.5zM8 12.3l.45-.36C11.4 9.36 13.5 7.5 13.5 4.7 13.5 3.2 12.4 2.2 11 2.2c-1.06 0-2.06.55-2.65 1.45L8 4.3l-.35-.65C7.06 2.75 6.06 2.2 5 2.2 3.6 2.2 2.5 3.2 2.5 4.7c0 2.8 2.1 4.66 5.05 7.24l.45.36z"
                              fill="currentColor"
                            />
                          {/if}
                        </svg>
                        <span class="notif-toggle-label"
                          >{channelIsFavorite ? t('si_favorite') : t('si_addFavorite')}</span
                        >
                      </button>
                      {#if channelIsFavorite}
                        <!-- Go-live notifications fire from the favorites
                             batch (fireLiveNotification's only caller), so
                             the bell is meaningless — and misleading — for a
                             channel that is not favorited. -->
                        <button
                          type="button"
                          class="notif-toggle"
                          class:notif-toggle--on={channelNotifOn}
                          aria-pressed={channelNotifOn}
                          onclick={toggleChannelNotif}
                        >
                          <svg class="notif-toggle-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                            {#if channelNotifOn}
                              <path
                                d="M8 2a4 4 0 0 0-4 4v3.5L2.5 11h11L12 9.5V6a4 4 0 0 0-4-4zm0 12a1.5 1.5 0 0 0 1.5-1.5h-3A1.5 1.5 0 0 0 8 14z"
                                fill="currentColor"
                              />
                            {:else}
                              <path
                                d="M8 2a4 4 0 0 0-4 4v3.5L2.5 11h11L12 9.5V6a4 4 0 0 0-4-4zm0 12a1.5 1.5 0 0 0 1.5-1.5h-3A1.5 1.5 0 0 0 8 14zM3 3l10 10"
                                stroke="currentColor"
                                stroke-width="1.5"
                                fill="none"
                                stroke-linecap="round"
                              />
                            {/if}
                          </svg>
                          <span class="notif-toggle-label">{channelNotifOn ? t('si_notifyOn') : t('si_notifyOff')}</span
                          >
                        </button>
                      {/if}
                      {#if !stacked}
                        {#if sessionOthers.length > 0}
                          <button type="button" class="notif-toggle" onclick={openSessionInMultiView}>
                            <svg
                              class="notif-toggle-icon"
                              viewBox="0 0 16 16"
                              width="14"
                              height="14"
                              aria-hidden="true"
                            >
                              <path
                                d="M1 2a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2zm8 0a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V2zM1 10a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1v-3zm8 0a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-3z"
                                fill="currentColor"
                              />
                            </svg>
                            <span class="notif-toggle-label">{t('si_watchTogether')}</span>
                          </button>
                        {/if}
                        <button type="button" class="notif-toggle" onclick={scrollToContent}>
                          <svg class="notif-toggle-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                            <path
                              d="M2 2a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H2zm1 2h10v8H3V4zm3 1v6l4-3-4-3z"
                              fill="currentColor"
                            />
                          </svg>
                          <span class="notif-toggle-label">{t('si_videos')}</span>
                        </button>
                        <button type="button" class="notif-toggle" onclick={openChannelInfo}>
                          <svg class="notif-toggle-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                            <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5" />
                            <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
                            <rect x="7.1" y="6.9" width="1.8" height="4.4" rx="0.6" fill="currentColor" />
                          </svg>
                          <span class="notif-toggle-label">{t('si_info')}</span>
                        </button>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}
            </div>
            {#if !settings.theaterMode && !stacked && channelJoined}
              <div bind:this={contentRef}>
                <ChannelContent channel={channelJoined} onplayVod={playVod} onplayClip={playClip} />
              </div>
            {/if}
          </div>
        </div>

        {#if settings.chatVisible}
          <!-- Side-by-side only: in stacked mode the chat fills the space
               below the player (flex 1 1 0), so there is nothing for a drag
               to resize — the handle would silently rewrite the side-by-side
               width instead. -->
          {#if !stacked}
            <div
              class="chat-resizer"
              class:chat-resizer--dragging={isChatResizing}
              onpointerdown={onChatResizerPointerDown}
              onkeydown={onChatResizerKey}
              role="slider"
              aria-orientation="vertical"
              aria-label={t('chat_resizeChat')}
              aria-valuenow={chatSize}
              aria-valuemin={CHAT_SIZE_MIN}
              aria-valuemax={CHAT_SIZE_MAX}
              tabindex="0"
            ></div>
          {/if}
          <main class="chat edge-host" class:chat--hidden={!settings.chatVisible} style:--chat-size={`${chatSize}px`}>
            <BarLayer part="chat" />
            <BarEdge bar="chat" {stacked} />
            {#if activePin}
              <PinnedMessage
                pin={activePin}
                thirdParty={thirdPartyMap}
                onlink={openChatLink}
                ondismiss={(pinId) => pinnedChat.dismiss(pinId)}
              />
            {/if}
            <!-- The shared chat renderer (message loop, sticky-bottom discipline,
           errored-art tracking, jump pill) — the SAME component multi-view's
           chat pane uses. Entries carry the per-channel badge override. -->
            <ChatPane
              entries={chatEntries}
              placeholder={chatPlaceholder}
              onlink={openChatLink}
              resetKey={chatResetKey}
              onfollow={(f) => (chatFollowing = f)}
              liftJump={chatModesShown}
            />
            {#if channelJoined}
              <button
                type="button"
                class="float-pill chat-link"
                onclick={openChatPopout}
                title={t('chat_openOnSite', {
                  channel: channelLabel(channelJoined),
                  site: PLATFORM_NAMES[platformOf(channelJoined)],
                })}
                aria-label={t('chat_openOnSite', {
                  channel: channelLabel(channelJoined),
                  site: PLATFORM_NAMES[platformOf(channelJoined)],
                })}
              >
                <svg class="chat-link-icon" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                  <path
                    d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7zM19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7z"
                    fill="currentColor"
                  />
                </svg>
              </button>
            {/if}
            {#if chatModesShown}
              <!-- Chat-mode banner (Toggle B) pinned to the BOTTOM of the chat panel
             (shared component — see ChatModesPill.svelte). The tighter
             max-width keeps it clear of the open-on-Twitch pill that shares
             this row at the right edge. -->
              <ChatModesPill modes={chatModeKeys} label={t('chat_chatModes')} maxWidth="calc(100% - 90px)" />
            {/if}
          </main>
        {/if}
      </div>
    {/if}
  </div>
  {#if currentToast()}
    <div class="notif-toast" role="status" aria-live="polite">{currentToast()}</div>
  {/if}

  <!-- Global tooltip — driven by the `use:tooltip` action. Positioned with
       position: fixed so it escapes any overflow clipping. Because it lives
       in the zoomed tree, it scales with the app's UI zoom — unlike the
       browser-native `title` tooltips. Tooltip appears BELOW the hovered
       element (centered horizontally, 8px gap). The fav profile tooltips
       in Sidebar.svelte use a different (right-side) layout. -->
  {#if tooltipState.visible && tooltipState.rect}
    <div
      bind:this={tooltipEl}
      class="global-tooltip"
      role="tooltip"
      style:left="{tooltipPos.left}px"
      style:top="{tooltipPos.top}px"
    >
      {tooltipState.text}
    </div>
  {/if}

  <FocusBrackets {zoomK} />

  <!-- Hidden probe used to measure the zoom factor (see zoomK). Never visible. -->
  <div class="zoom-probe" bind:this={probeEl} aria-hidden="true"></div>
  <!-- Hidden probes that decide the viewport-unit zoom compensation (see the
       ui-zoom effect): 100vh vs a both-edges-anchored reference, measured
       under the live zoom. Never visible. -->
  <div class="vh-probe" bind:this={vhProbeEl} aria-hidden="true"></div>
  <div class="vh-ref" bind:this={vhRefEl} aria-hidden="true"></div>

  {#if aboutOpen}
    <AboutModal onclose={closeAbout} />
  {/if}

  {#if channelInfoOpen && channelJoined}
    <ChannelInfoModal login={channelJoined} onclose={closeChannelInfo} />
  {/if}

  {#if shortcutsHelpOpen}
    <ShortcutsHelp onclose={() => (shortcutsHelpOpen = false)} />
  {/if}

  {#if browseOpen}
    <BrowseView onselect={browseOpenChannel} onclose={() => (browseOpen = false)} />
  {/if}

  <!-- Borderless resize handles. The main window is decorations:false, so on
       Wayland it gets no server-side resize edges; these drive tao's
       interactive resize (mirrors PipWindow.svelte, with all 8 directions
       since the main window has no aspect lock). position:fixed + edge
       anchors are zoom-safe (0 and viewport edges are invariant). tauri's
       undecorated-resize handler works alongside these in every mode (the
       engine's GTK reparent no longer breaks it; see
       src-tauri/src/mpv/linux.rs): both paths are deliberate, so never
       remove the handles as redundant. -->
  <div class="rz rz-n" aria-hidden="true" onmousedown={() => startWinResize('North')}></div>
  <div class="rz rz-s" aria-hidden="true" onmousedown={() => startWinResize('South')}></div>
  <div class="rz rz-w" aria-hidden="true" onmousedown={() => startWinResize('West')}></div>
  <div class="rz rz-e" aria-hidden="true" onmousedown={() => startWinResize('East')}></div>
  <div class="rz rz-nw" aria-hidden="true" onmousedown={() => startWinResize('NorthWest')}></div>
  <div class="rz rz-ne" aria-hidden="true" onmousedown={() => startWinResize('NorthEast')}></div>
  <div class="rz rz-sw" aria-hidden="true" onmousedown={() => startWinResize('SouthWest')}></div>
  <div class="rz rz-se" aria-hidden="true" onmousedown={() => startWinResize('SouthEast')}></div>
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
    padding: 0;
    background: var(--bg-app);
    color: var(--text-primary);
    font-family:
      'Inter',
      system-ui,
      -apple-system,
      'Segoe UI',
      Roboto,
      sans-serif;
    font-size: 13px;
    line-height: 1.4;
    height: 100%;
    width: 100%;
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  :global(#app) {
    height: 100%;
    width: 100%;
    display: flex;
  }

  /* Native-engine mode: the html/body background is the DEEPEST page paint
     over the aperture — every hole would land on it no matter what the
     subtree does. The class is toggled on documentElement (same signal as
     the .app--native-video root class); the app-wide backdrop repaints this
     exact token around every hole, so the canvas itself goes transparent. */
  :global(html.ks-native-video),
  :global(html.ks-native-video body) {
    background: transparent;
  }

  :global(::-webkit-scrollbar) {
    width: 8px;
    height: 8px;
  }

  :global(::-webkit-scrollbar-track) {
    background: transparent;
  }

  :global(::-webkit-scrollbar-thumb) {
    background: var(--bg-hover);
    border-radius: 4px;
  }

  :global(::-webkit-scrollbar-thumb:hover) {
    background: var(--track);
  }

  .app {
    display: flex;
    flex-direction: column;
    width: 100%;
    /* Engines that do not rescale viewport units with documentElement zoom
       (WKWebView always; WebKitGTK from 2.54 on) render a bare 100dvh at
       `zoom ×` the window height and overflow (band above the video, chat
       past the bottom). Dividing by --ui-zoom cancels the zoom there; the
       variable carries the measured zoom divisor exactly on those engines
       and 1 everywhere else (see the ui-zoom effect + lib/ui-zoom.ts). */
    height: calc(100vh / var(--ui-zoom, 1));
    height: calc(100dvh / var(--ui-zoom, 1));
    background: var(--bg-app);
    overflow: hidden;
  }

  .bar {
    display: grid;
    /* Symmetric 1fr tracks flank the center: the middle track sits at the
       bar's true horizontal center regardless of how wide the left/right
       button groups are. The middle track is shrinkable (min 0) and caps at
       23.333% / 336px, so on a narrow window the input shrinks to make room
       for the buttons instead of sliding under them. */
    grid-template-columns: 1fr minmax(0, 23.333%) 1fr;
    gap: 16px;
    /* Now doubles as the title bar (borderless window): tighter vertical
       padding keeps it narrow, like a native headerbar. */
    padding: 4px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--bg-panel);
    align-items: center;
    flex: 0 0 auto;
    user-select: none;
  }

  .bar-left,
  .bar-right {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  /* Pin each side to its track and hug the outer edge so the symmetric
     1fr flanking tracks keep the center track optically centered. */
  .bar-left {
    grid-column: 1;
    justify-self: start;
  }
  .bar-right {
    grid-column: 3;
    justify-self: end;
  }

  /* Window controls (minimize / maximize-restore / close) for the borderless
     title bar. Themed via the app's CSS tokens; close uses the conventional
     red on hover. */
  .win-controls {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: 4px;
  }
  .win-btn {
    flex: 0 0 auto;
    width: 30px;
    height: 26px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    transition:
      background 120ms ease,
      color 120ms ease;
  }
  .win-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .win-btn--close:hover {
    background: #e81123;
    color: #fff;
  }

  /* Borderless resize handles. z-index sits above normal content but below
     the about modal (1000/1001) so the modal properly blocks edge-resizing;
     the edges reserve only the outermost ~5px (11px corners), matching how
     native windows behave. Edge-anchored fixed positioning is zoom-safe
     (0 and viewport edges are invariant under CSS zoom). */
  .rz {
    position: fixed;
    z-index: 900;
  }
  .rz-n {
    top: 0;
    left: 10px;
    right: 10px;
    height: 5px;
    cursor: ns-resize;
  }
  .rz-s {
    bottom: 0;
    left: 10px;
    right: 10px;
    height: 5px;
    cursor: ns-resize;
  }
  .rz-w {
    top: 10px;
    bottom: 10px;
    left: 0;
    width: 5px;
    cursor: ew-resize;
  }
  .rz-e {
    top: 10px;
    bottom: 10px;
    right: 0;
    width: 5px;
    cursor: ew-resize;
  }
  .rz-nw {
    top: 0;
    left: 0;
    width: 11px;
    height: 11px;
    cursor: nwse-resize;
  }
  .rz-ne {
    top: 0;
    right: 0;
    width: 11px;
    height: 11px;
    cursor: nesw-resize;
  }
  .rz-sw {
    bottom: 0;
    left: 0;
    width: 11px;
    height: 11px;
    cursor: nesw-resize;
  }
  .rz-se {
    bottom: 0;
    right: 0;
    width: 11px;
    height: 11px;
    cursor: nwse-resize;
  }

  .bar-center {
    display: flex;
    justify-content: center;
    min-width: 0;
  }

  .sidebar-toggle {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition:
      background 150ms,
      color 150ms;
  }

  .sidebar-toggle:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  /* Plain-text "Browse" button — sits right of the sidebar toggle. Matches the
     surrounding title-bar buttons (transparent, themed, hover lifts) but shows a
     word instead of an icon. The negative margin pulls it 6px closer to the
     toggle (box gap 8→2px): the toggle's 14px icon sits ~8px inside its 30px
     box, so at the plain 8px gap the visible text read ~26px from the icon ink
     while the logo→icon ink gap is ~16px. At a 2px box gap + 6px symmetric
     padding both visual gaps are ~16px and the text stays centered in the
     button (and its hover pill). */
  .browse-btn {
    flex: 0 0 auto;
    height: 30px;
    padding: 0 6px;
    margin-left: -6px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    line-height: 1;
    transition:
      background 150ms,
      color 150ms;
  }

  .browse-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .layout-toggle {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    padding: 0;
    margin-right: 4px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition:
      background 150ms,
      color 150ms;
  }

  .layout-toggle:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .layout-toggle--active {
    color: var(--accent);
    background: var(--bg-hover-faint);
  }

  /* Sleep-timer countdown chip — shown in the top bar only while a timer is
     armed. Clicking cancels (quick explicit cancel); the countdown itself is
     the "visible while armed" requirement. */
  .sleep-chip {
    flex: 0 0 auto;
    height: 26px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 13px;
    background: var(--bg-hover);
    color: var(--accent);
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 4px;
    transition:
      background 150ms,
      border-color 150ms,
      color 150ms;
  }

  .sleep-chip:hover {
    border-color: var(--accent);
    color: var(--text-primary);
  }

  .sleep-chip-time {
    line-height: 1;
  }

  .logo-btn {
    flex: 0 0 auto;
    padding: 0;
    border: none;
    cursor: pointer;
    transition: filter 150ms;
  }
  .logo-btn:hover {
    filter: brightness(1.15);
  }
  .logo-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .logo {
    flex: 0 0 auto;
    width: 34px;
    height: 34px;
    border-radius: 6px;
    background: linear-gradient(135deg, var(--accent), var(--accent-hover));
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }

  .logo img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    padding: 4px;
    box-sizing: border-box;
  }

  .banner {
    padding: 6px 10px;
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 13px;
    border-bottom: 1px solid var(--border);
  }

  .banner--error {
    color: var(--live);
  }

  .body {
    flex: 1;
    display: flex;
    flex-direction: row;
    min-height: 0;
    overflow: hidden;
  }

  .main {
    flex: 1;
    display: flex;
    flex-direction: row;
    min-height: 0;
    overflow: hidden;
  }

  .video-pane {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    /* justify-content: center moved to .player-stage (the scroll container
       must not vertically center — it scrolls). */
    background: var(--bg-app);
    overflow: hidden;
  }

  /* Scroll container that reveals the channel-content sections below the
     player-stage fold. The scrollbar is HIDDEN (zero width) so reserving a
     gutter can never reflow the player horizontally — the default view at
     scroll 0 stays pixel-identical whether or not sections exist. Sections are
     reached by wheel/touch scroll. In stacked/theater mode no sections render,
     so there is nothing to scroll. */
  .video-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: none;
  }
  .video-scroll::-webkit-scrollbar {
    width: 0;
    height: 0;
    display: none;
  }

  /* Holds one "fold" of the scroll area: the video (vertically centered in
     the space left above the status bar) plus the status bar itself, and
     fills exactly one viewport height (height: 100%, definite — NOT
     min-height) so two things hold: (a) the channel-content sections begin
     precisely below the fold, and (b) the player's max-height:100% resolves
     against a definite containing block so flex-shrink can keep the player
     inside the scroll viewport. The status bar is the stage's bottom child,
     so it pins to the window bottom at scroll 0 (no empty band below it when
     the 16:9 player leaves vertical space free) AND scrolls up together
     with the video when the fold is scrolled away. */
  .player-stage {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  /* The video area: everything above the status bar. Centers the player the
     way the whole stage used to, so the player's placement is unchanged for
     any window shape; the status bar below it takes the remaining height. */
  .player-fold {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }

  /* "Back to live" banner shown over the player while a VOD/clip is playing.
     Anchored to the VIDEO content rect (the --video-* vars from the shared
     fit), not the player box, so it hugs the picture when the box goes wider
     than 16:9. */
  .playback-banner {
    position: absolute;
    top: calc(var(--video-top, 0%) + 8px);
    left: calc(var(--video-left, 0%) + 8px);
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(var(--video-width, 100%) - 16px);
    padding: 4px 8px 4px 4px;
    background: rgba(0, 0, 0, 0.7);
    border-radius: 5px;
    color: #fff;
    font-size: 12px;
    /* Short mount fade for when mouse activity brings the banner back. */
    animation: playback-banner-in 150ms ease;
  }
  @keyframes playback-banner-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  .playback-back {
    flex: 0 0 auto;
    border: none;
    border-radius: 4px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 12px;
    font-weight: 600;
    padding: 4px 8px;
    cursor: pointer;
  }
  .playback-back:hover {
    filter: brightness(1.1);
  }
  .playback-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .player {
    position: relative;
    flex: 0 1 auto;
    min-height: 0;
    width: 100%;
    max-height: 100%;
    background: var(--bg-app);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    aspect-ratio: 16 / 9;
  }

  .video {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: var(--bg-app);
    display: block;
  }

  /* Native window fullscreen (Tauri setFullscreen) fills the whole OS
     window, which by default would show the title bar + sidebar + chat
     scaled up. To get video-only fullscreen we lift just .player out of the
     layout to cover the viewport: it carries the <video>, the controls and
     the error/spinner overlay, so those remain interactive while the rest
     of the app sits behind it. position:fixed inset:0 is safe under
     documentElement.zoom (all insets are 0, so there's no engine-specific
     left/top rescaling to disagree on, and no vh/vw to divide). The video's
     object-fit:contain letterboxes inside the filled area; #000 gives the
     cinema letterbox bars. aspect-ratio/flex/max-height are reset so the
     player can adopt any shape instead of the normal 16:9 flex item. */
  .app--fullscreen .player {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 9000;
    flex: none;
    aspect-ratio: auto;
    max-height: none;
    background: #000;
  }
  /* The letterbox bars themselves are painted by the <video> element (it
     fills the player box; object-fit: contain letterboxes INSIDE it), so
     fullscreen must override its themed background too — the cinema bars
     stay #000 on purpose, unlike the themed side bars of the normal
     layout. The controls/banner still track the video edges via the
     --video-* vars, which re-fit for the fullscreen box automatically. */
  .app--fullscreen .video {
    background: #000;
  }

  /* Native video engine (mpv-embed builds): the native surfaces sit BELOW
     the webview (see src-tauri/src/mpv/linux.rs and win32.rs), which itself has an
     alpha-0 backing layer — the page is opaque everywhere except the
     APERTURE holes the backdrop carves around the video rects
     (lib/native-aperture.svelte.ts). Every ancestor that painted a
     background over the player area goes transparent in this mode; the
     backdrop panels reproduce those exact pixels (same tokens) around the
     hole. The <video> stays mounted as the invisible, hit-testable anchor
     the pointer handlers ride on. The controls, banners and every overlay
     are the SAME DOM as the hls path — they paint over the hole. The
     page's loading/error overlays render uncovered because the aperture
     opens only once the first frame presented. In fullscreen the app
     chrome (title bar, sidebar, chat, status bar) is hidden entirely —
     see the .app--fullscreen.app--native-video rules below. */
  .app--native-video .video {
    opacity: 0;
  }
  .app.app--native-video,
  .app--native-video .video-pane,
  .app--native-video .player {
    background: transparent;
  }
  /* The backdrop: lowest paint order in the page (negative z-index under
     the root stacking context — .app must never create one), the only
     thing allowed to paint behind a hole. Its panels carry the themed app
     background; fullscreen switches them to the hls path's deliberate #000
     cinema bars. */
  .native-backdrop {
    position: fixed;
    inset: 0;
    z-index: -2147483647;
    overflow: hidden;
    pointer-events: none;
    contain: strict;
  }
  .native-backdrop-rect {
    position: absolute;
    background: var(--bg-app);
  }
  .app--fullscreen .native-backdrop-rect {
    background: #000;
  }

  /* Gradient and animated themes (theme-fx.css): the chrome turns
     see-through over the theme backdrop and the content areas (video pane,
     letterbox) add no fill of their own, on both engines, except the
     animated themes' --stage-fill below. Fullscreen keeps its
     #000 cinema bars, and the backdrop hides there: the player covers the
     window, so it would only animate unseen. The body's own background
     paints AFTER negative-z-index layers (it is an in-flow block of the
     root stacking context), so it would cover the backdrop entirely; the
     html canvas keeps --bg-app underneath as the floor. */
  :global(:root[data-gradient] body),
  :global(:root[data-gradient]) .app,
  :global(:root[data-gradient]) .video-pane,
  :global(:root[data-gradient]) .app:not(.app--fullscreen) .player,
  :global(:root[data-gradient]) .app:not(.app--fullscreen) .video {
    background: transparent;
  }
  :global(:root[data-gradient]) .bar {
    background: var(--bar-image), var(--glass-panel);
  }
  :global(:root[data-gradient]) .stream-info {
    background: var(--glass-app);
  }
  :global(:root[data-gradient]) .chat {
    background: var(--panel-image), var(--glass-panel);
  }
  /* Animated themes tint the space around the video like the chat
     (--stage-fill). A pseudo-element, because in native mode its clip cuts
     the video's hole and must not clip the player with it. */
  :global(:root[data-motion]) .player-fold {
    position: relative;
  }
  /* The room for the frame (theme-frames.css). Margins on the player, not
     padding on the fold: WebKit derives the player's height from the fold's
     outer width, so inside padding its box would grow past the picture. */
  :global(:root[data-frame-art]) .player-fold--framed {
    position: relative;
  }
  :global(:root[data-frame-art]) .player-fold--framed .player {
    width: calc(100% - 2 * var(--tf-room));
    max-height: calc(100% - 2 * var(--tf-room));
    margin: auto;
  }
  /* The frame sits on the picture, so what stands in for it stays inside. */
  :global(:root[data-frame-art]) .player-fold--framed .player-overlay {
    inset: var(--video-top, 0%) var(--video-right, 0%) var(--video-bottom, 0%) var(--video-left, 0%);
  }
  :global(:root[data-frame-art]) .main--stacked .player-fold--framed .player {
    max-height: calc(min(70vh, calc(100vw * 9 / 16)) / var(--ui-zoom, 1));
    margin: var(--tf-room);
  }
  :global(:root[data-motion]) .player-fold::before {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: var(--stage-fill);
    clip-path: var(--stage-fill-clip, none);
  }
  /* Stacked layout with the chat off (unmounted): the pane is only as tall as
     the player, and nothing else fills the space below it. Plain glass, as
     the glow has run out above. */
  :global(:root[data-motion]) .main--stacked:not(:has(> .chat))::after {
    content: '';
    flex: 1 1 0;
    background: var(--glass-panel);
  }
  :global(:root[data-gradient]) .playback-back {
    background: var(--fx-button);
    animation: var(--fx-button-motion, none);
  }
  :global(:root[data-gradient]) .stream-info-badge {
    background: var(--accent-fill);
  }
  :global(:root[data-motion]) .stream-info-live {
    position: relative;
  }
  :global(:root[data-motion]) .stream-info-live::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: 0 0 10px 2px color-mix(in srgb, var(--live) 70%, transparent);
    opacity: 0;
    pointer-events: none;
    animation: var(--fx-live-pulse);
  }
  .app--fullscreen :global(.theme-backdrop) {
    display: none;
  }

  /* Native fullscreen: the chrome is hidden, only the player subtree and
     the backdrop may paint. In hls fullscreen the z-index 9000 player
     covers the whole app (everything else tops out at 1001); in native
     mode the player box itself is transparent — the video shows through
     the aperture hole — and the backdrop sits at the BOTTOM of the paint
     order, so the opaque title bar, sidebar, chat and status bar would
     paint straight over the video. visibility (not display) so layout
     and every getBoundingClientRect measurement (zoom probe, player box,
     surface rect) stay unchanged; the player subtree stays interactive
     and the backdrop re-shows the fullscreen #000 cinema bars. */
  .app--fullscreen.app--native-video {
    visibility: hidden;
  }
  .app--fullscreen.app--native-video .player,
  .app--fullscreen.app--native-video .native-backdrop {
    visibility: visible;
  }

  /* Status bar: the bottom flex child of .player-stage (NOT of .video-pane),
     so at scroll 0 it pins to the bottom of the app window — no empty band
     below it when the 16:9 player leaves vertical space free — while
     scrolling the fold carries it up together with the video. Wheel events
     bubble to .video-scroll naturally (the bar lives inside it again), so no
     manual forwarding is needed. */
  .stream-info {
    flex: 0 0 auto;
    padding: 10px 16px;
    background: var(--bg-app);
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    overflow: hidden;
  }

  .stream-info-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .stream-info-row--main {
    gap: 10px;
  }

  .stream-info-avatar-wrap {
    position: relative;
    flex: 0 0 auto;
  }

  .stream-info-avatar {
    flex: 0 0 auto;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    object-fit: cover;
    display: block;
  }

  /* Stacked mini badge for Stream Together / costream sessions — a small
     circle of one co-streamer's avatar (or a generic people glyph when the
     roster isn't exposed) overlapping the channel avatar's bottom-right,
     twitch.tv-style. */
  .stream-info-avatar-collab {
    position: absolute;
    right: -3px;
    bottom: -2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    overflow: hidden;
    border: 2px solid var(--bg-app);
    background: var(--bg-app);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .stream-info-avatar-collab img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .stream-info-avatar-collab svg {
    width: 10px;
    height: 10px;
    display: block;
  }

  .stream-info-avatar--offline {
    opacity: 0.5;
    filter: grayscale(0.6);
  }

  .stream-info-row--meta {
    font-size: 12px;
    color: var(--text-secondary);
    gap: 6px;
    flex-wrap: wrap;
  }

  .stream-info-live {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px;
    background: var(--live);
    color: var(--on-live);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.05em;
    border-radius: 3px;
  }

  .stream-info-live-dot {
    width: 6px;
    height: 6px;
    background: var(--on-live);
    border-radius: 50%;
  }

  /* On-demand (VOD / clip) badge for the status row — same shape as the LIVE
     badge but neutral (no pulsing dot, accent-tinted). */
  .stream-info-badge {
    flex: 0 0 auto;
    padding: 1px 6px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.05em;
    border-radius: 3px;
  }

  .stream-info-title {
    flex: 1 1 auto;
    min-width: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stream-info-game {
    color: var(--text-secondary);
  }

  .stream-info-viewers {
    color: var(--text-secondary);
  }

  .stream-info-uptime {
    color: var(--text-secondary);
  }

  .stream-info-collab-viewers {
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .stream-info-followers {
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .stream-info-dot {
    color: var(--text-dim);
  }

  .stream-info-offline {
    flex: 0 0 auto;
    padding: 1px 6px;
    background: var(--track);
    color: var(--text-secondary);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.05em;
    border-radius: 3px;
  }

  .stream-info-channel {
    color: var(--text-primary);
    font-size: 13px;
    font-weight: 600;
  }

  .stream-info-row--loading .stream-info-channel {
    color: var(--text-secondary);
  }

  .stream-info-actions {
    display: flex;
    justify-content: flex-start;
    align-items: center;
    gap: 6px;
    padding-top: 2px;
    flex-wrap: wrap;
  }

  .notif-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms,
      border-color 150ms;
  }

  .notif-toggle:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
    border-color: var(--track-hover);
  }

  .notif-toggle--on,
  .favorite-toggle--on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }

  .notif-toggle--on:hover,
  .favorite-toggle--on:hover {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
    color: var(--on-accent);
  }

  .notif-toggle-icon {
    flex: 0 0 auto;
  }

  .notif-toggle-label {
    font-variant-numeric: tabular-nums;
  }

  .notif-toast {
    position: fixed;
    left: 50%;
    bottom: 20px;
    transform: translateX(-50%);
    padding: 8px 14px;
    background: var(--bg-overlay-strong);
    color: var(--text-primary);
    border: 1px solid var(--border);
    border-radius: 6px;
    font-size: 12px;
    z-index: 60;
    box-shadow: var(--shadow-menu);
    pointer-events: none;
    animation: notif-toast-in 150ms ease-out;
  }

  @keyframes notif-toast-in {
    from {
      opacity: 0;
      transform: translate(-50%, 8px);
    }
    to {
      opacity: 1;
      transform: translate(-50%, 0);
    }
  }

  /* Global tooltip — driven by `use:tooltip` action (src/lib/tooltip.ts).
     Uses position: fixed so it escapes any overflow clipping. Lives in
     the zoomed tree, so it scales with the app's UI zoom — unlike the
     browser-native `title` tooltips. Appears BELOW the hovered element
     (centered horizontally with translateX(-50%)). */
  .global-tooltip {
    position: fixed;
    z-index: 100;
    max-width: 320px;
    padding: 6px 10px;
    background: var(--bg-overlay-strong);
    color: var(--text-primary);
    border: 1px solid var(--border);
    border-radius: 4px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
    font-size: 12px;
    font-weight: 500;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
    transform: translateX(-50%);
    animation: global-tooltip-in 120ms ease-out;
  }
  @keyframes global-tooltip-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  /* Hidden probe that measures how position:fixed left/top map to visual
     pixels under the current UI-scale zoom (see zoomK). Never painted. */
  .zoom-probe {
    position: fixed;
    left: 100px;
    top: 0;
    width: 0;
    height: 0;
    pointer-events: none;
    visibility: hidden;
  }

  /* Hidden probes for the viewport-unit compensation decision (see the
     ui-zoom effect): .vh-probe is sized by 100vh while .vh-ref anchors to
     both viewport edges, so on an engine that does not rescale viewport
     units with documentElement zoom the probe's height measures `zoom ×`
     the ref's. Never painted. */
  .vh-probe,
  .vh-ref {
    position: fixed;
    top: 0;
    left: 0;
    width: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .vh-probe {
    height: 100vh;
  }

  .vh-ref {
    bottom: 0;
  }

  .player-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: var(--bg-overlay);
    color: var(--text-primary);
    text-align: center;
    padding: 20px;
  }

  .player-overlay--error {
    background: var(--bg-overlay-strong);
  }

  /* VOD resume notice — non-modal, sits over the lower-left of the VIDEO for a
     few seconds after auto-resuming (video-relative via the --video-* vars,
     so it tracks the picture inside the box). One-action "Restart" revert. */
  .resume-bar {
    position: absolute;
    left: calc(var(--video-left, 0%) + 10px);
    bottom: calc(var(--video-bottom, 0%) + 56px);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 6px 12px;
    border-radius: 6px;
    background: var(--bg-overlay-strong);
    border: 1px solid var(--border);
    color: var(--text-primary);
    font-size: 12px;
    box-shadow: var(--shadow-menu);
    z-index: 20;
    max-width: calc(var(--video-width, 100%) - 20px);
  }

  .resume-bar-text {
    font-variant-numeric: tabular-nums;
  }

  .resume-bar-btn {
    flex: 0 0 auto;
    padding: 3px 10px;
    border: 1px solid var(--accent);
    border-radius: 4px;
    background: transparent;
    color: var(--accent);
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms;
  }

  .resume-bar-btn:hover {
    background: var(--accent);
    color: var(--on-accent);
  }

  .resume-bar-close {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 3px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms;
  }

  .resume-bar-close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .overlay-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
  }

  .overlay-sub {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary);
    max-width: 90%;
    word-break: break-word;
  }

  .overlay-text {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary);
  }

  .overlay-action {
    margin-top: 4px;
    padding: 7px 16px;
    border: 1px solid var(--accent);
    border-radius: 6px;
    background: transparent;
    color: var(--accent);
    font-size: 13px;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms;
  }

  .overlay-action:hover {
    background: var(--accent);
    color: var(--on-accent);
  }

  .spinner {
    width: 32px;
    height: 32px;
    border: 3px solid var(--track);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .chat {
    flex: 0 1 var(--chat-size, 300px);
    width: var(--chat-size, 300px);
    min-width: 200px;
    max-width: 1500px;
    height: 100%;
    background: var(--bg-panel);
    border-left: 1px solid var(--border);
    box-sizing: border-box;
    opacity: 1;
    transition: none;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    position: relative;
  }

  .chat-resizer {
    flex: 0 0 auto;
    width: 1px;
    align-self: stretch;
    background: var(--border);
    cursor: col-resize;
    position: relative;
    transition: background 120ms ease;
    user-select: none;
    touch-action: none;
    outline: none;
  }
  .chat-resizer:hover,
  .chat-resizer:focus-visible,
  .chat-resizer--dragging {
    background: var(--accent);
  }
  /* Invisible hit-zone: extends the draggable area beyond the 1px line
     so the resize handle is easy to grab without needing pixel-perfect
     aim. Sized to match the other grab areas in the app. */
  .chat-resizer::before {
    content: '';
    position: absolute;
    inset: 0;
    margin: 0 -4px;
  }

  /* The message list / jump pill / placeholder styles moved into the shared
     ChatPane component (chat rendering was deduplicated there). .float-pill
     remains for the open-on-Twitch pill at the chat's bottom-right. */
  .float-pill {
    position: absolute;
    bottom: 10px;
    z-index: 5;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 11px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--bg-overlay-strong);
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
    color: var(--text-primary);
    font-size: 11px;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
    transition:
      color 150ms,
      background 150ms,
      border-color 150ms,
      transform 150ms;
    white-space: nowrap;
  }

  .chat-link {
    right: 10px;
    /* 4px vertical padding + 13px icon ≈ the .chat-modes pill's height, so
       the two sit flush on the same row (both anchored at bottom: 10px). */
    padding: 4px 6px;
  }

  .chat-link-icon {
    flex: 0 0 auto;
  }

  .chat-link:hover {
    color: var(--accent);
    background: var(--bg-hover);
    border-color: var(--accent);
    transform: translateY(-1px);
  }

  .chat--hidden {
    flex: 0 0 0;
    width: 0;
    min-width: 0;
    border-left-color: transparent;
    opacity: 0;
  }

  .main--stacked {
    flex-direction: column;
  }
  .main--stacked .video-pane {
    /* Sized to its content (the player) so the chat's top edge lands
       exactly on the video's bottom edge in stacked mode. With flex: 1 1
       auto the video-pane grew past the player, leaving a gap that
       pushed the chat below the actual video. */
    flex: 0 0 auto;
    width: 100%;
    min-height: 0;
  }
  .main--stacked .player {
    flex: 0 0 auto;
    width: 100%;
    max-height: calc(min(70vh, calc(100vw * 9 / 16)) / var(--ui-zoom, 1));
    aspect-ratio: 16 / 9;
  }
  .main--stacked .chat {
    /* Fills remaining space below the video-pane (whose flex is 0 0 auto,
       sized to the player). flex: 1 1 0 lets the chat grow to absorb all
       leftover vertical space; the player's bottom now lands exactly on
       the chat's top. min-height keeps the chat usable on short windows. */
    flex: 1 1 0;
    width: 100%;
    min-width: 0;
    max-width: none;
    border-left: none;
    border-top: 1px solid var(--border);
    min-height: 200px;
    max-height: calc(70vh / var(--ui-zoom, 1));
  }
  .main--stacked .chat--hidden {
    flex: 0 0 0;
    height: 0;
    min-height: 0;
    border-top-color: transparent;
  }
  .main--stacked .stream-info {
    display: none;
  }
  @media (max-width: 380px) {
    .notif-toggle-label {
      display: none;
    }
    .notif-toggle {
      padding: 4px 6px;
    }
  }

  /* All message-rendering rules (.message/.message-time/.username/.badge/
     .emote-fallback/.message--deleted/.bits-badge/.message--notice/.notice-*)
     moved into the shared ChatPane component together with the message loop.
     The Tier-2 chat toggles still gate rendering at ChatPane render time; the
     chat-mode pill (Toggle B) lives in ChatModesPill.svelte. */
</style>
