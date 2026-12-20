<script lang="ts" module>
  // The list's entrance plays once per app run: on the sidebar's first mount,
  // never again when it remounts later.
  let entrancePlayed = false
  function takeEntrance(): boolean {
    const first = !entrancePlayed
    entrancePlayed = true
    return first
  }
</script>

<script lang="ts">
  import { picture } from './outside'
  import { onMount, tick, untrack } from 'svelte'
  import {
    collabBadge,
    favoritesStore,
    isValidChannelName,
    MAX_FAVORITES,
    normalizeChannelName,
    type FavoriteStatus,
    type LiveStatus,
  } from './favorites.svelte'
  import { settings } from './settings.svelte.ts'
  import { tooltip } from './tooltip.ts'
  import { t } from './i18n/index.svelte'
  import { formatCompact, timeAgo } from './format'
  import BarEdge from './BarEdge.svelte'
  import BarLayer from './BarLayer.svelte'
  import PlatformSwitch from './PlatformSwitch.svelte'
  import { channelLabel, kickKey, type Platform } from './channel-name'
  import { platformRing } from './platform-mark'

  interface Props {
    currentChannel: string | null
    onselect: (channel: string) => void
    iconsOnly?: boolean
    zoomK?: number
  }

  const { currentChannel, onselect, iconsOnly = false, zoomK = 1 }: Props = $props()

  const store = favoritesStore
  let statuses: FavoriteStatus[] = $state([])
  let hoveredName: string | null = $state(null)
  let draggingName: string | null = $state(null)
  let dragOverName: string | null = $state(null)
  // Which edge of the hovered row the drop line is drawn on (pointer in the
  // bottom half → below). reorder() inserts at exactly that edge, so the drop
  // can never land somewhere the line didn't show.
  let dragOverBelow = $state(false)
  let addMenuOpen = $state(false)
  let addInput = $state('')
  let addError = $state('')
  let addPlatform = $state<Platform>('twitch')
  let addInputEl: HTMLInputElement | null = $state(null)

  // Hover tooltip — only active in icons-only mode. Lives outside the
  // .sidebar-list (which has overflow: auto and would clip the tooltip).
  // Positioned with `position: fixed` so it escapes any overflow clipping;
  // because it lives in the zoomed tree, it scales with the UI scale.
  let tooltipFav: { name: string; status: LiveStatus; rect: DOMRect; lastFetched: number | null } | null = $state(null)
  let favTooltipEl: HTMLElement | null = $state(null)
  let favTooltipPos = $state({ left: 0, top: 0 })

  $effect(() => {
    if (!tooltipFav || !favTooltipEl) return
    void zoomK // reposition if the zoom factor changed while up
    const target = tooltipFav.rect
    const tip = favTooltipEl.getBoundingClientRect()
    // Visual viewport bounds (same visual space as the rects); see App.svelte
    // for why we use the documentElement rect instead of window.innerWidth.
    const root = document.documentElement.getBoundingClientRect()
    const vw = root.width
    const vh = root.height
    const m = 8
    const k = zoomK || 1
    let left = target.right + m
    let top = target.top + target.height / 2
    if (left + tip.width > vw - m) {
      const flipped = target.left - tip.width - m
      left = flipped >= m ? flipped : vw - tip.width - m
    }
    const halfH = tip.height / 2
    if (top - halfH < m) top = m + halfH
    else if (top + halfH > vh - m) top = vh - m - halfH
    favTooltipPos = { left: left / k, top: top / k }
  })

  function showTooltip(e: MouseEvent, name: string, status: LiveStatus): void {
    const fav = store.getStatus(name)
    tooltipFav = {
      name,
      status,
      rect: (e.currentTarget as HTMLElement).getBoundingClientRect(),
      lastFetched: fav?.lastFetched ?? null,
    }
  }
  function hideTooltip(): void {
    tooltipFav = null
  }

  // Entrance: on the first mount of an app run the header fades and rises
  // in, then the rows follow one by one from the top. The class drops once
  // the cascade has finished, so rows added or remounted later simply
  // appear. ENTRANCE_MS covers the last row: its 120ms wait plus 14 steps
  // of 45ms, the 520ms run, and some slack.
  //
  // Each row's slot in the cascade is fixed by name from the first snapshot
  // (entranceSlots). The first status poll lands about a second in and
  // re-sorts live channels to the top: a slot read from the live index
  // would shift a finished row's delay and run it again, and a keyed move
  // restarts a row's CSS animation. So the first change of row order ends
  // the entrance in the same update that moves the rows; rows still
  // arriving then simply settle in place.
  const ENTRANCE_MS = 1500
  const ENTRANCE_LAST_SLOT = 14
  let entrance = $state(takeEntrance())
  const entranceSlots = new Map<string, number>()
  let entranceOrder: string | null = null

  function trackEntranceOrder(next: FavoriteStatus[]): void {
    if (!entrance) return
    const order = next.map((f) => f.name).join('\n')
    if (entranceOrder === null) {
      entranceOrder = order
      next.forEach((f, i) => entranceSlots.set(f.name, Math.min(i, ENTRANCE_LAST_SLOT)))
    } else if (order !== entranceOrder) {
      entrance = false
    }
  }
  onMount(() => {
    if (!entrance) return
    const timer = setTimeout(() => (entrance = false), ENTRANCE_MS)
    return () => clearTimeout(timer)
  })

  onMount(() => {
    // Polling is started once by App's onMount (favorites must refresh even
    // when the sidebar is not mounted — theater mode / hidden mode); the
    // sidebar only subscribes to the snapshots here.
    const unsubscribe = store.subscribe((s) => {
      trackEntranceOrder(s)
      noteRowOrder(s)
      statuses = s
    })
    return unsubscribe
  })

  // ---- Rows glide to their new place when the order changes ----------------
  // The old positions are read right before the new order renders, the new
  // ones right after, and each row that moved starts offset by the difference.
  // The offset runs through a registered number for the reason the entrance
  // does (see the styles): a transform of its own would make WebKit blink the
  // row for a frame when it ends.
  const GLIDE_MS = 420
  let listEl = $state<HTMLElement | null>(null)
  let rowTops: Map<string, number> | null = null
  let glideTimer: ReturnType<typeof setTimeout> | null = null
  let rowOrder = ''

  function measureRows(): Map<string, number> {
    const tops = new Map<string, number>()
    for (const row of listEl?.querySelectorAll<HTMLElement>('.fav') ?? []) {
      if (row.dataset.favName) tops.set(row.dataset.favName, row.getBoundingClientRect().top)
    }
    return tops
  }

  function noteRowOrder(next: FavoriteStatus[]): void {
    const order = next.map((f) => f.name).join('\n')
    const changed = rowOrder !== '' && order !== rowOrder
    rowOrder = order
    if (!changed || !listEl || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    rowTops = measureRows()
    void tick().then(glideRows)
  }

  function glideRows(): void {
    const before = rowTops
    rowTops = null
    const list = listEl
    if (!before || !list) return
    // Ends a glide still running (its offsets are in the positions read before
    // the new order) so the rows measure at their real places.
    list.classList.remove('sidebar-list--glide')
    for (const row of list.querySelectorAll<HTMLElement>('.fav')) row.style.removeProperty('--fav-shift')
    const view = list.getBoundingClientRect()
    const k = zoomK || 1
    const moved: HTMLElement[] = []
    for (const row of list.querySelectorAll<HTMLElement>('.fav')) {
      const name = row.dataset.favName
      const from = name ? before.get(name) : undefined
      if (from === undefined) continue
      const r = row.getBoundingClientRect()
      const delta = from - r.top
      // Rows outside the view at both ends have nothing to show.
      const seen = (top: number): boolean => top < view.bottom && top + r.height > view.top
      if (Math.abs(delta) < 1 || (!seen(from) && !seen(r.top))) continue
      row.style.setProperty('--fav-shift', String(+(delta / k).toFixed(2)))
      moved.push(row)
    }
    if (moved.length === 0) return
    void list.offsetHeight
    list.classList.add('sidebar-list--glide')
    for (const row of moved) row.style.setProperty('--fav-shift', '0')
    if (glideTimer) clearTimeout(glideTimer)
    glideTimer = setTimeout(() => {
      glideTimer = null
      list.classList.remove('sidebar-list--glide')
      for (const row of list.querySelectorAll<HTMLElement>('.fav')) row.style.removeProperty('--fav-shift')
    }, GLIDE_MS + 60)
  }
  onMount(() => () => {
    if (glideTimer) clearTimeout(glideTimer)
  })

  // ---- The active channel's marker (animated themes) -----------------------
  // It lives inside the active row, so it follows every sort, scroll and
  // resize by itself. Switching channels glides it in from the old row.
  let markerFrom: number | null = null
  $effect.pre(() => {
    void currentChannel
    untrack(() => {
      const marker = listEl?.querySelector('.fav-marker')
      markerFrom = marker ? marker.getBoundingClientRect().top : null
    })
  })
  function glideMarker(el: HTMLElement): void {
    const from = markerFrom
    markerFrom = null
    if (from === null || typeof el.animate !== 'function') return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const dy = (from - el.getBoundingClientRect().top) / (zoomK || 1)
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
      duration: 440,
      easing: 'cubic-bezier(0.3, 1.2, 0.4, 1)',
    })
  }

  function removeFav(name: string, e: Event): void {
    e.stopPropagation()
    store.remove(name)
  }

  async function openAddMenu(): Promise<void> {
    addMenuOpen = true
    addError = ''
    addInput = ''
    await tick()
    addInputEl?.focus()
  }

  function closeAddMenu(): void {
    addMenuOpen = false
    addError = ''
    addInput = ''
  }

  function submitAdd(e: Event): void {
    e.preventDefault()
    const raw = addInput
    if (!raw.trim()) return
    const typed = normalizeChannelName(raw)
    // Kick usernames are typed with the `_` their slug replaces.
    const onKick = settings.kickEnabled && addPlatform === 'kick'
    const name = onKick ? kickKey(typed.replace(/_/g, '-')) : typed
    if (!isValidChannelName(name)) {
      addError = t('sidebar_invalidChannel')
      return
    }
    if (store.has(name)) {
      addError = t('sidebar_alreadyFavorite')
      return
    }
    if (!store.add(name)) {
      addError = t('sidebar_favoritesLimit', { n: MAX_FAVORITES })
      return
    }
    closeAddMenu()
  }

  function onAddInputKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault()
      closeAddMenu()
    }
  }

  function handleContextMenu(name: string, e: MouseEvent): void {
    e.preventDefault()
    if (confirm(t('sidebar_removeConfirm', { name: channelLabel(name) }))) {
      store.remove(name)
    }
  }

  // ---- Pointer-driven drag-to-reorder --------------------------------------
  // Replaces HTML5 drag-and-drop. In the webview, a native drag started
  // fine but its dragover events stopped reaching the rows once anything
  // about them changed at runtime — no drop indicator, no accepted drop,
  // until an app restart. Pointer events carry no such negotiation: the
  // rows' rects decide the target. The preview is a clone of the row
  // (avatar, name, status info) at row size — the webview's default drag
  // snapshot painted the row oversized.
  const DRAG_THRESHOLD_PX = 4

  let dragCandidate: {
    name: string
    row: HTMLElement
    pointerId: number
    startX: number
    startY: number
  } | null = null
  let dragGhostEl: HTMLElement | null = null
  let dragRects: { name: string; left: number; right: number; top: number; bottom: number }[] = []
  let dragGrabOffset = { x: 0, y: 0 }
  // The browser still fires a click on the capture element after a drag;
  // a completed drag must not also select the row.
  let suppressRowClick = false

  function onRowPointerDown(e: PointerEvent, name: string): void {
    suppressRowClick = false
    if (e.button !== 0) return
    // Plain presses stay plain in Auto sort: no drag, no reorder.
    if (settings.sortMode !== 'manual') return
    const row = e.currentTarget as HTMLElement
    row.setPointerCapture(e.pointerId)
    dragCandidate = { name, row, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY }
  }

  function onRowPointerMove(e: PointerEvent): void {
    const c = dragCandidate
    if (!c || e.pointerId !== c.pointerId) return
    if (!draggingName) {
      if (Math.hypot(e.clientX - c.startX, e.clientY - c.startY) < DRAG_THRESHOLD_PX) return
      startRowDrag(e)
    }
    updateRowDrag(e)
  }

  function onRowPointerUp(e: PointerEvent): void {
    const c = dragCandidate
    if (!c || e.pointerId !== c.pointerId) return
    const wasDragging = draggingName !== null
    const target = dragOverName
    const below = dragOverBelow
    endRowDrag()
    dragCandidate = null
    if (wasDragging) {
      suppressRowClick = true
      if (target && target !== c.name) store.reorder(c.name, target, below)
    }
  }

  function onRowPointerCancel(): void {
    if (!dragCandidate) return
    endRowDrag()
    dragCandidate = null
  }

  function startRowDrag(e: PointerEvent): void {
    const c = dragCandidate
    if (!c) return
    draggingName = c.name
    const rect = c.row.getBoundingClientRect()
    dragGrabOffset = { x: c.startX - rect.left, y: c.startY - rect.top }
    // Snapshot the sibling geometry once: nothing reflows mid-drag (the
    // ghost is fixed-position and the indicator class swaps border for
    // padding, keeping the box size).
    const list = c.row.closest('.sidebar-list')
    dragRects = [...(list?.querySelectorAll<HTMLElement>('.fav') ?? [])]
      .filter((el) => el.dataset.favName)
      .map((el) => {
        const r = el.getBoundingClientRect()
        return { name: el.dataset.favName as string, left: r.left, right: r.right, top: r.top, bottom: r.bottom }
      })
    // The clone keeps the row's scoped classes, so it renders with the row's
    // own styles and full content; only the float overrides are inline.
    // Width in css px: rect is visual space and the ghost paints at zoom ×
    // its css size, so divide by the measured factor.
    const k = zoomK || 1
    const ghost = c.row.cloneNode(true) as HTMLElement
    ghost.dataset.dragGhost = ''
    ghost.inert = true
    const s = ghost.style
    s.position = 'fixed'
    s.left = '0'
    s.top = '0'
    s.width = `${rect.width / k}px`
    s.margin = '0'
    s.zIndex = '3000'
    s.pointerEvents = 'none'
    s.boxShadow = 'var(--shadow-menu)'
    s.opacity = '0.95'
    s.cursor = 'grabbing'
    document.body.appendChild(ghost)
    dragGhostEl = ghost
    document.body.style.cursor = 'grabbing'
    updateRowDrag(e)
  }

  function updateRowDrag(e: PointerEvent): void {
    if (dragGhostEl) {
      // Pointer coordinates are visual space, but the fixed-position ghost
      // lives inside the zoomed tree, where css translate paints at zoom ×
      // its value — divide by the measured factor (the same discipline as
      // the tooltip positioning) or the ghost races ahead of the cursor at
      // any UI scale above 1×. Hit-testing stays visual: rects and pointer
      // coordinates agree there.
      const k = zoomK || 1
      dragGhostEl.style.transform = `translate(${(e.clientX - dragGrabOffset.x) / k}px, ${
        (e.clientY - dragGrabOffset.y) / k
      }px)`
    }
    let hit: string | null = null
    let below = false
    for (const r of dragRects) {
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        if (r.name !== draggingName) {
          hit = r.name
          below = e.clientY > (r.top + r.bottom) / 2
        }
        break
      }
    }
    dragOverName = hit
    dragOverBelow = hit !== null && below
  }

  function endRowDrag(): void {
    draggingName = null
    dragOverName = null
    dragOverBelow = false
    dragRects = []
    dragGhostEl?.remove()
    dragGhostEl = null
    document.body.style.cursor = ''
  }

  function avatarInitial(name: string): string {
    return name.charAt(0).toUpperCase() || '?'
  }

  function avatarBg(name: string): string {
    let h = 0
    for (let i = 0; i < name.length; i++) {
      h = (h * 31 + name.charCodeAt(i)) >>> 0
    }
    const hue = h % 360
    return 'hsl(' + hue + ' 45% 35%)'
  }

  function formatViewers(n: number): string {
    return formatCompact(n)
  }

  function liveInfo(s: LiveStatus): Extract<LiveStatus, { state: 'live' }> | null {
    return s.state === 'live' ? s : null
  }

  function avatarSrc(s: LiveStatus): string | null {
    if ((s.state === 'live' || s.state === 'offline') && s.avatarUrl) return s.avatarUrl
    return null
  }
</script>

<aside class="sidebar edge-host" class:sidebar--icons={iconsOnly} class:sidebar--entrance={entrance}>
  <BarLayer part="side" />
  <BarEdge bar="side" />
  {#if !iconsOnly}
    <div class="sidebar-header">
      <div class="header-row">
        <h2 class="sidebar-title">{t('favorites')}</h2>
        <button
          type="button"
          class="add-fav-btn"
          onclick={addMenuOpen ? closeAddMenu : openAddMenu}
          aria-label={addMenuOpen ? t('sidebar_closeAddFavorite') : t('sidebar_addFavorite')}
          aria-expanded={addMenuOpen}
          use:tooltip={addMenuOpen ? t('close') : t('sidebar_addFavorite')}
        >
          {#if addMenuOpen}
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          {:else}
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          {/if}
        </button>
      </div>
      {#if addMenuOpen}
        <form class="add-fav-form" onsubmit={submitAdd}>
          <input
            bind:this={addInputEl}
            bind:value={addInput}
            type="text"
            class="add-fav-input"
            placeholder={t('sidebar_channelNamePlaceholder')}
            spellcheck="false"
            autocomplete="off"
            aria-label={t('sidebar_channelName')}
            aria-invalid={!!addError}
            onkeydown={onAddInputKeydown}
          />
          <button type="submit" class="add-fav-submit" disabled={!addInput.trim()}>
            {t('add')}
          </button>
        </form>
        {#if settings.kickEnabled}
          <PlatformSwitch value={addPlatform} onchange={(p) => (addPlatform = p)} />
        {/if}
        {#if addError}
          <div class="add-fav-error" role="alert">{addError}</div>
        {/if}
      {/if}
      {#if store.rateLimited}
        <div class="rate-limit-banner" role="status">
          {t('sidebar_rateLimited')}
        </div>
      {/if}
      {#if store.kickUnreachable}
        <div class="rate-limit-banner" role="status">
          {t('sidebar_kickUnreachable')}
        </div>
      {/if}
    </div>
  {/if}

  <div class="sidebar-list" bind:this={listEl}>
    <BarLayer part="rows" />
    {#if statuses.length === 0}
      <div class="empty">{t('sidebar_empty')}</div>
    {:else}
      {#each statuses as fav (fav.name)}
        {@const info = liveInfo(fav.status)}
        {@const collab = collabBadge(fav.status)}
        {@const isOff = fav.status.state === 'offline'}
        {@const isErr = fav.status.state === 'error'}
        <!-- Drag-to-reorder is pointer-driven (see the script): HTML5
             drag-and-drop in the webview stopped delivering dragover to the
             rows once they changed at runtime, leaving the drag undroppable
             until a restart. Auto sort ignores the manual order (it sorts
             live-first by viewership), so a drop there would silently
             rewrite an order the list never shows. -->
        <button
          type="button"
          class="fav"
          style:--fav-i={entrance ? (entranceSlots.get(fav.name) ?? 0) : undefined}
          class:fav--active={currentChannel === fav.name}
          class:fav--offline={isOff}
          class:fav--error={isErr}
          class:fav--dragging={draggingName === fav.name}
          class:fav--drag-over={dragOverName === fav.name && !dragOverBelow}
          class:fav--drag-over-below={dragOverName === fav.name && dragOverBelow}
          data-fav-name={fav.name}
          onpointerdown={(e) => onRowPointerDown(e, fav.name)}
          onpointermove={onRowPointerMove}
          onpointerup={onRowPointerUp}
          onpointercancel={onRowPointerCancel}
          onmouseenter={(e) => {
            hoveredName = fav.name
            if (iconsOnly) showTooltip(e, fav.name, fav.status)
          }}
          onmouseleave={() => {
            hoveredName = null
            hideTooltip()
          }}
          oncontextmenu={(e) => handleContextMenu(fav.name, e)}
          onclick={() => {
            if (suppressRowClick) {
              suppressRowClick = false
              return
            }
            onselect(fav.name)
          }}
        >
          {#if currentChannel === fav.name && settings.themeMotion}
            <span class="fav-marker" aria-hidden="true" use:glideMarker>
              <i class="fm-t"><u></u></i>
              <i class="fm-r"><u></u></i>
              <i class="fm-b"><u></u></i>
              <i class="fm-l"><u></u></i>
            </span>
          {/if}
          <span class="avatar-wrap">
            <span
              class="avatar"
              data-platform={platformRing(fav.name)}
              style="background: {info && info.avatarUrl ? 'transparent' : avatarBg(channelLabel(fav.name))}"
            >
              {#if avatarSrc(fav.status)}
                <img src={picture(avatarSrc(fav.status))} alt="" loading="lazy" />
              {:else}
                <span class="avatar-initial">{avatarInitial(channelLabel(fav.name))}</span>
              {/if}
            </span>
            {#if collab}
              <span class="avatar-collab" use:tooltip={t('streamingTogether')} aria-hidden="true">
                {#if collab.avatar}
                  <img src={picture(collab.avatar)} alt="" loading="lazy" />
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
          {#if !iconsOnly}
            <span class="fav-body">
              <span class="fav-name">
                <span class="fav-name-text">{channelLabel(fav.name)}</span>
                {#if collab && collab.others > 0}
                  <span class="fav-collab-count" aria-label={t('streamingTogether')}>+{collab.others}</span>
                {/if}
                {#if hoveredName === fav.name}
                  <span
                    class="fav-remove"
                    role="button"
                    tabindex="-1"
                    aria-label={t('sidebar_remove')}
                    onclick={(e) => removeFav(fav.name, e)}
                    onkeydown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') removeFav(fav.name, e)
                    }}>×</span
                  >
                {/if}
                {#if fav.updateDelayed}
                  <span
                    class="fav-stale-dot"
                    aria-label={t('sidebar_staleDot')}
                    title={t('sidebar_staleDot')}
                    aria-hidden="false"
                  ></span>
                {/if}
              </span>
              {#if info}
                {#snippet favMeta()}
                  <span class="fav-meta">
                    <span class="live-dot" aria-hidden="true"></span>
                    <!-- twitch.tv shows the COMBINED session viewership on shared-
                       session cards; the tooltip flags why the number is bigger
                       than the channel's own viewers. -->
                    <span
                      class="fav-viewers"
                      use:tooltip={info.collabViewers != null ? t('streamingTogether') : undefined}
                    >
                      {formatViewers(info.collabViewers != null ? info.collabViewers : info.viewers)}
                    </span>
                  </span>
                {/snippet}
                {#if info.title}
                  <span class="fav-line">
                    <span class="fav-title" use:tooltip={{ text: info.title, delay: 1500 }}>{info.title}</span>
                    {@render favMeta()}
                  </span>
                  {#if info.game}
                    <span class="fav-game" use:tooltip={{ text: info.game, delay: 1500 }}>{info.game}</span>
                  {/if}
                {:else if info.game}
                  <span class="fav-line">
                    <span class="fav-game" use:tooltip={{ text: info.game, delay: 1500 }}>{info.game}</span>
                    {@render favMeta()}
                  </span>
                {:else}
                  <span class="fav-line">
                    <span class="fav-title fav-title--muted">{t('live')}</span>
                    {@render favMeta()}
                  </span>
                {/if}
              {:else if isOff}
                <span class="fav-title fav-title--muted">{t('offline')}</span>
              {:else if isErr}
                <span class="fav-title fav-title--muted">
                  {t('sidebar_couldntLoad')}{#if fav.lastFetched}
                    · {timeAgo(fav.lastFetched)}{/if}
                </span>
                <span
                  class="fav-retry"
                  role="button"
                  tabindex="0"
                  aria-label={t('retry')}
                  onclick={(e) => {
                    e.stopPropagation()
                    store.retryFetch(fav.name)
                  }}
                  onkeydown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      store.retryFetch(fav.name)
                    }
                  }}
                  use:tooltip={{ text: t('retryNow'), delay: 1500 }}
                >
                  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                    <path
                      d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 3v3h-3"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                </span>
              {:else}
                <span class="fav-title fav-title--muted">{t('loading')}</span>
              {/if}
            </span>
          {/if}
        </button>
      {/each}
    {/if}
  </div>

  <!-- Hover tooltip — rendered at the sidebar level (not inside .sidebar-list
       which would clip it via overflow: auto). Positioned with position: fixed
       so it's not clipped by any ancestor, and lives in the zoomed tree so
       it scales with UI scale. -->
  {#if iconsOnly && tooltipFav}
    {@const tip = tooltipFav}
    <div
      bind:this={favTooltipEl}
      class="fav-tooltip fav-tooltip--visible"
      role="tooltip"
      style:left="{favTooltipPos.left}px"
      style:top="{favTooltipPos.top}px"
    >
      <div class="fav-tooltip-name">{channelLabel(tip.name)}</div>
      {#if tip.status.state === 'live'}
        {@const live = tip.status}
        <div class="fav-tooltip-row fav-tooltip-row--live">
          <span class="fav-tooltip-dot" aria-hidden="true"></span>
          <span>{t('sidebar_liveViewers', { n: formatCompact(live.viewers) })}</span>
        </div>
        {#if live.title}
          <div class="fav-tooltip-title" use:tooltip={{ text: live.title, delay: 1500 }}>{live.title}</div>
        {/if}
        {#if live.game}
          <div class="fav-tooltip-game" use:tooltip={{ text: live.game, delay: 1500 }}>{live.game}</div>
        {/if}
      {:else if tip.status.state === 'offline'}
        <div class="fav-tooltip-row fav-tooltip-row--muted">{t('offline')}</div>
      {:else if tip.status.state === 'error'}
        <div class="fav-tooltip-row fav-tooltip-row--muted">
          {t('sidebar_couldntLoad')}{tip.lastFetched ? ` · ${timeAgo(tip.lastFetched)}` : ''}
        </div>
      {:else}
        <div class="fav-tooltip-row fav-tooltip-row--muted">{t('loading')}</div>
      {/if}
    </div>
  {/if}
</aside>

<style>
  .sidebar {
    flex: 0 0 220px;
    width: 220px;
    height: 100%;
    background: var(--bg-panel);
    border-right: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    min-height: 0;
  }
  /* Gradient and animated themes: see-through over the theme backdrop
     (theme-fx.css). */
  :global(:root[data-gradient]) .sidebar {
    background: var(--rail-image), var(--glass-panel);
  }

  .sidebar--icons {
    flex: 0 0 56px;
    width: 56px;
  }

  .sidebar--icons .sidebar-list {
    padding: 4px 0;
  }

  .sidebar--icons .fav {
    justify-content: center;
    padding: 4px 0;
  }

  .sidebar-header {
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .sidebar-title {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-secondary);
  }

  .add-fav-btn {
    background: transparent;
    border: 1px solid transparent;
    color: var(--text-secondary);
    width: 22px;
    height: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    cursor: pointer;
    padding: 0;
  }
  .add-fav-btn:hover {
    background: var(--bg-input);
    color: var(--text-primary);
  }
  .add-fav-btn[aria-expanded='true'] {
    background: var(--bg-input);
    color: var(--text-primary);
  }

  .add-fav-form {
    display: flex;
    gap: 4px;
    align-items: stretch;
  }
  .add-fav-input {
    flex: 1 1 auto;
    min-width: 0;
    background: var(--bg-input);
    border: 1px solid var(--border);
    color: var(--text-primary);
    border-radius: 4px;
    padding: 4px 6px;
    font-size: 12px;
    font-family: inherit;
  }
  .add-fav-input:focus {
    outline: none;
    border-color: var(--accent);
  }
  .add-fav-input[aria-invalid='true'] {
    border-color: var(--live, #c0392b);
  }
  .add-fav-submit {
    flex: 0 0 auto;
    background: var(--accent);
    color: var(--on-accent);
    border: 1px solid transparent;
    border-radius: 4px;
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  :global(:root[data-gradient]) .add-fav-submit {
    background: var(--fx-button);
    animation: var(--fx-button-motion, none);
  }
  .add-fav-submit:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    animation: none;
  }
  .add-fav-error {
    font-size: 11px;
    color: var(--live, #c0392b);
  }

  .rate-limit-banner {
    margin-top: 6px;
    padding: 4px 8px;
    border-radius: 3px;
    background: var(--bg-input);
    color: var(--live);
    border: 1px solid var(--border);
    font-size: 10px;
    font-weight: 600;
    line-height: 1.3;
  }

  .sidebar-list {
    flex: 1 1 auto;
    overflow-y: auto;
    min-height: 0;
  }

  .empty {
    padding: 16px 12px;
    color: var(--text-dim);
    font-size: 12px;
    text-align: center;
  }

  .fav {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 6px 10px 6px 9px;
    border: none;
    border-left: 3px solid transparent;
    background: transparent;
    color: var(--text-primary);
    text-align: left;
    cursor: pointer;
    box-sizing: border-box;
    font-family: inherit;
    transition:
      background 150ms,
      border-color 150ms;
    min-height: 42px;
    position: relative;
  }

  .fav:hover {
    background: var(--bg-input);
  }

  /* See glideRows: the offset a row starts from when the order changes. */
  @property --fav-shift {
    syntax: '<number>';
    inherits: false;
    initial-value: 0;
  }
  .fav {
    top: calc(var(--fav-shift) * 1px);
  }
  .sidebar-list:global(.sidebar-list--glide) .fav {
    transition:
      --fav-shift 420ms cubic-bezier(0.2, 0.9, 0.25, 1),
      background 150ms,
      border-color 150ms;
  }

  .fav--active {
    border-left-color: var(--accent);
    background: var(--bg-input);
  }

  .fav--active:hover {
    background: var(--bg-hover);
  }

  .avatar-wrap {
    position: relative;
    flex: 0 0 auto;
  }

  .avatar {
    position: relative;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-primary);
    font-weight: 700;
    font-size: 13px;
  }

  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .avatar-initial {
    line-height: 1;
  }

  /* Stacked mini badge for Stream Together / costream sessions — a small
     circle of one co-streamer's avatar (or a generic people glyph when the
     roster isn't exposed) overlapping the channel avatar's bottom-right, in
     the style of twitch.tv's followed-channels cards. */
  .avatar-collab {
    position: absolute;
    right: -3px;
    bottom: -2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    overflow: hidden;
    border: 2px solid var(--bg-panel);
    background: var(--bg-panel);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .avatar-collab img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .avatar-collab svg {
    width: 9px;
    height: 9px;
    display: block;
  }

  .fav-collab-count {
    flex: 0 0 auto;
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
    padding: 2px 4px;
    border-radius: 6px;
    background: var(--bg-hover-faint);
    color: var(--accent);
  }

  .fav-body {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    line-height: 1.25;
  }

  .fav-name {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 700;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* The name text itself must be the shrinkable flex item — an anonymous
     text node defaults to min-width:auto and never shrinks, so it hard-clips
     AND pushes the +N chip / remove button out of view. */
  .fav-name-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* First metadata line (title, else game, else LIVE) — a flex row that
     carries the viewers badge at its right end. The badge lives inside ONE
     line instead of being a full-row-height sibling of .fav-body, so it can
     never claim width away from the channel name above it; the name runs the
     full row width and the title ellipsizes against the badge instead. */
  .fav-line {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .fav-line .fav-title,
  .fav-line .fav-game {
    flex: 1 1 auto;
    min-width: 0;
  }

  .fav-remove {
    flex: 0 0 auto;
    width: 16px;
    height: 16px;
    line-height: 14px;
    text-align: center;
    border-radius: 50%;
    background: var(--track);
    color: var(--text-primary);
    font-size: 12px;
    cursor: pointer;
    user-select: none;
    transition: background 150ms;
  }

  .fav-remove:hover {
    background: var(--live);
  }

  .fav-title {
    font-size: 12px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fav-game {
    font-size: 11px;
    color: var(--text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fav-title--muted {
    color: var(--text-dim);
  }

  .fav-meta {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 0 0 auto;
    font-size: 12px;
    color: var(--text-secondary);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .live-dot {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--live);
  }

  .fav-viewers {
    color: var(--text-secondary);
  }

  .fav--offline .fav-name {
    color: var(--text-dim);
  }

  .fav--offline .avatar {
    opacity: 0.5;
    filter: grayscale(0.6);
  }

  .fav--error .fav-name {
    color: var(--text-secondary);
  }

  /* Hover tooltip — only visible in icons-only mode. Rendered as a
     child of .sidebar (not inside .sidebar-list which would clip it).
     Positioned with `position: fixed` so it escapes any overflow
     clipping, and because it lives in the zoomed tree, it scales
     with the UI scale. The .fav:hover/.fav:focus-visible rules don't
     reach this tooltip anymore (it's now a sibling of .fav), so
     visibility is driven by the JS state via the --visible class. */
  .fav-tooltip {
    position: fixed;
    z-index: 100;
    min-width: 180px;
    max-width: 280px;
    padding: 8px 10px;
    background: var(--bg-overlay-strong);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
    font-size: 12px;
    line-height: 1.35;
    color: var(--text-primary);
    text-align: left;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transform: translateY(-50%);
    transition:
      opacity 120ms ease,
      visibility 0s linear 120ms;
  }
  .fav-tooltip--visible {
    opacity: 1;
    visibility: visible;
    transition:
      opacity 120ms ease,
      visibility 0s linear 0s;
  }

  .fav-tooltip-name {
    font-weight: 700;
    color: var(--text-primary);
    margin-bottom: 4px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .fav-tooltip-row {
    display: flex;
    align-items: center;
    gap: 4px;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }
  .fav-tooltip-row--live {
    color: var(--live);
  }
  .fav-tooltip-row--muted {
    color: var(--text-dim);
  }
  .fav-tooltip-dot {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--live);
  }
  .fav-tooltip-title {
    margin-top: 4px;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .fav-tooltip-game {
    color: var(--text-secondary);
    font-size: 11px;
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fav-stale-dot {
    flex: 0 0 auto;
    width: 6px;
    height: 6px;
    margin-left: 6px;
    border-radius: 50%;
    background: var(--text-dim);
    box-shadow: 0 0 0 2px var(--bg-panel);
    animation: fav-stale-pulse 2.4s ease-in-out infinite;
  }

  @keyframes fav-stale-pulse {
    0%,
    100% {
      opacity: 0.45;
    }
    50% {
      opacity: 0.9;
    }
  }

  .fav-retry {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    margin-left: 4px;
    border-radius: 4px;
    color: var(--text-secondary);
    cursor: pointer;
    user-select: none;
  }
  .fav-retry:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .fav--dragging {
    opacity: 0.4;
  }

  /* The entrance (see the script): the header fades and rises 18px, then
     each row fades, rises 22px and grows from 94% in a 45ms cascade down
     the list, capped at the 15th row so a long list never keeps the last
     visible rows waiting. The motion runs through a registered number
     (--fav-in) the properties read via calc(): WebKit animates opacity and
     transform keyframes on a compositor layer of their own and paints the
     element back into its scroller's layer a frame late once they end, so
     a row would blink out for one frame; a custom-property animation
     repaints in place and never changes layers. While the entrance runs,
     every row and the header compute a translate and scale (not `none`),
     so each is a stacking context and a containing block for fixed
     descendants; nothing inside relies on either (the add form is in flow,
     the drag ghost lives in body), and both go away with the class. */
  @property --fav-in {
    syntax: '<number>';
    inherits: false;
    initial-value: 1;
  }
  @keyframes fav-in {
    from {
      --fav-in: 0;
    }
  }
  .sidebar--entrance .sidebar-header {
    opacity: var(--fav-in);
    translate: 0 calc((1 - var(--fav-in)) * 18px);
    animation: fav-in 560ms cubic-bezier(0.2, 0, 0, 1) backwards;
  }
  .sidebar--entrance .fav,
  .sidebar--entrance .empty {
    opacity: var(--fav-in);
    translate: 0 calc((1 - var(--fav-in)) * 22px);
    scale: calc(0.94 + 0.06 * var(--fav-in));
    animation: fav-in 520ms cubic-bezier(0.2, 0, 0, 1) calc(120ms + var(--fav-i, 0) * 45ms) backwards;
  }
  /* The entrance's opacity outranks the drag dimming; a drag started during
     the entrance still dims its row. */
  .sidebar--entrance .fav.fav--dragging {
    opacity: 0.4;
  }
  @media (prefers-reduced-motion: reduce) {
    .sidebar--entrance .sidebar-header,
    .sidebar--entrance .fav,
    .sidebar--entrance .empty {
      animation: none;
    }
  }

  .fav--drag-over {
    border-top: 2px solid var(--accent);
    padding-top: calc(6px - 2px);
  }

  .fav--drag-over-below {
    border-bottom: 2px solid var(--accent);
    padding-bottom: calc(6px - 2px);
  }

  .sidebar-list::-webkit-scrollbar {
    width: 6px;
  }

  .sidebar-list::-webkit-scrollbar-track {
    background: transparent;
  }

  .sidebar-list::-webkit-scrollbar-thumb {
    background: var(--bg-hover);
    border-radius: 3px;
  }

  .sidebar-list::-webkit-scrollbar-thumb:hover {
    background: var(--track);
  }
</style>
