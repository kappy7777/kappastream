<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { invoke, isTauri } from '@tauri-apps/api/core'
  import type { MpvAvailability } from './video-backend'
  import {
    settings,
    THEMES,
    UI_SCALE_PRESETS,
    UI_SCALE_MIN,
    UI_SCALE_MAX,
    MAX_MUTED_USERS,
    MPV_HWDEC_DEFAULT,
    type MpvHwdec,
    TRAY_ICONS,
    type TrayIcon,
    type ThemeGroup,
    type ThemeId,
    type ThemeMeta,
  } from './settings.svelte.ts'
  import {
    FRAME_SPEED_DEFAULT,
    FRAME_SPEED_MAX,
    FRAME_SPEED_MIN,
    FRAME_SPEED_STEP,
    GLASS_OPACITY_MAX,
    GLASS_OPACITY_MIN,
    GLASS_OPACITY_STEP,
    type BarLines,
    type MvFrames,
    type ThemeFrameSize,
  } from './theme-fx'
  import { favoritesStore, type FavoriteStatus } from './favorites.svelte'
  import { dialogFocus } from './dialog-focus'
  import { sleepTimer, formatSleepRemaining, SLEEP_PRESETS } from './sleep-timer.svelte'
  import { t, getLocale, setLocale, LOCALES, type TKey } from './i18n/index.svelte'
  import {
    listCustomThemes,
    importAndStoreThemeJson,
    MAX_CUSTOM_THEMES,
    MAX_THEME_FILE_BYTES,
    type CustomTheme,
  } from './custom-themes.svelte'
  import CustomThemeEditor from './CustomThemeEditor.svelte'
  import VersionLog from './VersionLog.svelte'
  import ShortcutsList from './ShortcutsList.svelte'

  let {
    onarmsleep,
    // Fires whenever "a Settings-owned overlay is open" flips (the panel
    // itself or the custom-theme editor). App feeds it into the shortcut
    // resolver so player shortcuts stay suppressed behind it, like about/
    // browse/help.
    onoverlay = () => {},
    // True while the keyboard-shortcuts help overlay (App-owned) stacks on
    // top of this panel — opened by pressing '?' from inside Settings. The
    // panel's Escape handler yields while it is up so Escape peels the help
    // first instead of closing both at once.
    helpOpen = false,
  }: {
    onarmsleep?: (minutes: number) => void
    onoverlay?: (open: boolean) => void
    helpOpen?: boolean
  } = $props()

  // ---- Experimental native video engine (Linux and Windows builds) ----
  // Both probes ALWAYS resolve: with the engine compiled in, a failure
  // carries the Rust-side reason; everywhere else (macOS, or a
  // --no-default-features build) the Rust stub answers "not supported on this
  // platform" for both. An unsupported build renders a DISABLED row with the
  // reason — only a live engine shows the working toggle. A persisted
  // mpvEngine=true copied from another machine stays INERT there: the engine
  // selection requires mpvAvailable and falls back to hls.js
  // (video-backend.ts).
  let mpvAvailable = $state(false)
  let mpvUnavailableReason = $state('')
  // Compile-time target OS (the same authoritative `target_os` command App
  // uses) — decides which hwdec entries are offered. Empty until resolved.
  let platformOs = $state('')
  // Per-platform hwdec choices. Technical mpv property values, deliberately
  // NOT translated (same convention as the quality ids in PlayerControls).
  const HWDEC_BY_OS: Record<string, readonly MpvHwdec[]> = {
    linux: ['no', 'auto-safe', 'vaapi', 'nvdec'],
    // No nvdec: on Windows mpv draws through Direct3D, which the zero-copy
    // path of nvdec does not support. d3d11va uses the same decoder.
    windows: ['no', 'auto-safe', 'd3d11va'],
  }
  // Until target_os resolves, and where no engine exists: the safe pair only.
  const hwdecChoices = $derived<readonly MpvHwdec[]>(HWDEC_BY_OS[platformOs] ?? ['no', 'auto-safe'])
  onMount(() => {
    if (!isTauri()) return
    void invoke<string>('target_os')
      .then((os) => {
        platformOs = os
        // A hwdec stored on a different platform (copied config) may not be
        // valid here; fall back to the default instead of a phantom choice.
        if (!hwdecChoices.includes(settings.mpvHwdec)) settings.setMpvHwdec(MPV_HWDEC_DEFAULT)
      })
      .catch(() => {
        /* leave empty — the safe pair stays offered */
      })
  })

  const TRAY_ICON_LABELS: Record<TrayIcon, TKey> = {
    white: 'settings_trayIconWhite',
    black: 'settings_trayIconBlack',
    purple: 'settings_trayIconPurple',
  }

  // ---- Settings window -------------------------------------------------------
  // A centered About-sized modal with a section sidebar — every setting is
  // visible flat in its section pane (no disclosure rows). The last-open
  // section sticks across opens.
  type SettingsSection = 'general' | 'appearance' | 'chat' | 'playback' | 'favorites' | 'changelog' | 'shortcuts'
  let open = $state(false)
  let section = $state<SettingsSection>('general')

  // Which probe decides the engine row. With the engine OFF, opening this
  // panel must NEVER bootstrap it: `mpv_available` creates engine 0 (a
  // libmpv core, a GL context, the webview reparent into the native-overlay
  // layout, MPRIS), which cannot be undone for the session — so the row
  // reads the side-effect-free `mpv_supported` probe instead (dlopen/dlsym
  // of the GL provider only, no GL calls). With the engine ON,
  // `mpv_available` decides: App's gated effect has already bootstrapped
  // engine 0 by then, so the call only reads the real init result. Fires on
  // the panel open and re-fires when the toggle flips while the panel is
  // open.
  $effect(() => {
    if (!open || !isTauri()) return
    void invoke<MpvAvailability>(settings.mpvEngine ? 'mpv_available' : 'mpv_supported')
      .then((a) => {
        mpvAvailable = a?.available === true
        mpvUnavailableReason = mpvAvailable ? '' : (a?.reason ?? 'engine init failed')
      })
      .catch(() => {
        // Neither command registered (non-Tauri runs) — not available.
        mpvAvailable = false
        mpvUnavailableReason = ''
      })
  })

  function toggle(): void {
    open = !open
    if (open) collapseThemeGroups()
  }

  function closePanel(): void {
    open = false
  }

  // The theme editor (z 60) renders behind the settings modal (z 1000) —
  // opening it must close the panel so it is immediately visible.
  function openThemeEditor(ct: CustomTheme | null): void {
    themeEditorFor = ct
    closePanel()
  }

  function pickTheme(id: ThemeId): void {
    settings.setTheme(id)
  }

  // ---- Theme picker groups ---------------------------------------------------
  // Solid, gradient and animated themes each list in a collapsible swatch
  // grid. All three start collapsed whenever Appearance is shown — the panel
  // opening (it remembers the last section) or a switch to the section — so
  // the full catalog never crowds it; a header click lasts until then.
  const THEME_GROUPS: ReadonlyArray<{ id: ThemeGroup; label: () => string; themes: readonly ThemeMeta[] }> = [
    { id: 'solid', label: () => t('settings_themeSolid'), themes: THEMES.filter((tm) => tm.group === 'solid') },
    {
      id: 'gradient',
      label: () => t('settings_themeGradient'),
      themes: THEMES.filter((tm) => tm.group === 'gradient'),
    },
    {
      id: 'animated',
      label: () => t('settings_themeAnimated'),
      themes: THEMES.filter((tm) => tm.group === 'animated'),
    },
  ]
  let expandedThemeGroups = $state<Record<ThemeGroup, boolean>>({ solid: false, gradient: false, animated: false })

  function collapseThemeGroups(): void {
    expandedThemeGroups = { solid: false, gradient: false, animated: false }
  }

  function openAppearance(): void {
    section = 'appearance'
    collapseThemeGroups()
  }

  // The theme extras (theme-frames.css).
  const FRAME_CHOICES: ReadonlyArray<{ id: ThemeFrameSize; label: () => string }> = [
    { id: 'off', label: () => t('settings_frameOff') },
    { id: 'slim', label: () => t('settings_frameSlim') },
    { id: 'full', label: () => t('settings_frameFull') },
  ]
  const MV_FRAME_CHOICES: ReadonlyArray<{ id: MvFrames; label: () => string }> = [
    { id: 'gallery', label: () => t('settings_mvFramesGallery') },
    { id: 'thin', label: () => t('settings_mvFramesThin') },
    { id: 'grid', label: () => t('settings_mvFramesGrid') },
  ]
  // The preset's and the sliders' buttons can end up with nothing to do by
  // their own press. They stay focusable then (aria-disabled), so the keyboard
  // does not lose its place in the panel.
  const themeLabel = $derived(THEMES.find((theme) => theme.id === settings.theme)?.label ?? '')
  interface PercentRow {
    id: string
    label: string
    hint: string
    value: number
    min: number
    max: number
    step: number
    oninput: (value: number) => void
    resetLabel: string
    onreset: () => void
    atDefault: boolean
    disabled?: boolean
  }
  // The theme extras' sliders are set by eye, so holding one clears the scrim.
  // A click on the track is over too soon for that.
  const SLIDER_HOLD_MS = 300
  let sliderHeld = $state(false)
  let sliderTimer: ReturnType<typeof setTimeout> | null = null
  function releaseSlider(): void {
    if (sliderTimer) clearTimeout(sliderTimer)
    sliderTimer = null
    sliderHeld = false
  }
  function holdSlider(e: PointerEvent): void {
    if (e.button !== 0) return
    releaseSlider()
    sliderTimer = setTimeout(() => (sliderHeld = true), SLIDER_HOLD_MS)
  }

  const BAR_LINE_CHOICES: ReadonlyArray<{ id: BarLines; label: () => string }> = [
    { id: 'off', label: () => t('settings_frameOff') },
    { id: 'line', label: () => t('settings_barLinesLine') },
    { id: 'slow', label: () => t('settings_barLinesSlow') },
    { id: 'outline', label: () => t('settings_barLinesOutline') },
    { id: 'corners', label: () => t('settings_barLinesCorners') },
    { id: 'trim', label: () => t('settings_barLinesTrim') },
  ]

  // ---- Custom themes ---------------------------------------------------------
  // undefined = editor closed; null = creating a NEW theme; a CustomTheme =
  // editing that one. Tri-state so "new" (no theme yet) is distinguishable.
  let themeEditorFor = $state<CustomTheme | null | undefined>(undefined)
  let themeFileEl: HTMLInputElement | undefined = $state()
  let themeImportStatus = $state('')
  let themeImportError = $state(false)
  let themeImportTimer: ReturnType<typeof setTimeout> | null = null

  function setThemeImportStatus(msg: string, error: boolean): void {
    themeImportStatus = msg
    themeImportError = error
    if (themeImportTimer) clearTimeout(themeImportTimer)
    themeImportTimer = setTimeout(() => {
      themeImportStatus = ''
    }, 6000)
  }

  function triggerThemeImport(): void {
    setThemeImportStatus('', false)
    themeFileEl?.click()
  }

  async function onThemeFileSelected(e: Event): Promise<void> {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > MAX_THEME_FILE_BYTES) {
      setThemeImportStatus(t('settings_ctImportLarge'), true)
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      setThemeImportStatus(t('settings_ctImportBad'), true)
      return
    }
    const result = importAndStoreThemeJson(text)
    if (!result.ok) {
      // Whole-file rejection: nothing was stored or applied.
      setThemeImportStatus(
        result.reason === 'full'
          ? t('settings_ctImportFull', { n: MAX_CUSTOM_THEMES })
          : result.reason === 'too-large'
            ? t('settings_ctImportLarge')
            : t('settings_ctImportBad'),
        true,
      )
      return
    }
    setThemeImportStatus(t('settings_ctImportOk', { name: result.theme.label }), false)
  }

  function onUiScalePick(v: number): void {
    settings.setUiScale(v)
  }

  function resetUiScale(): void {
    settings.resetUiScale()
  }

  // ---- UI-scale line -------------------------------------------------------
  // A draggable scale LINE instead of a button grid: one track, a tick dot
  // per preset stop, and a knob that snaps to the stops while dragging. The
  // stops ARE the existing presets (0.5×…4×) — nothing in between exists.
  // Geometry math is ratio-based (clientX vs the track rect, both in the
  // same visual space), so UI-scale zoom cancels out for any ONE read. But
  // the modal is centered and zooms with the document root, so APPLYING a
  // stop mid-drag resizes the track under the captured pointer and flips
  // the pointer's fraction of it — a rightward drag ping-pongs between
  // stops. The drag therefore only moves the knob (dragScaleIndex) and
  // commits setUiScale once, on pointerup; the keyboard path applies per
  // press (a discrete step with no feedback loop).
  let scaleLineEl = $state<HTMLElement | undefined>(undefined)
  let scaleDragging = $state(false)
  let dragScaleIndex = $state<number | null>(null)
  const SCALE_LAST = UI_SCALE_PRESETS.length - 1

  function scaleIndexOf(v: number): number {
    const i = UI_SCALE_PRESETS.findIndex((p) => Math.abs(p - v) < 0.001)
    return i === -1 ? UI_SCALE_PRESETS.indexOf(settings.uiScaleDefault) : i
  }
  const scaleIndex = $derived(scaleIndexOf(settings.uiScale))
  // What the line renders: the stop under a live drag, else the setting.
  const shownScaleIndex = $derived(dragScaleIndex ?? scaleIndex)
  function scalePct(i: number): number {
    return (i / SCALE_LAST) * 100
  }
  function pickScaleIndex(i: number): void {
    onUiScalePick(UI_SCALE_PRESETS[Math.max(0, Math.min(SCALE_LAST, i))])
  }
  function scaleIndexAt(e: PointerEvent): number {
    if (!scaleLineEl) return dragScaleIndex ?? scaleIndex
    const r = scaleLineEl.getBoundingClientRect()
    if (r.width < 1) return dragScaleIndex ?? scaleIndex
    return Math.max(0, Math.min(SCALE_LAST, Math.round(((e.clientX - r.left) / r.width) * SCALE_LAST)))
  }
  function onScaleDown(e: PointerEvent): void {
    scaleDragging = true
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragScaleIndex = scaleIndexAt(e)
  }
  function onScaleMove(e: PointerEvent): void {
    if (scaleDragging) dragScaleIndex = scaleIndexAt(e)
  }
  function onScaleUp(e: PointerEvent): void {
    if (dragScaleIndex !== null) pickScaleIndex(dragScaleIndex)
    dragScaleIndex = null
    scaleDragging = false
    try {
      ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    } catch {
      /* pointer already released */
    }
  }
  function onScaleCancel(): void {
    // An aborted drag reverts: committing a stop the pointer never settled
    // on would change the app scale out from under the user.
    dragScaleIndex = null
    scaleDragging = false
  }
  function onScaleKey(e: KeyboardEvent): void {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : null
    if (step !== null) {
      e.preventDefault()
      pickScaleIndex(scaleIndex + step)
    } else if (e.key === 'Home') {
      e.preventDefault()
      pickScaleIndex(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      pickScaleIndex(SCALE_LAST)
    }
  }

  // ---- Chat mute list -----------------------------------------------------
  // A client-side, login-keyed hide list. Adding/removing applies live to the
  // chat buffer (no reconnect) because the render predicate reads
  // settings.mutedUsers reactively.
  let muteInput = $state('')
  let muteStatus = $state('')
  let muteStatusTimer: ReturnType<typeof setTimeout> | null = null
  function setMuteStatus(msg: string): void {
    muteStatus = msg
    if (muteStatusTimer) clearTimeout(muteStatusTimer)
    muteStatusTimer = setTimeout(() => {
      muteStatus = ''
    }, 3000)
  }
  function addMuted(): void {
    const raw = muteInput
    muteInput = ''
    if (!raw.trim()) return
    const added = settings.addMutedUser(raw)
    if (!added) {
      setMuteStatus(settings.mutedUsers.length >= MAX_MUTED_USERS ? t('settings_muteFull') : t('settings_muteInvalid'))
    }
  }
  function removeMuted(name: string): void {
    settings.removeMutedUser(name)
  }
  function onMuteInputKeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      addMuted()
    }
  }

  // ---- Sleep timer ---------------------------------------------------------
  function armSleep(minutes: number): void {
    onarmsleep?.(minutes)
  }

  function cancelSleep(): void {
    sleepTimer.cancel()
  }

  // Custom duration entry (minutes), for values outside the presets.
  let sleepCustom = $state('')
  const SLEEP_CUSTOM_MIN = 1
  const SLEEP_CUSTOM_MAX = 600
  let sleepCustomError = $state('')
  function parsedCustomMinutes(): number | null {
    const n = parseInt(sleepCustom, 10)
    if (!Number.isFinite(n) || n < SLEEP_CUSTOM_MIN || n > SLEEP_CUSTOM_MAX) return null
    return n
  }
  function armCustomSleep(): void {
    const n = parsedCustomMinutes()
    if (n === null) {
      sleepCustomError = t('settings_sleepCustomError', { min: SLEEP_CUSTOM_MIN, max: SLEEP_CUSTOM_MAX })
      return
    }
    sleepCustomError = ''
    sleepCustom = ''
    onarmsleep?.(n)
  }
  function onSleepCustomKeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      armCustomSleep()
    }
  }

  // ---- Favorites backup ----------------------------------------------------
  let fileInputEl: HTMLInputElement | undefined = $state()
  let importStatus = $state('')
  let importError = $state(false)
  let favoritesCount = $state(0)

  onMount(() => {
    const unsubscribe = favoritesStore.subscribe((snapshot: FavoriteStatus[]) => {
      favoritesCount = snapshot.length
    })
    return () => unsubscribe()
  })

  async function exportFavorites(): Promise<void> {
    if (favoritesCount === 0) return
    const json = favoritesStore.exportJson()
    const d = new Date()
    const pad = (n: number) => n.toString().padStart(2, '0')
    const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    const filename = 'twitch-favorites-' + stamp + '.json'
    try {
      const savedTo = await invoke<string | null>('save_favorites_export', {
        content: json,
        suggestedFilename: filename,
      })
      // null = the user canceled the native save dialog; that is not a failure.
      if (savedTo) setFavStatus(t('settings_exportOk', { path: savedTo }), false)
    } catch (err) {
      if (import.meta.env.DEV) console.error('favorites export failed', err)
      setFavStatus(t('settings_exportFailed', { msg: err instanceof Error ? err.message : String(err) }), true)
    }
  }

  /** Export/import outcome line under the backup buttons (auto-clears). */
  function setFavStatus(msg: string, error: boolean): void {
    importStatus = msg
    importError = error
    if (importStatusTimer) clearTimeout(importStatusTimer)
    importStatusTimer = setTimeout(() => {
      importStatus = ''
    }, 6000)
  }

  function triggerImport(): void {
    importStatus = ''
    importError = false
    fileInputEl?.click()
  }

  async function onFileSelected(e: Event): Promise<void> {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > 2_000_000) {
      importStatus = t('settings_importFailedLarge')
      importError = true
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch (err) {
      importStatus = t('settings_importFailed', { msg: (err as Error).message })
      importError = true
      return
    }
    const result = favoritesStore.importJson(text)
    if (result.invalid < 0) {
      importStatus = t('settings_importFailedJson')
      importError = true
      return
    }
    importError = false
    if (result.added === 0 && result.skipped === 0 && result.invalid === 0) {
      importStatus = t('settings_importNothing')
    } else {
      const parts: string[] = []
      if (result.added > 0) parts.push(t('settings_importAdded', { n: result.added }))
      if (result.skipped > 0) parts.push(t('settings_importSkipped', { n: result.skipped }))
      if (result.invalid > 0) parts.push(t('settings_importInvalid', { n: result.invalid }))
      importStatus = t('settings_importSummary', { summary: parts.join(', ') })
    }
    if (importStatusTimer) clearTimeout(importStatusTimer)
    importStatusTimer = setTimeout(() => {
      importStatus = ''
    }, 6000)
  }

  // The three status timers are harmless while Settings lives for the
  // app's lifetime, but clearing them on destroy keeps the component
  // conditional-safe (no callbacks firing at a destroyed component).
  let importStatusTimer: ReturnType<typeof setTimeout> | null = null
  onDestroy(() => {
    if (themeImportTimer) clearTimeout(themeImportTimer)
    if (muteStatusTimer) clearTimeout(muteStatusTimer)
    if (importStatusTimer) clearTimeout(importStatusTimer)
  })

  $effect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent): void {
      if (e.key !== 'Escape') return
      // The custom-theme editor owns Escape while it is open.
      if (themeEditorFor !== undefined) return
      // The shortcuts help layered above the panel owns it (App's global
      // handler closes it there).
      if (helpOpen) return
      closePanel()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  })

  // Report overlay state (panel OR editor — the editor closes the panel but
  // is itself an overlay shortcuts must respect).
  $effect(() => {
    onoverlay(open || themeEditorFor !== undefined)
  })
</script>

{#snippet toggleRow(id: string, label: string, hint: string, value: boolean, ontoggle: () => void)}
  <!-- The whole row toggles (the cursor promised as much, but only the
     32x18px switch reacted). The switch inside stays the keyboard control —
     its Enter/Space handler covers the row's action, so the row itself needs
     no key handling. -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="toggle-row" onclick={ontoggle}>
    <span class="toggle-label" {id}>
      {label}
      {#if hint}<span class="toggle-hint">{hint}</span>{/if}
    </span>
    <span
      class="toggle"
      class:toggle--on={value}
      role="switch"
      tabindex="0"
      aria-checked={value}
      aria-labelledby={id}
      onkeydown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          ontoggle()
        }
      }}
    >
      <span class="toggle-knob"></span>
    </span>
  </div>
{/snippet}

{#snippet percentRow(row: PercentRow)}
  <div class="extra-row">
    <div class="scale-head">
      <div class="toggle-label">
        <label for={row.id}>{row.label}</label>
        <span class="toggle-hint" id="{row.id}-hint">{row.hint}</span>
      </div>
      <span class="scale-value">{t('settings_percent', { n: row.value })}</span>
    </div>
    <input
      type="range"
      id={row.id}
      class="live-range"
      min={row.min}
      max={row.max}
      step={row.step}
      value={row.value}
      disabled={row.disabled}
      style="--fill: {((row.value - row.min) / (row.max - row.min)) * 100}%"
      aria-describedby="{row.id}-hint"
      aria-valuetext={t('settings_percent', { n: row.value })}
      oninput={(e) => row.oninput(e.currentTarget.valueAsNumber)}
      onpointerdown={holdSlider}
      onkeydown={(e) => {
        if (e.repeat && e.key.startsWith('Arrow')) sliderHeld = true
      }}
      onblur={releaseSlider}
    />
    <div class="scale-foot">
      <span class="scale-foot-label">{t('settings_percent', { n: row.min })}</span>
      <button
        type="button"
        class="scale-reset"
        onclick={() => {
          if (!row.atDefault && !row.disabled) row.onreset()
        }}
        aria-disabled={row.atDefault || row.disabled}>{row.resetLabel}</button
      >
      <span class="scale-foot-label">{t('settings_percent', { n: row.max })}</span>
    </div>
  </div>
{/snippet}

<!-- On the window: the slider misses a release outside of it, or after the
     panel closed under it. -->
<svelte:window onpointerup={releaseSlider} onpointercancel={releaseSlider} onkeyup={releaseSlider} />

<div class="settings-wrap">
  <button
    type="button"
    class="settings-btn"
    onclick={toggle}
    aria-label={t('settings')}
    aria-haspopup="dialog"
    aria-expanded={open}
  >
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        d="M19.14 12.94c.04-.31.06-.62.06-.94s-.02-.63-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.31-.09.63-.09.94s.02.63.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"
        fill="currentColor"
      />
    </svg>
  </button>

  {#if open}
    <div
      class="settings-backdrop"
      class:settings-backdrop--clear={sliderHeld}
      onclick={closePanel}
      role="presentation"
    ></div>
    <div
      class="settings-modal settings-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      tabindex="-1"
      use:dialogFocus
    >
      <div class="settings-head">
        <span id="settings-title" class="settings-title">{t('settings')}</span>
        <button type="button" class="settings-close" onclick={closePanel} aria-label={t('close')}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </svg>
        </button>
      </div>
      <div class="settings-frame">
        <nav class="settings-nav" aria-label={t('settings')}>
          <button
            type="button"
            class="settings-nav-item"
            class:settings-nav-item--active={section === 'general'}
            onclick={() => (section = 'general')}
            aria-current={section === 'general' ? 'true' : undefined}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M19.14 12.94c.04-.31.06-.62.06-.94s-.02-.63-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.31-.09.63-.09.94s.02.63.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"
                fill="currentColor"
              />
            </svg>
            <span class="settings-nav-label">{t('settings_sectionGeneral')}</span>
          </button>
          <button
            type="button"
            class="settings-nav-item"
            class:settings-nav-item--active={section === 'appearance'}
            onclick={openAppearance}
            aria-current={section === 'appearance' ? 'true' : undefined}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8" />
              <path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" />
            </svg>
            <span class="settings-nav-label">{t('settings_sectionAppearance')}</span>
          </button>
          <button
            type="button"
            class="settings-nav-item"
            class:settings-nav-item--active={section === 'chat'}
            onclick={() => (section = 'chat')}
            aria-current={section === 'chat' ? 'true' : undefined}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M5 3h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8.6L6 21.5V17H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"
                fill="currentColor"
              />
            </svg>
            <span class="settings-nav-label">{t('settings_chat')}</span>
          </button>
          <button
            type="button"
            class="settings-nav-item"
            class:settings-nav-item--active={section === 'playback'}
            onclick={() => (section = 'playback')}
            aria-current={section === 'playback' ? 'true' : undefined}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M8 5.3v13.4c0 .8.9 1.3 1.6.9l10.4-6.7c.6-.4.6-1.4 0-1.8L9.6 4.4c-.7-.4-1.6.1-1.6.9z"
                fill="currentColor"
              />
            </svg>
            <span class="settings-nav-label">{t('settings_sectionPlayback')}</span>
          </button>
          <button
            type="button"
            class="settings-nav-item"
            class:settings-nav-item--active={section === 'favorites'}
            onclick={() => (section = 'favorites')}
            aria-current={section === 'favorites' ? 'true' : undefined}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M12 20.1l-1.4-1.3C6.1 14.8 3.2 12.2 3.2 8.9c0-2.6 2-4.7 4.6-4.7 1.5 0 2.9.7 4.2 2.2 1.3-1.5 2.7-2.2 4.2-2.2 2.6 0 4.6 2.1 4.6 4.7 0 3.3-2.9 5.9-7.4 9.9z"
                fill="currentColor"
              />
            </svg>
            <span class="settings-nav-label">{t('settings_sectionFavorites')}</span>
          </button>
          <button
            type="button"
            class="settings-nav-item"
            class:settings-nav-item--active={section === 'changelog'}
            onclick={() => (section = 'changelog')}
            aria-current={section === 'changelog' ? 'true' : undefined}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M4 5.5h.01M4 12h.01M4 18.5h.01"
                stroke="currentColor"
                stroke-width="2.6"
                stroke-linecap="round"
              />
              <path
                d="M8.5 5.5H20M8.5 12H20M8.5 18.5H20"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            </svg>
            <span class="settings-nav-label">{t('settings_sectionChangelog')}</span>
          </button>
          <button
            type="button"
            class="settings-nav-item"
            class:settings-nav-item--active={section === 'shortcuts'}
            onclick={() => (section = 'shortcuts')}
            aria-current={section === 'shortcuts' ? 'true' : undefined}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <rect x="3" y="7" width="18" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
              <path
                d="M6.5 10.5h1M10.5 10.5h1M14.5 10.5h1M18 10.5h.01M6.5 14h11"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                fill="none"
              />
            </svg>
            <span class="settings-nav-label">{t('shortcuts_title')}</span>
          </button>
        </nav>

        <div class="settings-content">
          {#if section === 'appearance'}
            <h3 class="section-title">{t('settings_sectionAppearance')}</h3>
            <div class="scale-head">
              <div class="subgroup-label">{t('settings_uiScale')}</div>
              <span class="scale-value">{UI_SCALE_PRESETS[shownScaleIndex]}×</span>
            </div>
            <div
              class="scale-line"
              class:scale-line--drag={scaleDragging}
              role="slider"
              tabindex="0"
              aria-label={t('settings_uiScale')}
              aria-valuemin={UI_SCALE_MIN}
              aria-valuemax={UI_SCALE_MAX}
              aria-valuenow={UI_SCALE_PRESETS[shownScaleIndex]}
              aria-valuetext="{UI_SCALE_PRESETS[shownScaleIndex]}×"
              bind:this={scaleLineEl}
              onpointerdown={onScaleDown}
              onpointermove={onScaleMove}
              onpointerup={onScaleUp}
              onpointercancel={onScaleCancel}
              onkeydown={onScaleKey}
            >
              <div class="scale-track"></div>
              <div class="scale-fill" style="width: {scalePct(shownScaleIndex)}%"></div>
              {#each UI_SCALE_PRESETS as preset, i (preset)}
                <div
                  class="scale-tick"
                  class:scale-tick--active={i === shownScaleIndex}
                  style="left: {scalePct(i)}%"
                ></div>
              {/each}
              <div class="scale-knob" style="left: {scalePct(shownScaleIndex)}%"></div>
            </div>
            <div class="scale-labels" aria-hidden="true">
              {#each UI_SCALE_PRESETS as preset, i (preset)}
                <span class="scale-label" class:scale-label--active={i === shownScaleIndex} style="left: {scalePct(i)}%"
                  >{preset}×</span
                >
              {/each}
            </div>
            <div class="scale-foot">
              <span class="scale-foot-label">{t('settings_uiScaleMin', { n: UI_SCALE_MIN })}</span>
              <button
                type="button"
                class="scale-reset"
                onclick={resetUiScale}
                disabled={settings.uiScale === settings.uiScaleDefault}
                >{t('settings_resetTo', { n: settings.uiScaleDefault })}</button
              >
              <span class="scale-foot-label">{t('settings_uiScaleMax', { n: UI_SCALE_MAX })}</span>
            </div>
            {#if settings.kickEnabled}
              {@render toggleRow(
                'platform-rings-label',
                t('settings_platformRings'),
                t('settings_platformRingsHint'),
                settings.platformRings,
                () => settings.togglePlatformRings(),
              )}
            {/if}

            <div class="subgroup-label">{t('theme')}</div>
            {#each THEME_GROUPS as group (group.id)}
              <button
                type="button"
                class="theme-group-head"
                aria-expanded={expandedThemeGroups[group.id]}
                aria-controls={expandedThemeGroups[group.id] ? `theme-group-${group.id}` : undefined}
                onclick={() => (expandedThemeGroups[group.id] = !expandedThemeGroups[group.id])}
              >
                <svg class="theme-group-chevron" viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"
                  ><path d="M8 4l9 8-9 8z" fill="currentColor" /></svg
                >
                <span>{group.label()}</span>
                <span class="theme-group-count">{group.themes.length}</span>
              </button>
              {#if expandedThemeGroups[group.id]}
                <div class="swatches" id="theme-group-{group.id}">
                  {#each group.themes as tm (tm.id)}
                    <button
                      type="button"
                      class="swatch"
                      class:swatch--active={settings.theme === tm.id}
                      onclick={() => pickTheme(tm.id)}
                      aria-label={tm.label}
                      aria-pressed={settings.theme === tm.id}
                    >
                      <span
                        class="swatch-color"
                        class:swatch-color--motion={tm.motion !== undefined}
                        style="background: {tm.preview ?? tm.swatch}"
                      ></span>
                      <span class="swatch-label">{tm.label}</span>
                    </button>
                  {/each}
                </div>
              {/if}
            {/each}

            <div class="subgroup-label">{t('settings_animExtras')}</div>
            <p class="sort-hint">{t('settings_animExtrasHint')}</p>
            <div class="extra-row">
              <div class="toggle-label">
                <span id="theme-frame-label">{t('settings_themeFrame')}</span>
                <span class="toggle-hint" id="theme-frame-hint">{t('settings_themeFrameHint')}</span>
              </div>
              <div
                class="seg"
                role="radiogroup"
                aria-labelledby="theme-frame-label"
                aria-describedby="theme-frame-hint"
              >
                {#each FRAME_CHOICES as choice (choice.id)}
                  <button
                    type="button"
                    class="seg-btn"
                    class:seg-btn--active={settings.themeFrame === choice.id}
                    role="radio"
                    aria-checked={settings.themeFrame === choice.id}
                    onclick={() => settings.setThemeFrame(choice.id)}>{choice.label()}</button
                  >
                {/each}
              </div>
            </div>
            {#if settings.themeFrame !== 'off'}
              <div class="extra-row">
                <div class="toggle-label">
                  <span id="mv-frames-label">{t('settings_mvFrames')}</span>
                  <span class="toggle-hint" id="mv-frames-hint">{t('settings_mvFramesHint')}</span>
                </div>
                <div class="seg" role="radiogroup" aria-labelledby="mv-frames-label" aria-describedby="mv-frames-hint">
                  {#each MV_FRAME_CHOICES as choice (choice.id)}
                    <button
                      type="button"
                      class="seg-btn"
                      class:seg-btn--active={settings.mvFrames === choice.id}
                      role="radio"
                      aria-checked={settings.mvFrames === choice.id}
                      onclick={() => settings.setMvFrames(choice.id)}>{choice.label()}</button
                    >
                  {/each}
                </div>
              </div>
            {/if}
            {#if settings.themeFrame !== 'off' && settings.themeMotion !== undefined}
              {@render toggleRow(
                'theme-frame-motion-label',
                t('settings_frameMotion'),
                t('settings_frameMotionHint'),
                settings.themeFrameMotion,
                () => settings.toggleThemeFrameMotion(),
              )}
            {/if}
            {#if settings.themeFrame !== 'off' && settings.themeFrameMotion && settings.themeMotion !== undefined}
              {@render percentRow({
                id: 'frame-speed',
                label: t('settings_frameSpeed'),
                hint: t('settings_frameSpeedHint'),
                value: settings.themeFrameSpeed,
                min: FRAME_SPEED_MIN,
                max: FRAME_SPEED_MAX,
                step: FRAME_SPEED_STEP,
                oninput: (v) => settings.setThemeFrameSpeed(v),
                resetLabel: t('settings_frameSpeedReset', { n: FRAME_SPEED_DEFAULT }),
                onreset: () => settings.setThemeFrameSpeed(FRAME_SPEED_DEFAULT),
                atDefault: settings.themeFrameSpeed === FRAME_SPEED_DEFAULT,
              })}
            {/if}
            {@render percentRow({
              id: 'glass-opacity',
              label: t('settings_glassOpacity'),
              hint: t('settings_glassOpacityHint'),
              value: settings.shownGlassOpacity,
              min: GLASS_OPACITY_MIN,
              max: GLASS_OPACITY_MAX,
              step: GLASS_OPACITY_STEP,
              oninput: (v) => settings.setGlassOpacity(v),
              resetLabel: t('settings_glassOpacityReset'),
              onreset: () => settings.resetGlassOpacity(),
              atDefault: settings.glassOpacity === null,
              // Solid and custom themes have no glass.
              disabled: settings.themeFrameArt === undefined,
            })}
            <div class="extra-row">
              <div class="toggle-label">
                <span id="bar-lines-label">{t('settings_barLines')}</span>
                <span class="toggle-hint" id="bar-lines-hint">{t('settings_barLinesHint')}</span>
              </div>
              <div
                class="seg seg--grid"
                role="radiogroup"
                aria-labelledby="bar-lines-label"
                aria-describedby="bar-lines-hint"
              >
                {#each BAR_LINE_CHOICES as choice (choice.id)}
                  <button
                    type="button"
                    class="seg-btn"
                    class:seg-btn--active={settings.barLines === choice.id}
                    role="radio"
                    aria-checked={settings.barLines === choice.id}
                    onclick={() => settings.setBarLines(choice.id)}>{choice.label()}</button
                  >
                {/each}
              </div>
            </div>
            {#if settings.barLines !== 'off' && settings.themeMotion !== undefined}
              {@render toggleRow(
                'bar-lines-motion-label',
                t('settings_barLinesMotion'),
                t('settings_barLinesMotionHint'),
                settings.barLinesMotion,
                () => settings.toggleBarLinesMotion(),
              )}
            {/if}

            {#if settings.themeFrameArt !== undefined}
              <div class="extra-row">
                <div class="toggle-label">
                  <span id="theme-preset-label">{t('settings_preset', { name: themeLabel })}</span>
                  <span class="toggle-hint" role="status"
                    >{settings.themePreset === undefined
                      ? t('settings_presetNone')
                      : settings.themePresetChanged
                        ? t('settings_presetChanged')
                        : t('settings_presetSaved')}</span
                  >
                </div>
                <div class="seg" role="group" aria-labelledby="theme-preset-label">
                  <button
                    type="button"
                    class="seg-btn"
                    aria-disabled={settings.themePreset !== undefined && !settings.themePresetChanged}
                    onclick={() => settings.saveThemePreset()}>{t('settings_presetSave')}</button
                  >
                  <button
                    type="button"
                    class="seg-btn"
                    aria-disabled={!settings.themePresetChanged}
                    onclick={() => settings.restoreThemePreset()}>{t('settings_presetRestore')}</button
                  >
                  <button
                    type="button"
                    class="seg-btn"
                    aria-disabled={settings.themePreset === undefined}
                    onclick={() => settings.removeThemePreset()}>{t('settings_presetRemove')}</button
                  >
                </div>
              </div>
            {/if}

            <div class="subgroup-label">{t('settings_customThemes')}</div>
            <div class="seg" role="group" aria-label={t('settings_customThemes')}>
              <button
                type="button"
                class="seg-btn"
                onclick={() => {
                  openThemeEditor(null)
                }}
                aria-label={t('settings_ctNew')}
              >
                <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"
                  ><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" fill="currentColor" /></svg
                >
                <span style="margin-left: 6px;">{t('settings_ctNew')}</span>
              </button>
              <button type="button" class="seg-btn" onclick={triggerThemeImport} aria-label={t('settings_ctImport')}>
                <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"
                  ><path d="M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z" fill="currentColor" /></svg
                >
                <span style="margin-left: 6px;">{t('settings_ctImport')}</span>
              </button>
            </div>
            <div class="ct-list">
              {#each listCustomThemes() as ct (ct.id)}
                <div class="ct-list-row" class:ct-list-row--active={settings.theme === ct.id}>
                  <button
                    type="button"
                    class="ct-list-apply"
                    onclick={() => pickTheme(ct.id)}
                    aria-pressed={settings.theme === ct.id}
                    title={ct.label}
                  >
                    <span class="swatch-color" style="background: {ct.values['--accent']}"></span>
                    <span class="ct-list-label">{ct.label}</span>
                  </button>
                  <button
                    type="button"
                    class="ct-list-edit"
                    onclick={() => {
                      openThemeEditor(ct)
                    }}
                    aria-label={t('settings_ctEdit') + ' — ' + ct.label}
                  >
                    <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"
                      ><path
                        d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"
                        fill="currentColor"
                      /></svg
                    >
                  </button>
                </div>
              {/each}
              {#if listCustomThemes().length === 0}
                <p class="ct-empty-hint">{t('settings_ctEmpty')}</p>
              {/if}
            </div>
            <input
              type="file"
              accept="application/json,.json"
              bind:this={themeFileEl}
              onchange={onThemeFileSelected}
              style="display: none"
            />
            {#if themeImportStatus}
              <p class="import-status" class:import-status--error={themeImportError}>{themeImportStatus}</p>
            {/if}
          {:else if section === 'chat'}
            <h3 class="section-title">{t('settings_chat')}</h3>
            {@render toggleRow('show-chat-label', t('settings_showChat'), '', settings.chatVisible, () =>
              settings.toggleChatVisible(),
            )}
            {@render toggleRow('chat-timestamps-label', t('settings_chatTimestamps'), '', settings.chatTimestamps, () =>
              settings.toggleChatTimestamps(),
            )}
            <div class="subgroup-label">{t('settings_features')}</div>
            {@render toggleRow(
              'chat-notices-sub-label',
              t('settings_noticesSub'),
              t('settings_noticesSubHint'),
              settings.chatNoticesSub,
              () => settings.toggleChatNoticesSub(),
            )}
            {@render toggleRow(
              'chat-notices-gift-label',
              t('settings_noticesGift'),
              t('settings_noticesGiftHint'),
              settings.chatNoticesGift,
              () => settings.toggleChatNoticesGift(),
            )}
            {@render toggleRow(
              'chat-notices-raid-label',
              t('settings_noticesRaid'),
              t('settings_noticesRaidHint'),
              settings.chatNoticesRaid,
              () => settings.toggleChatNoticesRaid(),
            )}
            {@render toggleRow(
              'chat-notices-announcement-label',
              t('settings_noticesAnnouncement'),
              t('settings_noticesAnnouncementHint'),
              settings.chatNoticesAnnouncement,
              () => settings.toggleChatNoticesAnnouncement(),
            )}
            {@render toggleRow(
              'chat-notices-streak-label',
              t('settings_noticesStreak'),
              t('settings_noticesStreakHint'),
              settings.chatNoticesStreak,
              () => settings.toggleChatNoticesStreak(),
            )}
            {@render toggleRow(
              'chat-roomstate-label',
              t('settings_chatMode'),
              t('settings_chatModeHint'),
              settings.chatRoomstate,
              () => settings.toggleChatRoomstate(),
            )}
            {@render toggleRow(
              'chat-moderation-label',
              t('settings_moderation'),
              t('settings_moderationHint'),
              settings.chatModeration,
              () => settings.toggleChatModeration(),
            )}
            {@render toggleRow('chat-bits-label', t('settings_bits'), t('settings_bitsHint'), settings.chatBits, () =>
              settings.toggleChatBits(),
            )}
            {@render toggleRow(
              'chat-pinned-label',
              t('settings_chatPinned'),
              t('settings_chatPinnedHint'),
              settings.chatPinned,
              () => settings.toggleChatPinned(),
            )}
            <div class="subgroup-label">
              {t('settings_mutedUsers')} <span class="mute-count">{settings.mutedUsers.length || ''}</span>
            </div>
            <div class="mute-input-row">
              <span class="mention-prefix" aria-hidden="true">@</span>
              <input
                type="text"
                class="mention-input mute-input"
                placeholder={t('settings_mutePlaceholder')}
                value={muteInput}
                oninput={(e) => {
                  muteInput = (e.currentTarget as HTMLInputElement).value
                }}
                onkeydown={onMuteInputKeydown}
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                maxlength="25"
                aria-label={t('settings_addMuteAria')}
              />
              <button type="button" class="mute-add" onclick={addMuted} disabled={!muteInput.trim()}>{t('add')}</button>
            </div>
            {#if muteStatus}
              <p class="mute-status" role="status">{muteStatus}</p>
            {/if}
            {#if settings.mutedUsers.length > 0}
              <ul class="mute-list" role="list">
                {#each settings.mutedUsers as name (name)}
                  <li class="mute-item">
                    <span class="mute-name" title={`@${name}`}>@{name}</span>
                    <button
                      type="button"
                      class="mute-remove"
                      onclick={() => removeMuted(name)}
                      aria-label={t('settings_unmute', { name })}>×</button
                    >
                  </li>
                {/each}
              </ul>
            {/if}
            <div class="subgroup-label">{t('settings_yourUsername')}</div>
            <div class="mention-row">
              <div class="mention-input-wrap">
                <span class="mention-prefix" aria-hidden="true">@</span>
                <input
                  id="mention-username-input"
                  type="text"
                  class="mention-input"
                  placeholder={t('settings_mentionPlaceholder')}
                  value={settings.mentionUsername}
                  oninput={(e) => settings.setMentionUsername((e.currentTarget as HTMLInputElement).value)}
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                  maxlength="25"
                  aria-describedby="mention-help"
                />
              </div>
              <p class="mention-help" id="mention-help">
                {#if !settings.mentionUsername}
                  {t('settings_mentionHelpEmpty')}
                {:else}
                  {t('settings_mentionHelpSet', { name: settings.mentionUsername })}
                {/if}
              </p>
            </div>
          {:else if section === 'playback'}
            <h3 class="section-title">{t('settings_sectionPlayback')}</h3>
            {@render toggleRow(
              'low-latency-label',
              t('settings_lowLatency'),
              t('settings_lowLatencyHint'),
              settings.lowLatency,
              () => settings.toggleLowLatency(),
            )}
            {#if mpvAvailable || settings.mpvEngine}
              <!-- With the engine ON but the surface down, the row stays
                   interactive so the toggle can be switched back off, and
                   the Rust reason replaces the hint (the player has already
                   fallen back to hls.js on its own). -->
              {@render toggleRow(
                'mpv-engine-label',
                t('settings_mpvEngine'),
                mpvAvailable || !mpvUnavailableReason ? t('settings_mpvEngineHint') : mpvUnavailableReason,
                settings.mpvEngine,
                () => settings.toggleMpvEngine(),
              )}
              {#if settings.mpvEngine && mpvAvailable}
                <div class="hwdec-row">
                  <span class="toggle-label" id="mpv-hwdec-label">{t('settings_mpvHwdec')}</span>
                  <div class="lang-grid" role="radiogroup" aria-labelledby="mpv-hwdec-label">
                    {#each hwdecChoices as hw (hw)}
                      <button
                        type="button"
                        class="lang-btn"
                        class:lang-btn--active={settings.mpvHwdec === hw}
                        role="radio"
                        aria-checked={settings.mpvHwdec === hw}
                        onclick={() => settings.setMpvHwdec(hw)}>{hw}</button
                      >
                    {/each}
                  </div>
                </div>
              {/if}
            {:else if mpvUnavailableReason}
              <!-- Engine OFF and the build can't run it (stub build, or the
                   GL provider missing): show WHY instead of hiding the row
                   (a hidden row is indistinguishable from a default build
                   and gives the user nothing to act on). -->
              <div class="toggle-row toggle-row--disabled">
                <span class="toggle-label" id="mpv-engine-label">
                  {t('settings_mpvEngine')}
                  <span class="toggle-hint">{mpvUnavailableReason}</span>
                </span>
                <span class="toggle" aria-disabled="true" aria-labelledby="mpv-engine-label">
                  <span class="toggle-knob"></span>
                </span>
              </div>
            {/if}
            {@render toggleRow(
              'keep-awake-label',
              t('settings_keepAwake'),
              t('settings_keepAwakeHint'),
              settings.keepAwake,
              () => settings.toggleKeepAwake(),
            )}
            <div class="subgroup-label">{t('settings_sleepTimer')}</div>
            <div class="seg" role="group" aria-label={t('settings_sleepDurationAria')}>
              <button
                type="button"
                class="seg-btn"
                class:seg-btn--active={!sleepTimer.armed}
                aria-pressed={!sleepTimer.armed}
                onclick={cancelSleep}>{t('off')}</button
              >
              {#each SLEEP_PRESETS as preset (preset)}
                <button
                  type="button"
                  class="seg-btn"
                  class:seg-btn--active={sleepTimer.armed && sleepTimer.armedMinutes === preset}
                  aria-pressed={sleepTimer.armed && sleepTimer.armedMinutes === preset}
                  onclick={() => armSleep(preset)}>{preset}m</button
                >
              {/each}
            </div>
            <div class="sleep-custom-row">
              <input
                type="number"
                class="sleep-custom-input"
                placeholder={t('settings_sleepCustomPlaceholder')}
                min={SLEEP_CUSTOM_MIN}
                max={SLEEP_CUSTOM_MAX}
                step="1"
                value={sleepCustom}
                oninput={(e) => {
                  sleepCustom = (e.currentTarget as HTMLInputElement).value
                  sleepCustomError = ''
                }}
                onkeydown={onSleepCustomKeydown}
                aria-label={t('settings_sleepCustomAria')}
              />
              <span class="sleep-custom-unit">{t('settings_sleepCustomUnit')}</span>
              <button type="button" class="mute-add" onclick={armCustomSleep} disabled={parsedCustomMinutes() === null}
                >{t('set')}</button
              >
            </div>
            {#if sleepCustomError}
              <p class="sleep-custom-error" role="status">{sleepCustomError}</p>
            {/if}
            {#if sleepTimer.armed}
              <div class="sleep-armed-row">
                <span class="sleep-armed-text">
                  {t('settings_sleepStopsIn', { time: formatSleepRemaining(sleepTimer.remainingMs) })}
                </span>
                <button type="button" class="sleep-cancel" onclick={cancelSleep}>{t('cancel')}</button>
              </div>
            {:else}
              <p class="sleep-help">{t('settings_sleepHelp')}</p>
            {/if}
          {:else if section === 'general'}
            <h3 class="section-title">{t('settings_sectionGeneral')}</h3>
            {@render toggleRow(
              'close-to-tray-label',
              t('settings_closeToTray'),
              t('settings_closeToTrayHint'),
              settings.closeToTray,
              () => settings.toggleCloseToTray(),
            )}
            {#if platformOs === 'linux'}
              <div class="hwdec-row">
                <span class="toggle-label" id="tray-icon-label">{t('settings_trayIcon')}</span>
                <div class="lang-grid" role="radiogroup" aria-labelledby="tray-icon-label">
                  {#each TRAY_ICONS as icon (icon)}
                    <button
                      type="button"
                      class="lang-btn"
                      class:lang-btn--active={settings.trayIcon === icon}
                      role="radio"
                      aria-checked={settings.trayIcon === icon}
                      onclick={() => settings.setTrayIcon(icon)}>{t(TRAY_ICON_LABELS[icon])}</button
                    >
                  {/each}
                </div>
              </div>
            {/if}
            {@render toggleRow(
              'check-updates-label',
              t('settings_checkUpdates'),
              t('settings_checkUpdatesHint'),
              settings.checkUpdates,
              () => settings.toggleCheckUpdates(),
            )}
            {@render toggleRow(
              'media-channel-label',
              t('settings_mediaChannel'),
              t('settings_mediaChannelHint'),
              settings.mediaChannel,
              () => settings.toggleMediaChannel(),
            )}
            {@render toggleRow('kick-label', t('settings_kick'), t('settings_kickHint'), settings.kickEnabled, () =>
              settings.toggleKickEnabled(),
            )}
            <div class="subgroup-label">{t('settings_language')}</div>
            <div class="lang-grid" role="radiogroup" aria-label={t('settings_language')}>
              {#each LOCALES as loc (loc.id)}
                <button
                  type="button"
                  class="lang-btn"
                  class:lang-btn--active={getLocale() === loc.id}
                  role="radio"
                  aria-checked={getLocale() === loc.id}
                  onclick={() => setLocale(loc.id)}>{loc.label}</button
                >
              {/each}
            </div>
          {:else if section === 'favorites'}
            <h3 class="section-title">{t('settings_sectionFavorites')}</h3>
            <div class="subgroup-label">{t('settings_favSort')}</div>
            <div class="seg" role="radiogroup" aria-label={t('settings_favSortMode')}>
              <button
                type="button"
                class="seg-btn"
                class:seg-btn--active={settings.sortMode === 'auto'}
                role="radio"
                aria-checked={settings.sortMode === 'auto'}
                onclick={() => settings.setSortMode('auto')}>{t('settings_sortAuto')}</button
              >
              <button
                type="button"
                class="seg-btn"
                class:seg-btn--active={settings.sortMode === 'manual'}
                role="radio"
                aria-checked={settings.sortMode === 'manual'}
                onclick={() => settings.setSortMode('manual')}>{t('settings_sortManual')}</button
              >
            </div>
            {#if settings.sortMode === 'auto'}
              <p class="sort-hint">{t('settings_sortAutoHint')}</p>
            {/if}
            <div class="subgroup-label">{t('settings_favBackup')}</div>
            <div class="seg" role="group" aria-label={t('settings_backupGroup')}>
              <button type="button" class="seg-btn" onclick={triggerImport} aria-label={t('settings_importAria')}>
                <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                  <path d="M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z" fill="currentColor" />
                </svg>
                <span style="margin-left: 6px;">{t('import')}</span>
              </button>
              <button
                type="button"
                class="seg-btn"
                onclick={exportFavorites}
                disabled={favoritesCount === 0}
                aria-label={t(favoritesCount === 1 ? 'settings_exportAriaOne' : 'settings_exportAriaMany', {
                  n: favoritesCount,
                })}
              >
                <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                  <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" fill="currentColor" />
                </svg>
                <span style="margin-left: 6px;"
                  >{t('exportLabel')}{favoritesCount > 0 ? ` (${favoritesCount})` : ''}</span
                >
              </button>
            </div>
            <input
              type="file"
              accept="application/json,.json"
              bind:this={fileInputEl}
              onchange={onFileSelected}
              style="display: none"
            />
            {#if importStatus}
              <p class="import-status" class:import-status--error={importError}>
                {importStatus}
              </p>
            {/if}
          {:else if section === 'changelog'}
            <h3 class="section-title">{t('settings_sectionChangelog')}</h3>
            <VersionLog />
          {:else if section === 'shortcuts'}
            <h3 class="section-title">{t('shortcuts_title')}</h3>
            <ShortcutsList />
          {/if}
        </div>
      </div>
    </div>
  {/if}

  {#if themeEditorFor !== undefined}
    <CustomThemeEditor
      theme={themeEditorFor}
      onclose={() => {
        themeEditorFor = undefined
      }}
    />
  {/if}
</div>

<style>
  .settings-wrap {
    position: relative;
    flex: 0 0 auto;
  }

  .settings-btn {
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

  .settings-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .settings-btn[aria-expanded='true'] {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  /* ---- modal shell (About-sized, centered, with backdrop) ---- */
  .settings-backdrop {
    position: fixed;
    inset: 0;
    background: var(--bg-overlay-strong);
    z-index: 1000;
    transition: opacity 160ms;
  }

  .settings-backdrop--clear {
    opacity: 0;
  }

  .settings-modal {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 1001;
    /* FIXED size for every section: switching
       sections must not resize the window. The height matches the Playback
       pane's content (the tallest commonly-used section fits without
       scrolling; taller panes — e.g. Chat with a full mute list — scroll in
       place); the width grew a little past the old 480px. Still capped by
       the same viewport formula so short windows keep the modal on-screen. */
    /* --ui-zoom divides ONLY the viewport-unit term, never the px arms:
       on macOS a px length under documentElement zoom paints at zoom × its
       css size (same as Windows/Linux), so dividing px too would shrink the
       box to design size while its zoom-scaled content overflows it — the
       "Settings renders much smaller on macOS" bug (2026-09-18). Viewport
       units are the one thing WKWebView does NOT rescale with the zoom;
       only they need the divisor. With the var at its 1 fallback
       (Linux/Windows) the calc is identical to the bare form. */
    width: min(520px, calc(100vw / var(--ui-zoom, 1) - 32px));
    height: min(400px, calc(100vh / var(--ui-zoom, 1) - 64px));
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: var(--shadow-menu);
    color: var(--text-primary);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    animation: modal-in 150ms ease-out;
  }

  @keyframes modal-in {
    from {
      opacity: 0;
      transform: translate(-50%, -50%) scale(0.97);
    }
    to {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
    }
  }

  .settings-head {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 10px 10px 18px;
  }

  .settings-title {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .settings-close {
    width: 26px;
    height: 26px;
    border-radius: 4px;
    background: transparent;
    border: 1px solid transparent;
    color: var(--text-secondary);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }

  .settings-close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  /* ---- two-pane frame: section sidebar + scrollable content ---- */
  .settings-frame {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
  }

  .settings-nav {
    flex: 0 0 142px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 2px 8px 12px 10px;
    border-right: 1px solid var(--border);
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .settings-nav-item {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 7px 9px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 12.5px;
    font-weight: 600;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    position: relative;
    transition:
      background 150ms,
      color 150ms;
  }

  .settings-nav-item:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .settings-nav-item--active {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .settings-nav-item--active::before {
    content: '';
    position: absolute;
    left: 0;
    top: 6px;
    bottom: 6px;
    width: 3px;
    border-radius: 2px;
    background: var(--accent);
  }

  .settings-nav-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .settings-content {
    flex: 1 1 auto;
    min-width: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 2px 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  /* Under the FIXED modal height the flex column would otherwise COMPRESS
     its children (flex-shrink defaults to 1) instead of overflowing — the
     "sleep timer / theme list / custom-themes button truncated and
     unreachable" regression. Children keep their natural height; the
     container then genuinely overflows and scrolls. */
  .settings-content > * {
    flex-shrink: 0;
  }

  .section-title {
    margin: 4px 0 2px;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  /* Label separating setting groups inside a section pane. */
  .subgroup-label {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-dim);
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--border);
  }

  .swatches {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    grid-template-columns: repeat(auto-fit, minmax(40px, 1fr));
    gap: 6px;
    /* A theme group's swatches (34 in the solid one) would blow the modal
       past its cap — bound each grid so it scrolls IN PLACE instead (the
       modal stays compact and the groups below stay reachable). */
    max-height: 240px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .swatch {
    border: 1px solid var(--border);
    border-radius: 6px;
    background: transparent;
    padding: 6px 4px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    cursor: pointer;
    transition:
      border-color 150ms,
      background 150ms;
  }

  .swatch:hover {
    background: var(--bg-hover);
  }

  .swatch--active {
    border-color: var(--accent);
    background: var(--bg-hover);
  }

  .swatch-color {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 1px solid var(--border);
  }

  .swatch-label {
    font-size: 10px;
    color: var(--text-secondary);
    font-weight: 600;
  }

  .swatch--active .swatch-label {
    color: var(--text-primary);
  }

  /* Theme group headers: a disclosure row per group (solid / gradient /
     animated) above its swatch grid. */
  .theme-group-head {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 4px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }
  .theme-group-head:hover {
    color: var(--text-primary);
    background: var(--bg-hover-faint);
  }
  .theme-group-head:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .theme-group-chevron {
    flex: 0 0 auto;
    transition: transform 150ms;
  }
  .theme-group-head[aria-expanded='true'] .theme-group-chevron {
    transform: rotate(90deg);
  }
  .theme-group-count {
    margin-left: auto;
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
  }

  /* Animated themes' swatches: a light drifts over the gradient while the
     swatch is hovered, focused or the active pick. */
  .swatch-color--motion {
    position: relative;
    overflow: hidden;
  }
  .swatch-color--motion::before {
    content: '';
    position: absolute;
    inset: -40%;
    background: radial-gradient(30% 30% at 35% 40%, rgb(255 255 255 / 35%), transparent 70%);
    pointer-events: none;
  }
  .swatch:is(:hover, :focus-visible, .swatch--active) .swatch-color--motion::before {
    animation: swatch-drift 6s ease-in-out infinite alternate;
  }
  @keyframes swatch-drift {
    from {
      transform: translate(-14%, -10%);
    }
    to {
      transform: translate(18%, 14%);
    }
  }

  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    cursor: pointer;
    user-select: none;
  }

  .toggle-label {
    font-size: 13px;
    color: var(--text-primary);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .toggle-hint {
    font-size: 11px;
    color: var(--text-dim);
    font-weight: 400;
  }

  .toggle {
    flex: 0 0 auto;
    width: 32px;
    height: 18px;
    border-radius: 999px;
    background: var(--track);
    position: relative;
    cursor: pointer;
    transition: background 150ms;
  }

  .toggle--on {
    background: var(--accent);
  }

  .toggle-knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--text-primary);
    transition: transform 150ms;
  }

  .toggle--on .toggle-knob {
    transform: translateX(14px);
  }

  .mention-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  /* A setting with a few short choices (tray icon, hwdec): label above a
     wrapped pill radiogroup. */
  .hwdec-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px 0;
  }

  /* Flagged build whose mpv surface failed to init — the hint carries the
     Rust-side reason; the row is inert. */
  .toggle-row--disabled {
    opacity: 0.55;
    pointer-events: none;
  }

  .mention-input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  .mention-prefix {
    position: absolute;
    left: 8px;
    color: var(--text-dim);
    font-size: 13px;
    font-weight: 600;
    pointer-events: none;
  }

  .mention-input {
    width: 100%;
    padding: 6px 8px 6px 22px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 13px;
    font-family: inherit;
    transition:
      border-color 150ms,
      background 150ms;
  }

  .mention-input::placeholder {
    color: var(--text-dim);
  }

  .mention-input:hover {
    border-color: var(--track-hover);
  }

  .mention-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .mention-help {
    margin: 2px 0 0;
    font-size: 11px;
    color: var(--text-dim);
  }

  .mute-count {
    font-size: 10px;
    color: var(--text-dim);
    font-weight: 600;
    margin-left: 2px;
  }

  .mute-input-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .mute-input-row .mention-prefix {
    position: absolute;
    left: 8px;
  }

  .mute-input {
    flex: 1 1 auto;
    width: auto;
  }

  .mute-add {
    flex: 0 0 auto;
    padding: 6px 10px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms,
      border-color 150ms;
  }

  .mute-add:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--text-primary);
    border-color: var(--accent);
  }

  .mute-add:disabled {
    color: var(--text-dim);
    cursor: not-allowed;
    opacity: 0.6;
  }

  .mute-status {
    margin: 0;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .mute-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 132px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .mute-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 3px 6px;
    border-radius: 4px;
    transition: background 150ms;
  }

  .mute-item:hover {
    background: var(--bg-hover);
  }

  .mute-name {
    font-size: 12px;
    color: var(--text-primary);
    font-family: 'Menlo', 'Consolas', monospace;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mute-remove {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 3px;
    background: transparent;
    color: var(--text-dim);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms;
  }

  .mute-remove:hover {
    background: var(--bg-hover);
    color: var(--live);
  }

  .sleep-armed-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 2px;
  }

  .sleep-armed-text {
    font-size: 12px;
    color: var(--text-primary);
  }

  .sleep-cancel {
    flex: 0 0 auto;
    padding: 4px 10px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms,
      border-color 150ms;
  }

  .sleep-cancel:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
    border-color: var(--accent);
  }

  .sleep-help {
    margin: 2px 0 0;
    font-size: 11px;
    color: var(--text-dim);
  }

  .sort-hint {
    margin: 2px 0 0;
    font-size: 11px;
    color: var(--text-dim);
  }

  .sleep-custom-row {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 2px;
  }

  .sleep-custom-input {
    flex: 1 1 auto;
    width: auto;
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 13px;
    font-family: inherit;
    font-variant-numeric: tabular-nums;
    transition:
      border-color 150ms,
      background 150ms;
  }

  .sleep-custom-input:hover {
    border-color: var(--track-hover);
  }

  .sleep-custom-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .sleep-custom-unit {
    flex: 0 0 auto;
    font-size: 11px;
    color: var(--text-dim);
    font-weight: 600;
  }

  .sleep-custom-error {
    margin: 0;
    font-size: 11px;
    color: var(--live);
  }

  .seg {
    display: flex;
    border: 1px solid var(--border);
    border-radius: 4px;
    overflow: hidden;
  }

  /* A row of the theme extras: label above its control. */
  .extra-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px 0;
  }

  .seg-btn {
    flex: 1 1 0;
    min-width: 0;
    padding: 6px 8px;
    border: none;
    border-right: 1px solid var(--border);
    background: transparent;
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms;
  }

  .seg-btn:last-child {
    border-right: none;
  }

  /* Too many choices for one row: three to a row. */
  .seg--grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .seg--grid .seg-btn:nth-child(3n) {
    border-right: none;
  }

  .seg--grid .seg-btn:nth-child(-n + 3) {
    border-bottom: 1px solid var(--border);
  }

  .seg-btn:hover:not(.seg-btn--active) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .seg-btn--active {
    background: var(--accent);
    color: var(--on-accent);
  }

  .seg-btn:is([disabled], [aria-disabled='true']) {
    color: var(--text-dim);
    cursor: not-allowed;
    opacity: 0.7;
  }

  .seg-btn:is([disabled], [aria-disabled='true']):hover {
    background: transparent;
    color: var(--text-dim);
  }

  .seg-btn svg {
    flex: 0 0 auto;
    display: inline-block;
    vertical-align: -2px;
  }

  .import-status {
    margin: 0;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .import-status--error {
    color: var(--live);
  }

  .scale-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .scale-value {
    font-size: 12px;
    font-weight: 700;
    color: var(--accent);
    font-variant-numeric: tabular-nums;
  }

  /* The draggable scale line: 20px hit strip, 3px track, a tick dot per
     preset stop and a knob that snaps between stops. The whole strip is the
     drag surface (pointer capture keeps moves flowing outside it). */
  .scale-line {
    position: relative;
    height: 20px;
    margin-top: 6px;
    cursor: pointer;
    touch-action: none;
    outline: none;
  }

  .scale-line:focus-visible {
    border-radius: 4px;
    box-shadow: 0 0 0 2px var(--accent);
  }

  .scale-track {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 3px;
    transform: translateY(-50%);
    border-radius: 2px;
    background: var(--border);
  }

  .scale-fill {
    position: absolute;
    left: 0;
    top: 50%;
    height: 3px;
    transform: translateY(-50%);
    border-radius: 2px;
    background: var(--accent);
    pointer-events: none;
  }
  :global(:root[data-gradient]) .scale-fill {
    background: var(--progress-fill);
  }

  .scale-tick {
    position: absolute;
    top: 50%;
    width: 6px;
    height: 6px;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: var(--text-dim);
    pointer-events: none;
    transition: background 150ms;
  }

  .scale-tick--active {
    background: var(--accent);
  }

  .scale-knob {
    position: absolute;
    top: 50%;
    width: 14px;
    height: 14px;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: var(--bg-app);
    border: 2px solid var(--accent);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.35);
    pointer-events: none;
    transition: transform 120ms;
  }

  .scale-line:hover .scale-knob,
  .scale-line--drag .scale-knob {
    transform: translate(-50%, -50%) scale(1.15);
  }

  .scale-labels {
    position: relative;
    height: 14px;
    margin-top: 2px;
    pointer-events: none;
  }

  .scale-label {
    position: absolute;
    transform: translateX(-50%);
    font-size: 9px;
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
  }

  .scale-label--active {
    color: var(--text-primary);
    font-weight: 700;
  }

  /* A native range in the scale line's look. */
  .live-range {
    appearance: none;
    -webkit-appearance: none;
    width: 100%;
    height: 20px;
    margin: 0;
    background: transparent;
    cursor: pointer;
    outline: none;
  }
  .live-range:disabled {
    cursor: default;
    opacity: 0.45;
  }
  .live-range:focus-visible {
    border-radius: 4px;
    box-shadow: 0 0 0 2px var(--accent);
  }
  .live-range::-webkit-slider-runnable-track {
    height: 3px;
    border-radius: 2px;
    background:
      var(--progress-fill, linear-gradient(var(--accent), var(--accent))) 0 0 / var(--fill) 100% no-repeat,
      var(--border);
  }
  .live-range::-webkit-slider-thumb {
    appearance: none;
    -webkit-appearance: none;
    width: 14px;
    height: 14px;
    margin-top: -5.5px;
    box-sizing: border-box;
    border-radius: 50%;
    background: var(--bg-app);
    border: 2px solid var(--accent);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.35);
  }

  .scale-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 4px;
  }

  .scale-foot-label {
    font-size: 10px;
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
  }

  .scale-reset {
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    cursor: pointer;
    padding: 2px 6px;
    border-radius: 3px;
    transition:
      background 150ms,
      color 150ms;
  }

  .scale-reset:hover:not(:disabled, [aria-disabled='true']) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .scale-reset:is(:disabled, [aria-disabled='true']) {
    color: var(--text-dim);
    cursor: default;
    opacity: 0.6;
  }

  /* EQUAL 3-column grid: every button is the same width (1fr), nothing can
     stretch, and a short last row (Português was the 5th language) keeps
     COLUMN width instead of growing across it — a lone flex item in a
     wrapped flex line filled the whole row (tried and rejected). 3 columns
     × ~160px fit the widest label (Português ≈ 100px) with room to spare;
     the hwdec picker (2–3 short choices) shares the classes on purpose. */
  .lang-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
  }

  .lang-btn {
    border: 1px solid var(--border);
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 600;
    padding: 6px 8px;
    cursor: pointer;
    transition:
      background 150ms,
      color 150ms,
      border-color 150ms;
  }

  .lang-btn:hover:not(.lang-btn--active) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .lang-btn--active {
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent);
  }

  /* ---- custom themes list ---- */
  /* Bounded like the swatch grid: many custom themes scroll in place. */
  .ct-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 150px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .ct-list-row {
    display: flex;
    align-items: center;
    gap: 2px;
    border-radius: 5px;
  }
  .ct-list-row--active {
    background: var(--bg-hover);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .ct-list-apply {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 7px;
    border: none;
    background: transparent;
    color: var(--text-primary);
    font-size: 12px;
    font-family: inherit;
    padding: 5px 7px;
    cursor: pointer;
    text-align: left;
  }
  .ct-list-apply:hover {
    background: var(--bg-hover-faint);
  }
  .ct-list-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ct-list-edit {
    flex: 0 0 auto;
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-dim);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .ct-list-edit:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .ct-empty-hint {
    margin: 0;
    font-size: 11px;
    color: var(--text-dim);
  }
</style>
