<script lang="ts">
  import { picture } from './outside'
  import { untrack } from 'svelte'
  import type { Platform } from './channel-name'
  import { settings } from './settings.svelte.ts'
  import { pipController } from './pip-controller.svelte.ts'
  import { tooltip } from './tooltip.ts'
  import type { LiveStatus } from './favorites.svelte.ts'
  import type { VodChapter, VodMuteSpan } from './gql'
  import { chapterAt, storyboardThumbAt, type Storyboard } from './vod-extras'
  import { fitContentRect } from './video-fit'
  import { isKeyboardFocus } from './focus-modality'
  import { elementAtPoint } from './pointer-hit'
  import { isTauri } from '@tauri-apps/api/core'
  import type { VideoBackend } from './video-backend'
  import { t } from './i18n/index.svelte'
  import { formatCompact } from './format'
  import { nextVolume } from './volume'
  import { QUALITY_IDS, qualityLabel } from './qualities'

  interface Props {
    video: HTMLVideoElement | null | undefined
    /** The playback backend state + transport go through. Mirrors `video`'s
     *  lifetime (both derive from the same element), so the pair is never
     *  half-present. */
    backend: VideoBackend | null | undefined
    visible: boolean
    quality: string
    onqualitychange: (q: string) => void
    // Optional: absent where the handoff cannot work (the Flatpak build —
    // the sandbox cannot start programs on the host), which hides the
    // button entirely.
    onmpv?: () => void
    onstop: () => void
    onplayintent: (playing: boolean) => void
    activeStatus: LiveStatus
    /** Set while the avatar carries a platform ring. */
    platform?: Platform
    // Notifies the parent of the EFFECTIVE controls visibility (visible &&
    // controlsShown), so siblings that should auto-hide with the controls
    // (e.g. App's VOD/clip "Back to live" banner) can mirror it.
    oncontrolsvisible?: (shown: boolean) => void
    // Fullscreen state + toggle are owned by App (native window fullscreen
    // via the Tauri window API, shared with the F shortcut); the control just
    // reflects + drives them. See App.svelte toggleVideoFullscreen.
    isFullscreen: boolean
    ontogglefullscreen: () => void
    // VOD-only scrubber extras (App clears them for live/clip playback):
    // chapter start markers, muted-segment spans, and the seek-hover
    // storyboard. All optional — the scrubber renders identically to the
    // pre-feature baseline when they are empty/null.
    chapters?: VodChapter[]
    mutedSpans?: VodMuteSpan[]
    storyboard?: Storyboard | null
    /** LIVE playback: no seek bar at all — live streams never show a
     *  scrubber; VODs/clips/highlights always do. */
    live?: boolean
    /** Marks the native-engine surface: a small accent "mpv" badge renders
     *  left of the gear so the active engine stays identifiable — the HTML
     *  successor of the badge the old mpv OSC drew in its bar. */
    showEngineBadge?: boolean
    /** Intrinsic display aspect of the CURRENT stream (App's videoAspect,
     *  engine-correct on both backends). The wheel-volume hit test narrows
     *  the element box to the fitted content rect; on the native engine the
     *  anchor <video> carries no metadata (videoWidth 0), so this is the
     *  aspect the fit falls back to instead of 16/9. */
    aspect?: number
    /** Quality ids the current stream ACTUALLY offers (App's
     *  stream_qualities probe, already intersected + ordered via
     *  effectiveQualities). Undefined → the full vocabulary (VOD/clip or
     *  probe unknown). */
    qualities?: readonly string[]
  }

  const {
    video,
    backend,
    visible,
    quality,
    onqualitychange,
    onmpv,
    onstop,
    onplayintent,
    activeStatus,
    platform,
    oncontrolsvisible,
    isFullscreen,
    ontogglefullscreen,
    chapters = [],
    mutedSpans = [],
    storyboard = null,
    live = false,
    showEngineBadge = false,
    aspect = Number.NaN,
    qualities = QUALITY_IDS,
  }: Props = $props()

  function toggleTheater(): void {
    settings.toggleTheaterMode()
    closeMenu()
  }

  let playing = $state(false)
  let muted = $state(false)
  let volume = $state(1)
  let currentTime = $state(0)
  let duration = $state(0)
  let buffered = $state(0)
  let hoverTime: number | null = $state(null)

  function getZoom(): number {
    return parseFloat(document.documentElement.style.zoom) || 1
  }
  let menuOpen = $state(false)
  // PiP here is a custom floating Tauri window (the native HTML5
  // `requestPictureInPicture` API is unavailable on WebKitGTK). It only works
  // under the Tauri runtime, which is where this control ships.
  const pipSupported = isTauri()
  const pipActive = $derived(pipController.isOpen)
  let volumeHydrated = false
  let lastActivityAt = $state(Date.now())
  let controlsShown = $state(true)
  const IDLE_HIDE_MS = 4_000
  // The <video> listeners cannot see the pointer once it is over the bar or
  // the menu backdrop (both sit above the element and swallow the moves), so
  // the idle hide must be suspended while the user is engaged with the
  // controls themselves: hovering/scrubbing them, an open menu, or keyboard
  // focus inside (arrow keys on the scrubber or volume with the pointer at
  // rest — click focus does not count, see the focusin handler). Leaving
  // the whole player box hides the bar at once instead of idling out.
  let pointerInControls = $state(false)
  let focusInControls = $state(false)

  function bumpActivity(): void {
    lastActivityAt = Date.now()
    controlsShown = true
  }

  // Player state comes from the playback BACKEND (see video-backend.ts) —
  // today the pure-delegation wrapper over the <video> element, so these are
  // the exact listeners/subscriptions that used to attach to the element
  // directly. The INPUT surface (hover/move/click + the scroll-wheel volume)
  // stays on the element itself: that is a property of the visible player
  // stage, not of whichever engine is playing.
  function subscribeState(b: VideoBackend): () => void {
    const onPlay = () => {
      playing = true
    }
    const onPause = () => {
      playing = false
    }
    const onTime = () => {
      currentTime = b.currentTime
    }
    const onMeta = () => {
      duration = b.duration
    }
    // NOTE: the element version also listened to `loadedmetadata`; at the
    // interface level `durationchange` alone covers it — the media spec fires
    // durationchange whenever the duration first becomes known.
    const onVol = () => {
      volume = b.volume
      muted = b.muted
      if (volumeHydrated) {
        settings.setVolume(b.volume)
        // While the PiP window is open the controller force-mutes this video;
        // don't persist that transient mute (it is restored on PiP close).
        if (!pipController.overridingMainMute) {
          settings.setMuted(b.muted)
        }
      }
    }
    const onProgress = () => {
      buffered = b.buffered
    }
    const unsubs = [
      b.on('play', onPlay),
      b.on('pause', onPause),
      b.on('timeupdate', onTime),
      b.on('durationchange', onMeta),
      b.on('volumechange', onVol),
      b.on('progress', onProgress),
    ]

    // Hydrate the element's audio state from the persisted settings BEFORE
    // flagging hydration (the writes above fire volumechange, which must not
    // round-trip back into settings). This deliberately mirrors the order the
    // old element-attached version used.
    //
    // The settings reads run under untrack: this subscription effect re-runs
    // only when the BACKEND identity changes, never on a settings write. The
    // PiP window's volume events persist through the same store — a tracked
    // read had every volume/mute change (PiP's own slider included) re-run
    // the hydrate and un-mute the main copy the PiP controller keeps
    // force-muted, leaving two audible copies drifting out of sync. The PiP
    // override itself stays tracked: while the floating window owns audio, a
    // remounted element must hydrate muted, and on close the re-run resyncs
    // alongside the controller's own restore.
    const pipOwnsAudio = pipController.overridingMainMute
    const persisted = untrack(() => ({ volume: settings.volume, muted: settings.muted }))
    b.setVolume(persisted.volume)
    b.setMuted(pipOwnsAudio || persisted.muted)
    volume = persisted.volume
    muted = pipOwnsAudio || persisted.muted
    volumeHydrated = true
    playing = !b.paused
    duration = isFinite(b.duration) ? b.duration : 0

    return () => {
      volumeHydrated = false
      for (const u of unsubs) u()
    }
  }

  $effect(() => {
    if (!video || !backend) return
    const detachState = subscribeState(backend)

    const v: HTMLVideoElement = video
    // Scroll-to-volume owns the wheel only over the letterboxed PICTURE.
    // The element fills the whole player box (object-fit: contain draws the
    // bands INSIDE it), so the box rect must be narrowed to the fitted
    // content rect — the same shared fit the native surface tracks — or the
    // wheel swallows the themed side/cinema bars. Over the bars the event
    // stays unclaimed and scrolls the page, matching the native engine,
    // where the surface simply isn't there and the page scrolls instead.
    // The aspect comes from the element's own metadata when it plays (hls);
    // the native engine's anchor element carries none, so the App-fed
    // `aspect` prop (mpv's video-params) stands in. Before either is known
    // the fit falls back to 16:9, the shape the box will almost certainly
    // take.
    const onWheel = (e: WheelEvent) => {
      const r = v.getBoundingClientRect()
      const elW = v.videoWidth
      const ar = elW > 0 && v.videoHeight > 0 ? elW / v.videoHeight : Number.isFinite(aspect) ? aspect : 16 / 9
      const c = fitContentRect(r.width, r.height, ar)
      if (
        e.clientX < r.left + c.x ||
        e.clientX > r.left + c.x + c.w ||
        e.clientY < r.top + c.y ||
        e.clientY > r.top + c.y + c.h
      )
        return
      e.preventDefault()
      const dir = e.deltaY < 0 ? 1 : -1
      const current = backend.muted ? 0 : backend.volume
      const next = nextVolume(current, dir)
      if (next > 0 && backend.muted) backend.setMuted(false)
      backend.setVolume(next)
    }
    const onEnter = () => {
      bumpActivity()
    }
    const onMove = () => {
      bumpActivity()
    }
    const onClick = () => {
      bumpActivity()
    }
    // Leaving the whole player box hides the bar at once: the idle window
    // is for a pointer at rest INSIDE the player, not one that has left
    // it. The region is .player — the video's box, which also contains
    // the bar and the menu backdrop — resolved from the anchor element
    // (single view mounts it around the video), so pointerleave waits
    // until the pointer clears every descendant and video<->bar
    // transitions can never fire it.
    //
    // The hide decision does NOT read the leave event: WebKitGTK re-runs
    // hit-testing after DOM changes under a cursor (the bar mounting, the
    // tooltip popping) and re-fires boundary events on boxes the pointer
    // never left, and a leave's relatedTarget cannot reliably separate
    // that fixup artifact from a genuine exit (the synthetic variant has
    // been observed with an inside, outside and null target). Instead the
    // check rides the pointer's actually-tracked position: a synthetic
    // leave cannot move the real pointer, so the coordinates still
    // hit-test inside .player one task later and the hide is dropped; a
    // genuine leave's crossing motion event has already landed by then,
    // so the coordinates resolve outside and the bar hides with one task
    // of deferral (~imperceptible). The cost taken in exchange: a pointer
    // that exits the WINDOW while over the player never moves the
    // tracked coordinates, the check skips, and the ordinary idle window
    // hides the bar instead.
    const player = v.closest('.player') as HTMLElement | null
    // Tracked pointer position, jump-filtered: an engine's hover fixup can
    // emit motion events whose coordinates do not belong to the real
    // pointer, and one poisoned sample would misdirect the leave check. A
    // real pointer moves continuously, so a sample far from both the
    // accepted position and the previous sample is dropped; a genuine
    // teleport followed by continuous movement from the new place is
    // adopted once samples chain up there.
    let pointerX = Number.NaN
    let pointerY = Number.NaN
    let pendingX = Number.NaN
    let pendingY = Number.NaN
    let leaveCheck: ReturnType<typeof setTimeout> | null = null
    const TRACK_JUMP_PX = 600
    const onPointerTrack = (e: PointerEvent): void => {
      const x = e.clientX
      const y = e.clientY
      if (!Number.isFinite(pointerX)) {
        pointerX = x
        pointerY = y
        pendingX = x
        pendingY = y
        return
      }
      const nearAccepted = Math.hypot(x - pointerX, y - pointerY) <= TRACK_JUMP_PX
      const nearPending = Math.hypot(x - pendingX, y - pendingY) <= TRACK_JUMP_PX
      if (nearAccepted || nearPending) {
        pointerX = x
        pointerY = y
      }
      pendingX = x
      pendingY = y
    }
    const runLeaveCheck = () => {
      leaveCheck = null
      if (menuOpen || focusInControls || !controlsShown) return
      if (!Number.isFinite(pointerX) || !Number.isFinite(pointerY)) return
      const hit = elementAtPoint(pointerX, pointerY)
      if (hit instanceof Node && player?.contains(hit)) {
        // The pointer demonstrably never left. The leave may stand in for
        // the bar's own missed pointerleave (a relayout sliding the bar off
        // a resting cursor): when the hit is not the bar itself, the
        // pointer is no longer over the controls — drop the engaged flag
        // so the idle hide stays armed.
        if (!(hit instanceof Element) || !hit.closest('.controls')) pointerInControls = false
        return
      }
      pointerInControls = false
      controlsShown = false
    }
    const onPlayerLeave = () => {
      if (menuOpen || focusInControls) return
      // Coalesce overlapping leaves onto the earliest pending check; it
      // reads the live tracked coordinates, so a genuine leave arriving
      // after a fixup artifact still hides.
      if (leaveCheck === null) leaveCheck = setTimeout(runLeaveCheck, 0)
    }
    window.addEventListener('pointermove', onPointerTrack, { passive: true })
    v.addEventListener('wheel', onWheel, { passive: false })
    v.addEventListener('mouseenter', onEnter)
    v.addEventListener('mousemove', onMove)
    v.addEventListener('click', onClick)
    player?.addEventListener('pointerleave', onPlayerLeave)
    bumpActivity()

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width
        if (w > 0) playerWidth = w
      }
    })
    ro.observe(v)
    const initialW = v.getBoundingClientRect().width
    if (initialW > 0) playerWidth = initialW

    return () => {
      detachState()
      if (leaveCheck !== null) clearTimeout(leaveCheck)
      window.removeEventListener('pointermove', onPointerTrack)
      v.removeEventListener('wheel', onWheel)
      v.removeEventListener('mouseenter', onEnter)
      v.removeEventListener('mousemove', onMove)
      v.removeEventListener('click', onClick)
      player?.removeEventListener('pointerleave', onPlayerLeave)
      ro.disconnect()
    }
  })

  $effect(() => {
    if (!visible) {
      // The {#if} that renders .controls unmounts under an engaged pointer
      // or focus without firing pointerleave/focusout — drop the flags (and
      // any open menu) or the idle hide stays blocked after the remount.
      menuOpen = false
      pointerInControls = false
      focusInControls = false
      return
    }
    const id = setInterval(() => {
      if (menuOpen || pointerInControls || focusInControls) return
      if (Date.now() - lastActivityAt >= IDLE_HIDE_MS) {
        controlsShown = false
      }
    }, 500)
    return () => clearInterval(id)
  })

  // The effective visibility the parent should mirror for any sibling that
  // auto-hides with the controls. Recomputed declaratively from the same two
  // signals the controls render on (`{#if effectiveVisible}`).
  const effectiveVisible = $derived(visible && controlsShown)
  $effect(() => {
    oncontrolsvisible?.(effectiveVisible)
  })

  function togglePlay(): void {
    if (!backend) return
    if (backend.paused) {
      void backend.play()
      onplayintent(true)
    } else {
      // Flag the user pause BEFORE calling pause() so App's onVideoPause
      // sees userPaused and doesn't auto-resume a deliberate pause.
      onplayintent(false)
      backend.pause()
    }
  }

  function toggleMute(): void {
    if (!backend) return
    // The bar already renders the muted icon at volume 0 (silent either
    // way), so pressing it must make sound, not just flip the flag: restore
    // the last non-zero volume first (half when none was ever recorded).
    if (backend.muted || backend.volume === 0) {
      if (backend.volume === 0) backend.setVolume(settings.restoreVolume())
      backend.setMuted(false)
      return
    }
    backend.setMuted(true)
  }

  function setVolume(v: number): void {
    if (!backend) return
    backend.setVolume(v)
    if (v > 0 && backend.muted) backend.setMuted(false)
  }

  function seekTo(pos: number): void {
    if (!backend) return
    backend.seek(Math.max(0, Math.min(pos, isFinite(duration) ? duration : pos)))
  }

  function seekFromEvent(e: MouseEvent): void {
    const el = e.currentTarget as HTMLElement
    const z = getZoom()
    const pct = Math.max(0, Math.min(1, e.offsetX / (el.offsetWidth * z)))
    seekTo(pct * (isFinite(duration) ? duration : 0))
  }

  function onProgressMove(e: MouseEvent): void {
    const el = e.currentTarget as HTMLElement
    const z = getZoom()
    const pct = Math.max(0, Math.min(1, e.offsetX / (el.offsetWidth * z)))
    hoverTime = pct * (isFinite(duration) ? duration : 0)
  }

  function toggleMenu(): void {
    menuOpen = !menuOpen
  }

  function closeMenu(): void {
    menuOpen = false
  }

  function selectQuality(q: string): void {
    if (q === quality) {
      closeMenu()
      return
    }
    closeMenu()
    onqualitychange(q)
  }

  async function togglePip(): Promise<void> {
    menuOpen = false
    await pipController.toggle()
  }

  function formatTime(s: number): string {
    if (!isFinite(s) || s < 0) return '0:00'
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const sec = Math.floor(s % 60)
    if (h > 0) return h + ':' + m.toString().padStart(2, '0') + ':' + sec.toString().padStart(2, '0')
    return m + ':' + sec.toString().padStart(2, '0')
  }

  function progressPct(pos: number): number {
    if (!isFinite(duration) || duration <= 0) return 0
    return Math.max(0, Math.min(100, (pos / duration) * 100))
  }

  // VOD scrubber extras: the hovered storyboard thumbnail, the chapter label
  // in effect at the hovered time, and the percent geometry for muted spans.
  const hoverThumb = $derived(hoverTime !== null && storyboard ? storyboardThumbAt(storyboard, hoverTime) : null)
  const hoverChapterLabel = $derived(hoverTime !== null ? (chapterAt(chapters, hoverTime)?.label ?? '') : '')

  function mutedSpanStyle(span: VodMuteSpan): string {
    const left = progressPct(span.startSec)
    const width = Math.max(0, progressPct(Math.min(span.endSec, duration)) - left)
    return `left: ${left}%; width: ${width}%`
  }

  let progressEl: HTMLElement | undefined = $state()

  let playerWidth = $state(640)
  const CTRL_SCALE_BASELINE = 640
  const CTRL_SCALE_MIN = 0.65
  const CTRL_SCALE_MAX = 1.6

  let ctrlScale = $derived(Math.max(CTRL_SCALE_MIN, Math.min(CTRL_SCALE_MAX, playerWidth / CTRL_SCALE_BASELINE)))

  function onProgressClick(e: MouseEvent): void {
    seekFromEvent(e)
  }
  function onProgressHover(e: MouseEvent): void {
    onProgressMove(e)
  }
  function onProgressLeave(): void {
    hoverTime = null
  }

  function onProgressKey(e: KeyboardEvent): void {
    if (!isFinite(duration) || duration <= 0) return
    const step = e.shiftKey ? 30 : 5
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      seekTo(currentTime - step)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      seekTo(currentTime + step)
    } else if (e.key === 'Home') {
      e.preventDefault()
      seekTo(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      seekTo(duration)
    }
  }

  function onControlsKey(e: KeyboardEvent): void {
    // Any key interaction inside the bar feeds the idle window: a
    // click-focused scrubber or slider gets no keyboard focus hold, and
    // arrow-seeking past the idle window would otherwise unmount the bar
    // (and the focused control with it) mid-interaction.
    bumpActivity()
    if (e.key === 'Escape' && menuOpen) {
      e.preventDefault()
      closeMenu()
    }
  }
</script>

{#if settings.theaterMode && activeStatus.state === 'live' && effectiveVisible}
  <div class="theater-info">
    {#if activeStatus.avatarUrl}
      <img class="theater-info-avatar" data-platform={platform} src={picture(activeStatus.avatarUrl)} alt="" />
    {/if}
    <div class="theater-info-text">
      <div class="theater-info-title">{activeStatus.title}</div>
      <div class="theater-info-meta">
        {#if activeStatus.game}<span class="theater-info-game">{activeStatus.game}</span><span class="theater-info-dot"
            >·</span
          >{/if}
        <span class="theater-info-viewers">{formatCompact(activeStatus.viewers)} {t('viewers')}</span>
      </div>
    </div>
  </div>
{/if}

{#if effectiveVisible}
  <!-- pointermove/pointerdown here keep the idle timer fed while the bar (or
       its full-screen menu backdrop — a child of this element, whose events
       bubble through these same handlers) has the pointer: the <video>'s own
       listeners never fire for those moves. focusin holds the bar only for
       keyboard focus (see the handler). -->
  <div
    class="controls"
    role="presentation"
    onkeydown={onControlsKey}
    onpointerenter={() => (pointerInControls = true)}
    onpointerleave={() => (pointerInControls = false)}
    onpointermove={bumpActivity}
    onpointerdown={() => {
      // A pointer press is mouse-modality evidence: it ends the keyboard
      // hold (a focusin that follows re-evaluates via :focus-visible, so
      // an engine whose carry-over heuristic still matches a click-focused
      // control cannot strand the bar either).
      focusInControls = false
      bumpActivity()
    }}
    onfocusin={(e) => {
      // Only KEYBOARD focus suspends the idle hide: WebKitGTK also focuses
      // a control on click, and that click-focused button would pin the
      // bar open (pointer moves never clear a focus flag — only the bar's
      // own pointerdown does). Mouse users already fed the timer through
      // the pointerdown that moved focus.
      if (isKeyboardFocus(e.target)) {
        focusInControls = true
        bumpActivity()
      }
    }}
    onfocusout={() => (focusInControls = false)}
    style="--ctrl-scale: {ctrlScale.toFixed(3)}"
  >
    {#if menuOpen}
      <button type="button" class="menu-backdrop" aria-label={t('pc_closeMenu')} onclick={closeMenu}></button>
    {/if}
    {#if !live}
      <div
        class="progress"
        bind:this={progressEl}
        onclick={onProgressClick}
        onmousemove={onProgressHover}
        onmouseleave={onProgressLeave}
        onkeydown={onProgressKey}
        role="slider"
        tabindex="0"
        aria-label={t('pc_seek')}
        aria-valuemin="0"
        aria-valuemax={isFinite(duration) ? Math.floor(duration) : 0}
        aria-valuenow={Math.floor(currentTime)}
      >
        <div class="progress-buffered" style="width: {progressPct(buffered)}%"></div>
        <div class="progress-played" style="width: {progressPct(currentTime)}%"></div>
        {#if mutedSpans.length > 0}
          {#each mutedSpans as span (span.startSec)}
            <div class="progress-muted" style={mutedSpanStyle(span)} aria-hidden="true"></div>
          {/each}
        {/if}
        {#if chapters.length > 0}
          {#each chapters as chapter (chapter.startSec)}
            {#if chapter.startSec > 0}
              <div class="progress-chapter" style="left: {progressPct(chapter.startSec)}%" aria-hidden="true"></div>
            {/if}
          {/each}
        {/if}
        {#if hoverTime !== null}
          <div class="progress-hover" style="left: {progressPct(hoverTime)}%">
            {#if hoverThumb}
              <div
                class="progress-hover-thumb"
                style="width: {storyboard?.width}px; height: {storyboard?.height}px; background-image: url('{picture(
                  hoverThumb.url,
                )}'); background-size: {(storyboard?.cols ?? 1) * (storyboard?.width ?? 0)}px {(storyboard?.rows ?? 1) *
                  (storyboard?.height ?? 0)}px; background-position: {hoverThumb.x}px {hoverThumb.y}px;"
                aria-hidden="true"
              ></div>
            {/if}
            <div class="progress-hover-bubble">
              {formatTime(hoverTime)}{#if hoverChapterLabel}<span class="progress-hover-chapter">
                  · {hoverChapterLabel}</span
                >{/if}
            </div>
          </div>
        {/if}
      </div>
    {/if}
    <div class="controls-row">
      <button
        type="button"
        class="ctrl-btn ctrl-btn--play"
        onclick={togglePlay}
        aria-label={playing ? t('pc_pause') : t('pc_play')}
        use:tooltip={playing ? t('pc_pause') : t('pc_play')}
      >
        {#if playing}
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" fill="currentColor" />
            <rect x="14" y="5" width="4" height="14" fill="currentColor" />
          </svg>
        {:else}
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M8 5v14l11-7z" fill="currentColor" />
          </svg>
        {/if}
      </button>

      <button
        type="button"
        class="ctrl-btn"
        onclick={onstop}
        aria-label={t('pc_stopStream')}
        use:tooltip={t('pc_stopStream')}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" />
        </svg>
      </button>

      <button
        type="button"
        class="ctrl-btn"
        onclick={toggleMute}
        aria-label={muted || volume === 0 ? t('pc_unmute') : t('pc_mute')}
        use:tooltip={muted || volume === 0 ? t('pc_unmute') : t('pc_mute')}
      >
        {#if muted || volume === 0}
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M3 9v6h4l5 5V4L7 9H3zm13.5 3l2.7-2.7-1.4-1.4L15 10.6l-2.8-2.8-1.4 1.4L13.6 12l-2.8 2.8 1.4 1.4L15 13.4l2.7 2.7 1.4-1.4L16.4 12z"
              fill="currentColor"
            />
          </svg>
        {:else if volume < 0.5}
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M3 9v6h4l5 5V4L7 9H3z" fill="currentColor" />
          </svg>
        {:else}
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M3 9v6h4l5 5V4L7 9H3zm11 .2v5.6c1.5-.5 2.5-1.9 2.5-3.5s-1-3-2.5-3.5z" fill="currentColor" />
          </svg>
        {/if}
      </button>

      <input
        class="volume"
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={muted ? 0 : volume}
        oninput={(e) => setVolume(parseFloat((e.currentTarget as HTMLInputElement).value))}
        aria-label={t('volume')}
      />

      {#if live}
        <!-- A --live dot + bold LIVE in place of the elapsed-time readout
             (live playback has no meaningful position/duration to show). -->
        <span class="live-indicator" aria-live="off">
          <span class="live-dot" aria-hidden="true"></span>LIVE
        </span>
      {:else}
        <span class="time" aria-live="off">{formatTime(currentTime)} / {formatTime(duration)}</span>
      {/if}

      <div class="spacer"></div>

      {#if showEngineBadge}
        <!-- Engine marker for the native surface (mpv). The name is a proper
             noun, not translatable prose. -->
        <span class="engine-badge" aria-label="mpv">mpv</span>
      {/if}

      <div class="menu-wrap">
        <button
          type="button"
          class="ctrl-btn"
          onclick={toggleMenu}
          aria-label={t('settings')}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          use:tooltip={t('settings')}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              d="M19.14 12.94c.04-.31.06-.62.06-.94s-.02-.63-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.31-.09.63-.09.94s.02.63.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"
              fill="currentColor"
            />
          </svg>
        </button>
        {#if menuOpen}
          <div class="menu" role="menu">
            <div class="menu-section">
              <div class="menu-label">{t('quality')}</div>
              {#each qualities as qid (qid)}
                <button
                  type="button"
                  class="menu-item"
                  class:menu-item--active={quality === qid}
                  role="menuitemradio"
                  aria-checked={quality === qid}
                  onclick={() => selectQuality(qid)}
                >
                  <span>{qualityLabel(qid)}</span>
                  {#if quality === qid}
                    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                      <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" fill="currentColor" />
                    </svg>
                  {/if}
                </button>
              {/each}
            </div>
          </div>
        {/if}
      </div>

      {#if pipSupported}
        <button
          type="button"
          class="ctrl-btn"
          class:ctrl-btn--active={pipActive}
          onclick={togglePip}
          aria-label={pipActive ? t('pc_exitPip') : t('pc_pip')}
          aria-pressed={pipActive}
          use:tooltip={pipActive ? t('pc_exitPip') : t('pc_pip')}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              d="M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14z"
              fill="currentColor"
            />
          </svg>
        </button>
      {/if}

      <!-- External-player handoff is live-only AND build-gated: the mpv
           button hides during VOD/clip playback (the launch_player path
           covers live streams; floating-window playback of VODs/clips is
           PiP's job, position handoff included) and wherever no handler
           was passed (the Flatpak sandbox cannot start programs on the
           host). -->
      {#if live && onmpv}
        <button type="button" class="ctrl-btn" onclick={onmpv} aria-label={t('pc_mpv')} use:tooltip={t('pc_mpv')}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h6v2h6v-2h6c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12zM10 15l7-4-7-4z"
              fill="currentColor"
            />
          </svg>
        </button>
      {/if}

      <button
        type="button"
        class="ctrl-btn"
        class:ctrl-btn--active={settings.theaterMode}
        onclick={toggleTheater}
        aria-label={settings.theaterMode ? t('pc_exitTheater') : t('pc_theater')}
        aria-pressed={settings.theaterMode}
        use:tooltip={settings.theaterMode ? t('pc_exitTheater') : t('pc_theater')}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path
            d="M19 7H5c-1.1 0-2 .9-2 2v6c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2zm0 8H5V9h14v6zM3 4h18v2H3V4zm0 14h18v2H3v-2z"
            fill="currentColor"
          />
        </svg>
      </button>

      <button
        type="button"
        class="ctrl-btn"
        onclick={ontogglefullscreen}
        aria-label={isFullscreen ? t('pc_exitFullscreen') : t('pc_enterFullscreen')}
        use:tooltip={isFullscreen ? t('pc_exitFullscreen') : t('pc_fullscreen')}
      >
        {#if isFullscreen}
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"
              fill="currentColor"
            />
          </svg>
        {:else}
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"
              fill="currentColor"
            />
          </svg>
        {/if}
      </button>
    </div>
  </div>
{/if}

<style>
  .theater-info {
    position: absolute;
    /* Anchored to the VIDEO content rect (the --video-* vars fed by the
       shared fit on .player), not the box, so the info block hugs the
       picture when the box letterboxes. */
    top: var(--video-top, 0%);
    left: var(--video-left, 0%);
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    background: linear-gradient(to bottom, rgba(0, 0, 0, 0.65), rgba(0, 0, 0, 0));
    color: #fff;
    z-index: 5;
    pointer-events: none;
    max-width: 60%;
  }
  .theater-info-avatar {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    object-fit: cover;
    flex: 0 0 auto;
  }
  .theater-info-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .theater-info-title {
    font-size: 14px;
    font-weight: 600;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .theater-info-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.85);
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
  }
  .theater-info-game {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: calc(30vw / var(--ui-zoom, 1));
  }
  .theater-info-dot {
    opacity: 0.7;
  }
  .theater-info-viewers {
    flex: 0 0 auto;
  }

  .controls {
    --ctrl-scale: 1;
    position: absolute;
    /* Track the VIDEO content rect, not the box: when the .player box is
       wider (or taller) than the video, the bar's edges must line up with
       the picture — the --video-* vars on .player carry the shared fit. */
    left: var(--video-left, 0%);
    right: var(--video-right, 0%);
    bottom: var(--video-bottom, 0%);
    /* Compact bar: the row shrank from 32px to
       22px buttons (15px icons — every control stays visible and clickable),
       the scrub hit strip from 14 to 11 and the bottom padding from 8 to 5,
       cutting the bar's total height ~31% (58px → 40px at scale 1). The
       quality menu / hover bubble keep their sizes (only the bar
       shrank). */
    padding: 0 calc(12px * var(--ctrl-scale)) calc(5px * var(--ctrl-scale));
    background: linear-gradient(to top, var(--bg-overlay), transparent);
    color: var(--text-primary);
    display: flex;
    flex-direction: column;
    gap: calc(2px * var(--ctrl-scale));
    box-sizing: border-box;
    z-index: 5;
    pointer-events: auto;
    /* No mount animation: a composited opacity fade starts and ends with
       compositing-layer churn on the freshly mounted bar, which on
       WebKitGTK reads as a one-frame blink of the just-shown control
       strip. The bar appears instantly instead. */
  }

  .progress {
    position: relative;
    height: calc(11px * var(--ctrl-scale));
    cursor: pointer;
    display: flex;
    align-items: center;
  }

  .progress::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    height: calc(3px * var(--ctrl-scale));
    background: var(--track);
    border-radius: calc(2px * var(--ctrl-scale));
    transition: height 150ms;
  }

  .progress-buffered,
  .progress-played {
    position: absolute;
    left: 0;
    height: calc(3px * var(--ctrl-scale));
    border-radius: calc(2px * var(--ctrl-scale));
    pointer-events: none;
    transition: height 150ms;
  }

  .progress-buffered {
    background: var(--track-buffered);
  }

  .progress-played {
    background: var(--accent);
  }
  /* Gradient themes fill the played span with the accent pair; animated
     ones let it flow toward the head (theme-fx.css). */
  :global(:root[data-gradient]) .progress-played {
    background: var(--fx-progress);
    animation: var(--fx-progress-motion, none);
  }

  .progress-muted {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    height: calc(3px * var(--ctrl-scale));
    border-radius: calc(2px * var(--ctrl-scale));
    background: repeating-linear-gradient(
      45deg,
      rgba(229, 57, 53, 0.95) 0,
      rgba(229, 57, 53, 0.95) calc(3px * var(--ctrl-scale)),
      rgba(120, 20, 20, 0.95) calc(3px * var(--ctrl-scale)),
      rgba(120, 20, 20, 0.95) calc(6px * var(--ctrl-scale))
    );
    pointer-events: none;
  }

  .progress-chapter {
    position: absolute;
    top: 50%;
    transform: translate(-50%, -50%);
    width: calc(2px * var(--ctrl-scale));
    height: calc(9px * var(--ctrl-scale));
    border-radius: calc(1px * var(--ctrl-scale));
    background: rgba(255, 255, 255, 0.55);
    pointer-events: none;
  }

  .progress:hover::before,
  .progress:hover .progress-buffered,
  .progress:hover .progress-played,
  .progress:hover .progress-muted {
    height: calc(5px * var(--ctrl-scale));
  }

  .progress-hover {
    position: absolute;
    top: calc(-4px * var(--ctrl-scale));
    transform: translate(-50%, -100%);
    pointer-events: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: calc(4px * var(--ctrl-scale));
  }

  .progress-hover-thumb {
    flex: 0 0 auto;
    border-radius: calc(3px * var(--ctrl-scale));
    border: 1px solid rgba(255, 255, 255, 0.3);
    background-color: #000;
    background-repeat: no-repeat;
  }

  .progress-hover-bubble {
    background: var(--bg-overlay-strong);
    color: var(--text-primary);
    padding: calc(2px * var(--ctrl-scale)) calc(6px * var(--ctrl-scale));
    border-radius: calc(3px * var(--ctrl-scale));
    font-size: calc(11px * var(--ctrl-scale));
    white-space: nowrap;
  }

  .progress-hover-chapter {
    display: inline-block;
    max-width: calc(180px * var(--ctrl-scale));
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: bottom;
    color: var(--text-secondary);
  }

  .controls-row {
    display: flex;
    align-items: center;
    gap: calc(6px * var(--ctrl-scale));
    height: calc(22px * var(--ctrl-scale));
  }

  .ctrl-btn {
    flex: 0 0 auto;
    width: calc(22px * var(--ctrl-scale));
    height: calc(22px * var(--ctrl-scale));
    border: none;
    background: transparent;
    color: var(--text-primary);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border-radius: calc(4px * var(--ctrl-scale));
    transition: background 150ms;
  }

  .ctrl-btn svg {
    width: calc(15px * var(--ctrl-scale));
    height: calc(15px * var(--ctrl-scale));
  }

  .ctrl-btn:hover {
    background: var(--bg-hover-faint);
  }

  .ctrl-btn--active {
    color: var(--accent);
    background: var(--bg-hover-faint);
  }

  .ctrl-btn--play {
    width: calc(26px * var(--ctrl-scale));
  }

  .ctrl-btn--play svg {
    width: calc(17px * var(--ctrl-scale));
    height: calc(17px * var(--ctrl-scale));
  }

  .volume {
    flex: 0 0 calc(80px * var(--ctrl-scale));
    height: calc(3px * var(--ctrl-scale));
    appearance: none;
    -webkit-appearance: none;
    background: var(--track);
    border-radius: calc(2px * var(--ctrl-scale));
    outline: none;
    cursor: pointer;
    transition: background 150ms;
  }

  .volume:hover {
    background: var(--track-hover);
  }

  .volume::-webkit-slider-thumb {
    appearance: none;
    -webkit-appearance: none;
    width: calc(10px * var(--ctrl-scale));
    height: calc(10px * var(--ctrl-scale));
    border-radius: 50%;
    background: var(--text-primary);
    cursor: pointer;
  }

  .volume::-moz-range-thumb {
    width: calc(10px * var(--ctrl-scale));
    height: calc(10px * var(--ctrl-scale));
    border-radius: 50%;
    background: var(--text-primary);
    border: none;
    cursor: pointer;
  }

  .time {
    flex: 0 0 auto;
    font-size: calc(12px * var(--ctrl-scale));
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
    font-family: 'Inter', system-ui, monospace;
    letter-spacing: 0.02em;
  }

  /* Dot + bold LIVE in the theme's live red — one size below the time
     readout: a badge, not a readout. */
  .live-indicator {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: calc(4px * var(--ctrl-scale));
    font-size: calc(11px * var(--ctrl-scale));
    font-weight: 700;
    color: var(--live);
    font-family: 'Inter', system-ui, monospace;
    letter-spacing: 0.04em;
  }

  .live-indicator .live-dot {
    flex: 0 0 auto;
    width: calc(5px * var(--ctrl-scale));
    height: calc(5px * var(--ctrl-scale));
    border-radius: 50%;
    background: var(--live);
  }
  /* Animated themes: the dot's glow pulses (theme-fx.css). */
  :global(:root[data-motion]) .live-indicator .live-dot {
    position: relative;
  }
  :global(:root[data-motion]) .live-indicator .live-dot::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: 0 0 calc(6px * var(--ctrl-scale)) calc(1px * var(--ctrl-scale))
      color-mix(in srgb, var(--live) 75%, transparent);
    opacity: 0;
    pointer-events: none;
    animation: var(--fx-live-pulse);
  }

  .spacer {
    flex: 1 1 auto;
  }

  /* The native-engine badge: an accent-tinted pill echoing the LIVE
     badge's size class — a marker, not a readout. Flex centering alone
     leaves "mpv" visibly off-center: the ink is x-height glyphs with one
     descender (mass sits ~0.1em low in the 1em strut), and the trailing
     letter-spacing plus the ink-heavy 'm' against the triangular 'v'
     pull it ~0.07em left. The asymmetric padding biases the centered
     strut back onto the pill's true center (measured to under 0.1px
     residual on rendered pixels; both extra terms are em so they track
     --ctrl-scale). box-sizing matters: border-box keeps the bottom
     padding inside the fixed height instead of growing the pill. The
     first background is the pre-color-mix fallback (a neutral faint
     chip); engines with color-mix tint it with the accent, which keeps
     its own fg/bg contrast in every theme. */
  .engine-badge {
    flex: 0 0 auto;
    align-self: center;
    display: inline-flex;
    align-items: center;
    box-sizing: border-box;
    height: calc(15px * var(--ctrl-scale));
    padding: 0 calc(7px * var(--ctrl-scale));
    padding-left: calc(7px * var(--ctrl-scale) + 0.133em);
    padding-bottom: 0.2em;
    border-radius: 999px;
    background: var(--bg-hover-faint);
    background: color-mix(in srgb, var(--accent) 15%, transparent);
    color: var(--accent);
    font-size: calc(10px * var(--ctrl-scale));
    font-weight: 700;
    font-family: 'Inter', system-ui, monospace;
    letter-spacing: 0.05em;
    line-height: 1;
    pointer-events: none;
    user-select: none;
  }

  .menu-wrap {
    position: relative;
  }

  .menu-backdrop {
    position: fixed;
    inset: 0;
    background: transparent;
    border: none;
    cursor: default;
    z-index: 4;
  }

  .menu {
    /* The menu damps the bar's scale: --ctrl-scale tracks the player WIDTH
       and sits at its 1.6 clamp on any normal desktop window, which would
       make the menu tower over its gear button. Cap it at 1.25 with a
       170px base width so the dropdown stays proportional. */
    --menu-scale: min(var(--ctrl-scale, 1), 1.25);
    position: absolute;
    bottom: calc(100% + 6px);
    right: 0;
    min-width: calc(170px * var(--menu-scale));
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: calc(6px * var(--menu-scale));
    padding: calc(6px * var(--menu-scale)) 0;
    box-shadow: 0 calc(8px * var(--menu-scale)) calc(24px * var(--menu-scale)) rgba(0, 0, 0, 0.5);
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: calc(2px * var(--menu-scale));
  }

  .menu-section {
    display: flex;
    flex-direction: column;
    padding: calc(4px * var(--menu-scale)) 0;
  }

  .menu-label {
    padding: calc(4px * var(--menu-scale)) calc(12px * var(--menu-scale));
    font-size: calc(11px * var(--menu-scale));
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-secondary);
    font-weight: 700;
  }

  .menu-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: calc(8px * var(--menu-scale));
    padding: calc(6px * var(--menu-scale)) calc(12px * var(--menu-scale));
    border: none;
    background: transparent;
    color: var(--text-primary);
    font-size: calc(13px * var(--menu-scale));
    text-align: left;
    cursor: pointer;
    font-family: inherit;
    transition: background 150ms;
  }

  .menu-item svg {
    width: calc(14px * var(--menu-scale));
    height: calc(14px * var(--menu-scale));
  }

  .menu-item:hover {
    background: var(--bg-hover);
  }

  .menu-item--active {
    color: var(--accent);
  }

  .progress:focus-visible::before {
    box-shadow: 0 0 0 calc(2px * var(--ctrl-scale)) var(--accent);
  }
</style>
