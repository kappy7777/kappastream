<script lang="ts">
  // The multi-stream split view: a tile grid (1/2/3/4 layouts), a tabbed chat
  // pane with ONE persistent IRC connection per source (each tile, plus any
  // chat-only merged member — scrollback survives tab switches), and a status
  // bar showing every open stream with the
  // audio-authority tile most prominent. Rendered INSTEAD of App.svelte's
  // single-stream `.main` when multi-view is on. Both views render chat
  // through the SAME shared ChatPane component.
  //
  // Focus is split (see tile-store.svelte): the AUDIO AUTHORITY (which tile has
  // sound; moved by tile clicks) and the ACTIVE CHAT (which chat is displayed;
  // moved by chat-tab clicks AND tile clicks) are independent pointers. A
  // chat-tab click deliberately does NOT move audio.
  //
  // Chat sessions are owned here (not in Tile.svelte) so a session outlives tab
  // switches — only tile CLOSE (or a channel replace), or a chat-only member
  // leaving its merge group, disposes one. The
  // client-side mute list + Tier 2 toggles are applied at RENDER time reading
  // `settings`, exactly as App.svelte does, so the session always stores every
  // event and toggles apply retroactively.

  import { picture } from './outside'
  import { onDestroy, untrack } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import { tileStore } from './tile-store.svelte'
  import { ChatSession } from './chat-session.svelte'
  import { settings } from './settings.svelte.ts'
  import Tile from './Tile.svelte'
  import ChatPane from './ChatPane.svelte'
  import PinnedMessage from './PinnedMessage.svelte'
  import { pinnedChat } from './pinned-chat.svelte'
  import { activeRoomModes } from './irc'
  import { apertureHoles, backdropClipPath, backdropRects, type ApertureRect } from './native-aperture.svelte'
  import { frameRectIn, frameStateFor, tileGutter, unionRect, type FrameRect } from './theme-frame'
  import ThemeFrame from './ThemeFrame.svelte'
  import FrameRing from './FrameRing.svelte'
  import BarEdge from './BarEdge.svelte'
  import BarLayer from './BarLayer.svelte'
  import { setThemeFocus } from './theme-focus.svelte'
  import ChatModesPill from './ChatModesPill.svelte'
  import {
    singleChatEntries,
    mergedChatEntries,
    toggleMergedId,
    reconcileMergedIds,
    planExtraChatAdd,
    extraChatId,
    extraChatChannel,
    isExtraChatId,
    MAX_MERGED_SOURCES,
    type ChatEntry,
    type ExtraChatAddReason,
    type MergeSource,
  } from './merged-chat'
  import { fetchChannelStatuses } from './channel-data'
  import { channelLabel, kickKey, normalizeChannelName, platformOf, type Platform } from './channel-name'
  import { PLATFORM_NAMES, platformRing, platformTag } from './platform-mark'
  import PlatformSwitch from './PlatformSwitch.svelte'
  import { formatUptimeElapsed, type LiveStatus } from './favorites.svelte'
  import { openExternal } from './open-url'
  import { formatCompact } from './format'
  import { tooltip } from './tooltip.ts'
  import { t } from './i18n/index.svelte'
  import { trackPlayback } from './keep-awake'
  import { HtmlVideoBackend, type TileShortcutHandles, type VideoBackend } from './video-backend'

  interface Props {
    chatSize: number
    onAuthorityVideo: (el: HTMLVideoElement | null) => void
    /** The authority tile's playback BACKEND (native-engine tiles) — the
     *  keyboard-shortcut target App uses instead of the <video> element. */
    onAuthorityBackend: (b: VideoBackend | null) => void
    /** The authority tile's play/pause handles — the keyboard shortcut and
     *  the media keys route through the tile's own session so its
     *  stall-recovery respects the pause. */
    onAuthorityControls: (h: { togglePlay: () => void; isPaused: () => boolean } | null) => void
    /** The authority tile's native ENGINE id — App names it to the Rust
     *  MPRIS service so desktop media keys act on the audio authority. */
    onAuthorityEngine: (id: number | null) => void
    /** invoke('mpv_available') result from App (feature build + surface). */
    mpvAvailable: boolean
    /** The measured UI-scale zoom factor (App's .zoom-probe) — the stage
     *  backdrop positions its fixed-layer px with the same division by k
     *  the tooltip math uses. */
    zoomK: number
  }
  const {
    chatSize,
    onAuthorityVideo,
    onAuthorityBackend,
    onAuthorityControls,
    onAuthorityEngine,
    mpvAvailable,
    zoomK,
  }: Props = $props()

  // Per-tile shortcut handles (registered by Tile via onTileHandles): every
  // tile reports its OWN <video>/native-backend/togglePlay keyed by its id,
  // and the effect below forwards the AUDIO-AUTHORITY tile's set into App's
  // three shortcut slots. Keying per tile is the point: the previous wiring
  // handed every tile the same three setters, and each non-authority tile's
  // report wrote null into them — opening a second tile wiped the
  // authority's handles, and K/space/F/arrows did nothing until authority
  // happened to land on the last tile in grid order.
  const tileHandles = new SvelteMap<string, TileShortcutHandles>()
  function onTileHandles(tileId: string, handles: TileShortcutHandles | null): void {
    if (handles) tileHandles.set(tileId, handles)
    else tileHandles.delete(tileId)
  }
  $effect(() => {
    const authority = tileStore.authority
    const handles = authority ? (tileHandles.get(authority.id) ?? null) : null
    onAuthorityVideo(handles?.video ?? null)
    onAuthorityBackend(handles?.backend ?? null)
    onAuthorityControls(handles?.controls ?? null)
    onAuthorityEngine(handles?.engineId ?? null)
  })

  // Per-tile chat sessions. A SvelteMap so `.get()` reads genuinely track
  // (a plain $state(new Map()) does not react to .set()/.delete() — pinned
  // by map-reactivity.test.ts).
  const sessions = new SvelteMap<string, ChatSession>()

  // Chat-only merge members' sessions + avatars (see the merged-chats
  // section below for the member model). Declared HERE — above the tile
  // reconcile — because that reconcile ADOPTS a member's session when a
  // tile takes over its channel, and an init-time effect run would hit the
  // temporal dead zone of a later `const`.
  const extraSessions = new SvelteMap<string, ChatSession>()
  const extraAvatars = new SvelteMap<string, string>()

  // Reconcile sessions to the current tiles: create on add, dispose on remove,
  // restart on channel replace (same tile id, different channel).
  //
  // IMPORTANT: this runs in $effect.pre (not $effect) so sessions are created
  // BEFORE the template reads the `activeSession` derived. With a regular
  // $effect the reconcile runs AFTER the DOM update — the derived sees a null
  // session for the just-added tile and renders "No streams open" until the user
  // manually switches chat tabs. $effect.pre runs before the update phase, so
  // the session is in the Map by the time `sessions.get(activeChatId)` is read.
  // The CHANNELS are read tracked (outside untrack) on purpose: a full grid
  // replaces a tile by rewriting its channel IN PLACE (same id — see
  // addOrReplace), so ids alone never re-run this effect and the replaced
  // tile kept the OLD channel's session, socket and pinned message under
  // the new channel's tab name. All sessions reads stay under untrack: the
  // map is mutation-reactive, and a tracked read of state the effect then
  // writes is the classic read-write-same-state effect loop (same rationale
  // as the mpvIds pool effect below).
  $effect.pre(() => {
    const wanted = tileStore.tiles.map((tile) => [tile.id, tile.channel] as const)
    const ids = new Set(wanted.map(([id]) => id))
    untrack(() => {
      for (const [id, s] of sessions) {
        if (!ids.has(id)) {
          s.dispose()
          sessions.delete(id)
        }
      }
      for (const [id, channel] of wanted) {
        const existing = sessions.get(id)
        if (existing && existing.channel === channel) continue
        if (existing) existing.dispose()
        // A chat-only merge member's headless session may already hold this
        // channel's history — adopt it (still connected) instead of dropping
        // it for a fresh reconnect; the member migrates from `chat:<channel>`
        // to this tile's id one flush later.
        const extra = extraSessions.get(channel)
        if (extra) {
          extraSessions.delete(channel)
          extraAvatars.delete(channel)
          sessions.set(id, extra)
          continue
        }
        const s = new ChatSession(channel)
        sessions.set(id, s)
        s.start()
      }
    })
  })

  // Defence-in-depth: dispose every chat session + close its socket when
  // MultiView unmounts (mode toggle off / last-tile exit). The reconcile effect
  // also disposes sessions for removed tiles, but this guarantees teardown even
  // if the whole component is destroyed without a final reconcile pass.
  onDestroy(() => {
    for (const [, s] of sessions) s.dispose()
    sessions.clear()
    for (const [, s] of extraSessions) s.dispose()
    extraSessions.clear()
    extraAvatars.clear()
    onAuthorityVideo(null)
    onAuthorityBackend(null)
    onAuthorityControls(null)
    document.removeEventListener('pointermove', onSplitMove)
    document.removeEventListener('pointerup', endSplitDrag)
    document.removeEventListener('pointercancel', endSplitDrag)
    // Exiting multi-view mid tile-drag must not leave the drag listeners
    // on document (guarded by the flag so this stays idempotent).
    if (dragListeners) {
      document.removeEventListener('pointermove', onDragMove)
      document.removeEventListener('pointerup', onDragUp)
      document.removeEventListener('pointercancel', onDragUp)
      dragListeners = false
    }
  })

  // ---- Native engine (embedded mpv) tiles -----------------------------------
  // Tiles play through per-tile mpv engines when the setting is on and the
  // engine is available. Each tile gets a STABLE numeric engine id from a
  // free list of 1..4: ids are never reused by reorder (only by tile close),
  // so a drag-swap never reloads either stream — and the Rust-side engine
  // set stays bounded (engines live for the process once created).
  const tilesNative = $derived(settings.mpvEngine && mpvAvailable)
  let mpvIds = $state(new Map<string, number>())
  const MPV_ID_POOL = [1, 2, 3, 4]
  // The tile ids are collected OUTSIDE the untrack block on purpose: the
  // store mutates `tiles` IN PLACE (push/splice/swap — the array reference
  // never changes), so only a deep read (map over ids) re-runs this effect
  // on a tile add; without it every post-mount tile found mpvEnabled=false
  // and silently fell back to hls.js. Reads of the CURRENT map stay under
  // untrack: a tracked read of state the effect then writes is the classic
  // read-write-same-state effect loop (the layoutVersion variant of exactly
  // that bug froze multi-view outright).
  $effect.pre(() => {
    const ids = new Set(tileStore.tiles.map((tile) => tile.id))
    const tiles = tileStore.tiles
    const native = tilesNative
    const next = untrack(() => {
      const map = new Map(mpvIds)
      // Release the ids of closed tiles back into the pool (the Tile's own
      // teardown disposes its backend / stops the engine).
      let changed = false
      for (const tileId of [...map.keys()]) {
        if (!ids.has(tileId)) {
          map.delete(tileId)
          changed = true
        }
      }
      if (native) {
        for (const tile of tiles) {
          if (map.has(tile.id)) continue
          const taken = new Set(map.values())
          const free = MPV_ID_POOL.find((n) => !taken.has(n))
          if (free !== undefined) {
            map.set(tile.id, free)
            changed = true
          }
        }
      }
      return changed ? map : null
    })
    if (next) untrack(() => (mpvIds = next))
  })

  // ---- Page UI vs the native tile surfaces ----------------------------------
  // The webview sits ABOVE every native surface (see src-tauri/src/mpv/
  // linux.rs and win32.rs), so page UI over the tiles is ordinary DOM painting over the
  // per-tile aperture holes — no compositing, no snapshotting, no modal
  // ducking. The grid's stage backdrop below paints the #000 the grid
  // itself used to paint, cut around exactly those holes.
  let mvGridBox = $state<{ x: number; y: number; w: number; h: number } | null>(null)
  $effect(() => {
    const stage = gridEl
    if (!tilesNative || !stage) {
      mvGridBox = null
      return
    }
    void zoomK // a zoom change moves the grid in visual px without resizing it
    let frame = 0
    const measure = (): void => {
      frame = 0
      if (!stage.isConnected) return
      const r = stage.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return
      mvGridBox = { x: r.left, y: r.top, w: r.width, h: r.height }
    }
    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const ro = new ResizeObserver(schedule)
    ro.observe(stage)
    ro.observe(document.documentElement)
    schedule()
    return () => {
      if (frame) cancelAnimationFrame(frame)
      ro.disconnect()
    }
  })
  // The animated themes frame the grid in multi-view
  // (lib/theme-focus.svelte.ts) — measured on both engines, unlike
  // mvGridBox, which only the native backdrop needs.
  $effect(() => {
    const grid = gridEl
    if (!grid) {
      setThemeFocus('grid', null)
      return
    }
    void zoomK // a zoom change moves the grid in visual px without resizing it
    let frame = 0
    const measure = (): void => {
      frame = 0
      if (!grid.isConnected) return
      const r = grid.getBoundingClientRect()
      setThemeFocus('grid', { x: r.left, y: r.top, w: r.width, h: r.height, ceiling: r.top })
    }
    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const ro = new ResizeObserver(schedule)
    ro.observe(grid)
    ro.observe(document.documentElement)
    schedule()
    return () => {
      if (frame) cancelAnimationFrame(frame)
      ro.disconnect()
    }
  })
  // Cleared on unmount only: clearing on every re-run (a zoom change) would
  // blink the motions to their centred default for a frame.
  $effect(() => () => setThemeFocus('grid', null))
  const mvBackdropRects = $derived.by(() => {
    const box = mvGridBox
    if (!box) return []
    const holeList = Object.values(apertureHoles()).filter((r): r is ApertureRect => r !== undefined)
    return backdropRects(box, holeList)
  })
  const fmtBackdropPx = (v: number): string => String(+(v / (zoomK || 1)).toFixed(2))

  // ---- The frames around the tiles (gradient and animated themes) -----------
  // The tiles give up gutters for the frames, so no frame paints over a video,
  // native or not. The audible tile's is the one that moves (settings.mvFrames
  // has the three styles).
  const framed = $derived(settings.themeFrame !== 'off' && settings.themeFrameArt !== undefined && tileStore.count > 0)
  const gridFramed = $derived(framed && settings.mvFrames === 'grid')
  // Per tile id, all measured in one pass: the ring's glide must start from the
  // render that moves the rect, which lands a frame after the authority itself
  // changes.
  let tileRects = $state.raw<ReadonlyMap<string, FrameRect>>(new Map())
  let ringId = $state<string | null>(null)
  $effect(() => {
    const grid = gridEl
    if (!framed || !grid) {
      tileRects = new Map()
      return
    }
    // A reorder moves tiles without resizing any of them.
    void tileStore.tiles.map((tile) => tile.id).join()
    void zoomK
    const authority = tileStore.authority?.id ?? null
    let frame = 0
    const measure = (): void => {
      frame = 0
      const g = grid.getBoundingClientRect()
      const next = new Map<string, FrameRect>()
      for (const tile of grid.querySelectorAll<HTMLElement>('[data-tile-id]')) {
        const r = tile.getBoundingClientRect()
        next.set(
          tile.dataset.tileId ?? '',
          frameRectIn({ x: r.left, y: r.top, w: r.width, h: r.height }, { x: g.left, y: g.top }, zoomK),
        )
      }
      ringId = authority
      const cur = untrack(() => tileRects)
      const same = (id: string, r: FrameRect): boolean => {
        const c = cur.get(id)
        return c !== undefined && c.x === r.x && c.y === r.y && c.w === r.w && c.h === r.h
      }
      if (cur.size !== next.size || [...next].some(([id, r]) => !same(id, r))) tileRects = next
    }
    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const ro = new ResizeObserver(schedule)
    for (const tile of grid.querySelectorAll('[data-tile-id]')) ro.observe(tile)
    ro.observe(document.documentElement)
    schedule()
    return () => {
      if (frame) cancelAnimationFrame(frame)
      ro.disconnect()
    }
  })
  const gridFrameRect = $derived(gridFramed ? unionRect([...tileRects.values()]) : null)
  const ringRect = $derived(gridFramed && tileStore.count > 1 && ringId ? (tileRects.get(ringId) ?? null) : null)
  // One wrapper per element: what follows a tile re-subscribes when it changes.
  const htmlBackends = new WeakMap<HTMLVideoElement, HtmlVideoBackend>()
  function tileBackend(id: string | undefined): VideoBackend | null {
    const h = id ? tileHandles.get(id) : undefined
    if (!h?.video || h.backend) return h?.backend ?? null
    const backend = htmlBackends.get(h.video) ?? new HtmlVideoBackend(h.video)
    htmlBackends.set(h.video, backend)
    return backend
  }
  $effect(() => {
    const stops = tileStore.tiles.map((tile) => tileBackend(tile.id)).map((b) => (b ? trackPlayback(b) : null))
    return () => {
      for (const stop of stops) stop?.()
    }
  })
  // On native tiles the gutter's fill and the frame share the backdrop's
  // region, so neither reaches into a tile's hole.
  const gutterClip = $derived.by(() => {
    if (!tilesNative) return undefined
    const box = mvGridBox
    if (!box) return 'inset(50%)'
    // From the device-pixel-snapped origin WebKit clips from (frameClipPath).
    const dpr = window.devicePixelRatio || 1
    const ox = Math.round(box.x * dpr) / dpr
    const oy = Math.round(box.y * dpr) / dpr
    return backdropClipPath(
      mvBackdropRects.map((r) => ({ ...r, left: r.left - ox, top: r.top - oy })),
      fmtBackdropPx,
    )
  })

  // The active chat tab follows tileStore.activeChat (moved by chat-tab clicks
  // AND tile clicks — NOT by anything audio-related).
  const activeChatId = $derived(tileStore.activeChat?.id ?? null)
  const activeSession = $derived(activeChatId ? (sessions.get(activeChatId) ?? null) : null)

  // ---- merged chats ---------------------------------------------------------
  // Any subset of the open tiles' chats — plus CHAT-ONLY channels picked via
  // the picker's input (a stream you follow in chat without giving it a
  // tile) — can be MERGED into one interleaved stream (picked via the merge
  // button at the left of the tab strip). Pure group + view-model logic
  // lives in merged-chat.ts (unit-tested there); this is the session-only UI
  // state — never persisted, like multi-view itself and the splitter
  // positions.
  let mergedIds = $state<string[]>([])
  // Whether the pane displays the merged stream (vs the active chat tab's
  // own session).
  let mergedView = $state(false)
  let mergePickerOpen = $state(false)
  // Picker input for chat-only members. Group members are tile ids or
  // `chat:<channel>` pseudo-ids (see merged-chat.ts) — the input's plan
  // decides which, so this stays plain form state.
  let mergeAddValue = $state('')
  let mergeAddError = $state<ExtraChatAddReason | null>(null)
  let mergeAddPlatform = $state<Platform>('twitch')

  function toggleMerged(id: string): void {
    mergeAddError = null // any membership change retires a stale picker error
    mergedIds = toggleMergedId(mergedIds, id)
    // Forming a group jumps to the merged stream; falling below two
    // members (or un-merging entirely) drops back to the active tab.
    mergedView = mergedIds.length >= 2
  }

  // Toggle the picker with a CLEAN error line: a rejection from a previous
  // open must not sit there stale.
  function toggleMergePicker(): void {
    mergePickerOpen = !mergePickerOpen
    mergeAddError = null
  }

  // Remove a chat-only member outside the picker (today: the join-time
  // nonexistent-login check below). Removal semantics via toggleMergedId —
  // a group left below two collapses — and the reason surfaces in the
  // picker's error line for the case the user just typed the name.
  function removeExtraChat(channel: string, reason: ExtraChatAddReason): void {
    mergedIds = toggleMergedId(mergedIds, extraChatId(channel))
    mergedView = mergedIds.length >= 2
    mergeAddError = reason
  }

  function onMergeAdd(e: SubmitEvent): void {
    e.preventDefault()
    const onKick = settings.kickEnabled && mergeAddPlatform === 'kick'
    const name = onKick ? kickKey(normalizeChannelName(mergeAddValue).replace(/_/g, '-')) : mergeAddValue
    const plan = planExtraChatAdd(name, mergedIds, tileStore.tiles)
    if (!plan.ok) {
      mergeAddError = plan.reason
      return
    }
    mergeAddError = null
    mergeAddValue = ''
    mergedIds = plan.next
    // Joining the group jumps to the merged stream, exactly like a ticked
    // checkbox (toggleMerged above).
    mergedView = mergedIds.length >= 2
  }

  const mergeAddErrorText = $derived.by(() => {
    switch (mergeAddError) {
      case 'invalid':
        return t('mv_mergeAddInvalid')
      case 'tile-open':
        return t('mv_mergeAddTileOpen')
      case 'already-merged':
        return t('mv_mergeAddDuplicate')
      case 'full':
        return t('mv_mergeAddFull', { max: MAX_MERGED_SOURCES })
      case 'not-found':
        return t('mv_mergeAddNotFound')
      default:
        return ''
    }
  })

  // Keep the group valid as tiles change: drop gone tile ids, migrate a
  // chat-only member whose channel got a tile to that tile's id, collapse a
  // group smaller than two (reconcileMergedIds returns the same reference
  // when nothing changed, so this never writes redundant state).
  $effect(() => {
    // Kick chats go when Kick is switched off.
    const kept = settings.kickEnabled
      ? mergedIds
      : mergedIds.filter((id) => !isExtraChatId(id) || platformOf(extraChatChannel(id)) === 'twitch')
    const next = reconcileMergedIds(kept.length === mergedIds.length ? mergedIds : kept, tileStore.tiles)
    if (next !== mergedIds) mergedIds = next
    if (mergedIds.length < 2 && mergedView) mergedView = false
  })

  // Chat-only members' channels (NOT gated on the >= 2 view gate: a pending
  // one-member group still holds its session).
  const mergedExtras = $derived(mergedIds.filter(isExtraChatId).map(extraChatChannel))

  // Chat-only members: channels merged WITHOUT a tile. Each gets a headless
  // IRC session (ChatSession is player-free — socket + emote/badge fetches
  // only) and a fire-and-forget avatar. The session/avatar maps live above
  // the tile reconcile (which adopts from them); keyed by channel.

  // The chat-only twin of the tile-session reconcile: a member's session is
  // created the moment it joins the group (a pending one-member group
  // included — history must accrue from the join, like a ticked tile's) and
  // disposed the moment it leaves (unticked, group collapse, or migration to
  // a tile — mergedExtras then no longer lists the channel; because the
  // mergedIds reconcile above is a plain $effect, that release lands one
  // flush after the migration — the session merely lives one flush longer).
  // $effect.pre + untrack for the same reasons as the tile reconcile.
  $effect.pre(() => {
    const wanted = new Set(mergedExtras)
    untrack(() => {
      for (const [channel, s] of extraSessions) {
        if (wanted.has(channel)) continue
        s.dispose()
        extraSessions.delete(channel)
        extraAvatars.delete(channel)
      }
      for (const channel of wanted) {
        if (extraSessions.has(channel)) continue
        // A channel that just got a tile is mid-migration to that tile's
        // id (the mergedIds reconcile lands one flush later): the tile's
        // reconcile ADOPTED the member's session, and creating a fresh one
        // here would open a second IRC connection to the channel for
        // exactly that gap.
        if (tileStore.tiles.some((tile) => tile.channel === channel)) continue
        const s = new ChatSession(channel)
        extraSessions.set(channel, s)
        s.start()
        // Never throws; a miss (channel gone, GQL down) just keeps the
        // initial fallback. Guarded so a late resolve can't resurrect the
        // avatar of a member that was removed meanwhile. The batched status
        // doubles as an existence check: a well-formed but nonexistent login
        // comes back as a placeholder row with an EMPTY userId, and such a
        // member is dropped (with the reason surfaced in the picker)
        // instead of silently camping a dead room. A transport failure
        // keeps the member (last-known posture).
        void fetchChannelStatuses([channel])
          .then((rows) => {
            if (!untrack(() => extraSessions.has(channel))) return
            const cs = rows[0]
            if (!cs) return
            if (!cs.userId) {
              untrack(() => removeExtraChat(channel, 'not-found'))
              return
            }
            if (cs.avatarUrl) extraAvatars.set(channel, cs.avatarUrl)
          })
          .catch(() => {})
      }
    })
  })

  // Any move of the active-chat pointer (chat-tab click, opening a channel
  // into the grid, a tile click OUTSIDE the merge group) switches the pane
  // back to that tile's OWN chat. The merged tab is deliberately not a
  // pointer target: it is a VIEW over several chats, not a chat. While the
  // merged view is showing, tile clicks on a MERGED tile route through
  // activateTile below, which moves only the audio authority — the chat
  // pointer (and with it this effect) never runs, so the merged stream
  // stays up. (Clicking an individual tab also sets mergedView = false
  // directly — selectChat is a no-op when that tile is already active, so
  // the pointer would not move and this effect not run.)
  $effect(() => {
    void activeChatId
    mergedView = false
  })

  // Tile activation (video surface / native-video click / status-bar row):
  // moves ONLY the audio authority — the chat pointer NEVER follows a tile
  // click. Chat follows chat-tab clicks and newly opened channels
  // exclusively.
  function activateTile(tileId: string): void {
    tileStore.focusTileKeepChat(tileId)
  }

  // Tiles in the merge group, in GRID order (stable regardless of the order
  // the user ticked them). Empty unless the group actually has two members.
  const mergedTiles = $derived(
    mergedIds.length >= 2 ? tileStore.tiles.filter((tile) => mergedIds.includes(tile.id)) : [],
  )

  // The merged tab's avatar stack + tooltip: EVERY member — merged tiles in
  // grid order, then chat-only channels — as one avatar-or-initial list so
  // a single loop renders both member kinds. Keyed by the group id form
  // (tile id / `chat:<channel>` pseudo-id), unique across both kinds.
  const mergedStack = $derived.by(() => {
    if (mergedIds.length < 2) return []
    const tiles = mergedTiles.map((tile) => {
      const s = tile.liveStatus
      const avatar = (s.state === 'live' || s.state === 'offline') && s.avatarUrl ? s.avatarUrl : null
      return { key: tile.id, channel: tile.channel, avatar }
    })
    const extras = mergedExtras.map((channel) => ({
      key: extraChatId(channel),
      channel,
      avatar: extraAvatars.get(channel) ?? null,
    }))
    return [...tiles, ...extras]
  })

  // ---- Pinned chat messages (multi-view) ------------------------------------
  // Pins are fetched for the ACTIVE CHAT TAB ONLY, not every open tile: the
  // banner lives in the chat pane and can only ever describe the channel whose
  // chat is displayed, so per-tile fetches would quadruple the requests for
  // pins nobody sees. The store rides App.svelte's favorites-poll tick; this
  // effect just moves the target when the tab (or the toggle) changes. There
  // is no status batch for tiles, so the store resolves the numeric id once
  // per channel (memoized), never per poll. MultiView is the store's SOLE
  // writer while mounted — App's own effect stands down for the whole
  // multi-view window (two writers made the target depend on effect flush
  // order across the toggle) — and hands the store back cleared on unmount
  // (Svelte runs the child's destroy before the parent's re-run effects, so
  // App's re-target lands after this clear, not under it).
  $effect(() => {
    void settings.chatPinned // a toggle flip re-targets at once
    pinnedChat.setTarget(activeSession?.channel ?? null, null)
  })
  onDestroy(() => {
    pinnedChat.setTarget(null, null)
  })
  const activePin = $derived(settings.chatPinned && !mergedView ? pinnedChat.visiblePin : null)
  // Chat modes the floating chat-mode pill renders for the active tile's
  // session ([] = hidden); also lifts the jump button above the pill (the
  // pill is a fixed-height one-liner — ChatModesPill marquees overflowing
  // labels instead of wrapping — so a constant lift is correct).
  // chatModeKeys uses the SAME shared activation rules as App.svelte's pill
  // (activeRoomModes in irc.ts). Hidden in the merged view: each merged
  // room has its OWN modes and showing one channel's would mislead.
  const chatModeKeys = $derived(
    !mergedView && activeSession && settings.chatRoomstate ? activeRoomModes(activeSession.roomState) : [],
  )

  // What the pane renders: the merged stream's interleaved entries, or the
  // active session's plain buffer. Entries (not raw ChatMessages) so one
  // template serves both views — merged entries carry their origin for
  // per-message attribution and per-channel badge art.
  const chatEntries = $derived.by(() => {
    if (mergedView) {
      const sources: MergeSource[] = []
      for (const tile of mergedTiles) {
        const s = sessions.get(tile.id)
        if (s) sources.push({ tileId: tile.id, channel: s.channel, override: s.badgeOverride, messages: s.messages })
      }
      // Chat-only members interleave through the same view model; their
      // pseudo-id namespaces keys exactly like a tile id (tile ids are
      // UUIDs and can never collide with the 'chat:' form).
      for (const channel of mergedExtras) {
        const s = extraSessions.get(channel)
        if (s) {
          sources.push({
            tileId: extraChatId(channel),
            channel: s.channel,
            override: s.badgeOverride,
            messages: s.messages,
          })
        }
      }
      return mergedChatEntries(sources)
    }
    const s = activeSession
    return s ? singleChatEntries(s.messages, s.badgeOverride) : []
  })

  // Wheel over the tab strip scrolls it horizontally (scrollbar is hidden;
  // without this the strip only scrolls via shift+wheel, so the rightmost
  // tabs are effectively unreachable with a plain mouse wheel).
  function onTabsWheel(e: WheelEvent): void {
    const el = e.currentTarget as HTMLElement
    if (el.scrollWidth <= el.clientWidth) return
    const before = el.scrollLeft
    el.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    if (el.scrollLeft !== before) e.preventDefault()
  }
  const count = $derived(tileStore.count)

  // The scroll-following message list itself (loop, sticky-bottom discipline,
  // errored-art tracking, jump pill) is the SHARED ChatPane component — the
  // same renderer the single-stream chat uses. The pane resets its follow
  // state when this key changes: a chat-tab switch, a merged-view toggle, or
  // a full-grid REPLACE (same tile id, new channel — the channel rides the
  // key so the new buffer starts with fresh follow state instead of the old
  // channel's).
  const chatResetKey = $derived(
    `${activeChatId ?? 'none'}:${activeSession?.channel ?? ''}:${mergedView ? 'merged' : 'single'}`,
  )

  // The pane's follow state drives the sessions' trim hold: the sessions whose
  // chat the pane DISPLAYS (the merged group while merged, else the active
  // tab's) hold their front-trim while the user is scrolled up reading
  // history — the WebKit engines have no scroll anchoring, so every
  // front-trimmed line would slide the visible text up. Every other session
  // keeps the normal cap, and a hold releases the moment its session leaves
  // the displayed set or the pane follows the bottom again.
  let chatFollowing = $state(true)
  $effect(() => {
    const following = chatFollowing
    const view = mergedView
    const group = mergedIds
    const active = activeChatId
    untrack(() => {
      const hold = !following
      const shown = view ? new Set(group) : active != null ? new Set([active]) : new Set<string>()
      for (const [id, s] of sessions) s.setHoldTrim(hold && shown.has(id))
      for (const [channel, s] of extraSessions) s.setHoldTrim(hold && shown.has(extraChatId(channel)))
    })
  })

  // A twitch.tv link clicked in chat or the pinned banner. Multi-view has no
  // player of its own (each tile owns one, and hijacking a tile for a clip
  // would kill a live stream), so every link — clips included — opens the
  // twitch page through the shared external opener (which toasts when no
  // opener works; App.svelte renders the toast at the root, above this
  // view). Only twitch URLs are ever interactive in the first place
  // (chat-links.ts).
  function openChatLink(url: string): void {
    openExternal(url)
  }

  // Badge art resolves against each entry's OWN session override inside the
  // shared ChatPane (resolveBadgeImageUrl(b, e.override)) — in the merged view
  // each entry carries its origin session's per-channel art, so channel A's
  // custom subscriber badge never bleeds onto channel B's messages.

  // The merged view needs no per-channel avatar URL state of its own for
  // TILES — the tile's polled liveStatus already carries it. Chat-only
  // members have no tile, so their avatar comes from the picker's one-shot
  // fetch (fallback initial otherwise).
  function mergeAvatarUrl(id: string): string | null {
    if (isExtraChatId(id)) return extraAvatars.get(extraChatChannel(id)) ?? null
    const s = tileStore.tiles.find((tile) => tile.id === id)?.liveStatus
    return s && (s.state === 'live' || s.state === 'offline') ? s.avatarUrl : null
  }

  const placeholderText = $derived(
    mergedView
      ? t('chat_waitingMessages')
      : activeSession
        ? activeSession.status === 'connected'
          ? t('chat_waitingMessages')
          : activeSession.status === 'connecting'
            ? t('chat_connecting')
            : activeSession.status === 'disconnected'
              ? t('chat_disconnected')
              : t('chat_joinToSee')
        : t('mv_noTiles'),
  )

  // ---- drag-to-reorder (pointer events on a tile's drag handle) ----
  // MultiView owns the drag because it can hit-test against every tile in the
  // grid. Dragging does NOT touch playback: the {#each} is keyed by the stable
  // tile.id, so on drop we only swap two array entries and Svelte MOVES the
  // existing DOM nodes (preserving each <video> + its hls.js instance). A small
  // movement threshold separates a click from a drag.
  let draggingId = $state<string | null>(null)
  let dropTargetId = $state<string | null>(null)
  const DRAG_THRESHOLD_PX = 4
  let dragStart: { x: number; y: number; id: string } | null = null
  let dragListeners = false

  function tileIdAtPoint(x: number, y: number): string | null {
    // elementsFromPoint operates in CSS layout pixels (already zoom-aware), so
    // hit-testing is correct at every uiScale. Walk the stack so an overlay
    // (focus surface / controls) over a tile still resolves to that tile.
    for (const el of document.elementsFromPoint(x, y)) {
      const tile = (el as HTMLElement).closest?.('[data-tile-id]') as HTMLElement | null
      if (tile) return tile.dataset.tileId ?? null
    }
    return null
  }

  function onDragMove(e: PointerEvent): void {
    if (!dragStart) return
    if (draggingId === null) {
      // Threshold gate: only become an active drag after a small movement, so a
      // handle click (e.g. to focus the tile) doesn't spuriously reorder.
      if (
        Math.abs(e.clientX - dragStart.x) < DRAG_THRESHOLD_PX &&
        Math.abs(e.clientY - dragStart.y) < DRAG_THRESHOLD_PX
      )
        return
      draggingId = dragStart.id
    }
    const over = tileIdAtPoint(e.clientX, e.clientY)
    dropTargetId = over && over !== dragStart.id ? over : null
    e.preventDefault()
  }

  function onDragUp(): void {
    if (draggingId && dropTargetId && draggingId !== dropTargetId) {
      tileStore.swap(draggingId, dropTargetId)
    }
    draggingId = null
    dropTargetId = null
    dragStart = null
    if (dragListeners) {
      document.removeEventListener('pointermove', onDragMove)
      document.removeEventListener('pointerup', onDragUp)
      document.removeEventListener('pointercancel', onDragUp)
      dragListeners = false
    }
  }

  function startDrag(tileId: string, e: PointerEvent): void {
    // Only react to primary button presses; make the tile the audio authority
    // too, so a handle interaction also claims the tile (audio + normally
    // chat — unless the merged view is showing and this tile is merged).
    activateTile(tileId)
    if (e.button !== 0) return
    dragStart = { x: e.clientX, y: e.clientY, id: tileId }
    if (!dragListeners) {
      document.addEventListener('pointermove', onDragMove)
      document.addEventListener('pointerup', onDragUp)
      document.addEventListener('pointercancel', onDragUp)
      dragListeners = true
    }
  }

  // ---- hideable status bar ----
  // Persisted via settings.mvStatusBarHidden; the hidden-state reveal strip
  // is described at its markup further below.

  // The status rows' "Up …" lines format from each stream's startedAt against
  // a ticking clock — the polled `uptime` string is frozen between tile
  // refreshes. One 1s interval for the whole grid, armed only while some tile
  // has a live startedAt to display.
  let uptimeNow = $state(Date.now())
  $effect(() => {
    const anyLive = tileStore.tiles.some(
      (tile) => tile.liveStatus.state === 'live' && tile.liveStatus.startedAt != null,
    )
    if (!anyLive) return
    const timer = setInterval(() => {
      uptimeNow = Date.now()
    }, 1000)
    return () => clearInterval(timer)
  })
  function tileUptime(s: LiveStatus): string {
    if (s.state !== 'live') return ''
    return s.startedAt != null ? formatUptimeElapsed(uptimeNow - s.startedAt) : s.uptime
  }

  // ---- resizable tile splits (#3) -------------------------------------------
  // splitX / splitY are the column / row split ratios (0.15–0.85, default 0.5).
  // They are NOT persisted (multi-view itself is never persisted) — they reset
  // on every multi-view session. Dragging a splitter handle updates the ratio;
  // the grid template is recomputed reactively via inline style on .mv-grid.
  // For the 3-tile layout the 4-column grid naturally centers tile3 at 50/50;
  // dragging the column splitter shifts it towards the larger tile (expected).
  let splitX = $state(0.5)
  let splitY = $state(0.5)
  let gridEl = $state<HTMLElement | undefined>(undefined)
  let splitDrag = $state<{ axis: 'x' | 'y' } | null>(null)

  const gridStyle = $derived.by(() => {
    if (count <= 1) return ''
    if (count === 2) return `grid-template-columns: ${splitX}fr ${1 - splitX}fr;`
    if (count === 3) {
      const l = splitX * 0.5
      const r = (1 - splitX) * 0.5
      return `grid-template-columns: ${l}fr ${l}fr ${r}fr ${r}fr; grid-template-rows: ${splitY}fr ${1 - splitY}fr;`
    }
    return `grid-template-columns: ${splitX}fr ${1 - splitX}fr; grid-template-rows: ${splitY}fr ${1 - splitY}fr;`
  })

  // Explicit grid-area placement per tile for the 3-tile layout (tile3 centered
  // below the two top tiles). Uses inline style on each Tile's root element
  // instead of CSS nth-child selectors for deterministic placement. Returns ''
  // for other layouts so the grid auto-placement handles them.
  function tileGridArea(i: number): string {
    if (count === 3) {
      if (i === 0) return '1 / 1 / 2 / 3'
      if (i === 1) return '1 / 3 / 2 / 5'
      if (i === 2) return '2 / 2 / 3 / 4'
    }
    return ''
  }

  function startSplitDrag(axis: 'x' | 'y', e: PointerEvent): void {
    e.preventDefault()
    e.stopPropagation()
    splitDrag = { axis }
    // Capture the pointer for the whole gesture so the drag owns every
    // pointer event until release. Without it the moves keep landing on
    // whatever element sits under the pointer, fighting the tiles' own
    // handlers mid-gesture.
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      /* splitter gone mid-gesture */
    }
    document.addEventListener('pointermove', onSplitMove)
    document.addEventListener('pointerup', endSplitDrag)
    document.addEventListener('pointercancel', endSplitDrag)
  }

  function onSplitMove(e: PointerEvent): void {
    if (!splitDrag || !gridEl) return
    const rect = gridEl.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    if (splitDrag.axis === 'x') {
      splitX = Math.max(0.15, Math.min(0.85, (e.clientX - rect.left) / rect.width))
    } else {
      splitY = Math.max(0.15, Math.min(0.85, (e.clientY - rect.top) / rect.height))
    }
  }

  function endSplitDrag(): void {
    splitDrag = null
    document.removeEventListener('pointermove', onSplitMove)
    document.removeEventListener('pointerup', endSplitDrag)
    document.removeEventListener('pointercancel', endSplitDrag)
  }
  // Per-tile NATIVE-SURFACE seam insets (px per side): 1 where a splitter
  // line straddles the tile's edge. hls draws the 2px seam line OVER the
  // videos; a native surface would cover its half (it sits above the whole
  // webview), so the surface insets 1px per seam side and the real page
  // line stays visible — the grid seams look identical in both engines.
  // Layout mirrors tileGridArea: 3 tiles = two on top (split column right /
  // left + split row below), one centered below (split row above only —
  // its side edges have no splitters, matching hls where no line is drawn
  // there).
  const NO_SEAM = { top: 0, right: 0, bottom: 0, left: 0 }
  function tileSeams(i: number): { top: number; right: number; bottom: number; left: number } {
    if (count < 2) return NO_SEAM
    if (count === 2) {
      return i === 0 ? { top: 0, right: 1, bottom: 0, left: 0 } : { top: 0, right: 0, bottom: 0, left: 1 }
    }
    if (count === 3) {
      if (i === 0) return { top: 0, right: 1, bottom: 1, left: 0 }
      if (i === 1) return { top: 0, right: 0, bottom: 1, left: 1 }
      return { top: 1, right: 0, bottom: 0, left: 0 }
    }
    return i === 0
      ? { top: 0, right: 1, bottom: 1, left: 0 }
      : i === 1
        ? { top: 0, right: 0, bottom: 1, left: 1 }
        : i === 2
          ? { top: 1, right: 1, bottom: 0, left: 0 }
          : { top: 1, right: 0, bottom: 0, left: 1 }
  }
</script>

<div class="mv-main" style="--chat-size:{chatSize}px">
  <div class="mv-stage" class:mv-stage--native={tilesNative}>
    {#if count === 0}
      <div class="mv-empty">{t('mv_addStreamHint')}</div>
    {:else}
      <div
        class="mv-grid"
        class:mv-grid--1={count === 1}
        class:mv-grid--2={count === 2}
        class:mv-grid--3={count === 3}
        class:mv-grid--4={count === 4}
        class:mv-grid--framed={framed}
        class:mv-grid--ringed={gridFramed}
        bind:this={gridEl}
        style={gridStyle}
      >
        {#if framed}
          <div class="mv-gutter" style:clip-path={gutterClip} aria-hidden="true">
            {#if gridFrameRect}
              <ThemeFrame
                {...gridFrameRect}
                state={frameStateFor(tileStore.authority?.status ?? 'idle')}
                channel={tileStore.authority?.channel ?? null}
                backend={tileBackend(tileStore.authority?.id)}
              />
              {#if ringRect && ringId}
                <FrameRing {...ringRect} glideKey={ringId} />
              {/if}
            {:else if !gridFramed}
              {#each tileStore.tiles as tile (tile.id)}
                {@const rect = tileRects.get(tile.id)}
                {#if rect}
                  <ThemeFrame
                    {...rect}
                    state={frameStateFor(tile.status)}
                    channel={tile.channel}
                    backend={tileBackend(tile.id)}
                    rank={tileStore.isAuthority(tile.id) ? 'lead' : settings.mvFrames === 'thin' ? 'thin' : 'dim'}
                  />
                {/if}
              {/each}
            {/if}
          </div>
        {:else if tilesNative && mvGridBox}
          <!-- Stage backdrop for native tiles: paints the grid's #000 around
               the per-tile aperture holes (below every tile — DOM order —
               but above the app-wide backdrop, whose themed color it
               replaces inside the grid exactly like the grid's own
               background did on the hls path). -->
          <div class="mv-backdrop" aria-hidden="true">
            {#each mvBackdropRects as r, i (i)}
              <div
                class="mv-backdrop-rect"
                style={`left:${fmtBackdropPx(r.left - (mvGridBox?.x ?? 0))}px; top:${fmtBackdropPx(r.top - (mvGridBox?.y ?? 0))}px; width:${fmtBackdropPx(r.width)}px; height:${fmtBackdropPx(r.height)}px;`}
              ></div>
            {/each}
          </div>
        {/if}
        {#each tileStore.tiles as tile, i (tile.id)}
          <Tile
            {tile}
            isAuthority={tileStore.isAuthority(tile.id)}
            isDragging={draggingId === tile.id}
            isDropTarget={dropTargetId === tile.id}
            {onTileHandles}
            onTileActivate={activateTile}
            onTileDragStart={startDrag}
            gridArea={tileGridArea(i)}
            gutter={framed ? tileGutter(tileSeams(i), settings.mvFrames) : ''}
            mpvEnabled={tilesNative && mpvIds.get(tile.id) !== undefined}
            mpvId={mpvIds.get(tile.id) ?? 0}
            seams={framed ? NO_SEAM : tileSeams(i)}
          />
        {/each}
        {#if count >= 2}
          <!-- Column splitter (between left/right tiles). For 3 tiles it spans
               only the top-row height (between the two upper tiles). -->
          <div
            class="mv-splitter mv-splitter--col"
            class:mv-splitter--active={splitDrag?.axis === 'x'}
            style={count === 3
              ? `left:${(splitX * 100).toFixed(2)}%;top:0;height:${(splitY * 100).toFixed(2)}%;`
              : `left:${(splitX * 100).toFixed(2)}%;top:0;bottom:0;`}
            role="separator"
            aria-orientation="vertical"
            onpointerdown={(e) => startSplitDrag('x', e)}
            ondblclick={() => {
              splitX = 0.5
            }}
          ></div>
        {/if}
        {#if count >= 3}
          <!-- Row splitter (between the top row and the bottom tile/tiles). -->
          <div
            class="mv-splitter mv-splitter--row"
            class:mv-splitter--active={splitDrag?.axis === 'y'}
            style={`top:${(splitY * 100).toFixed(2)}%;left:0;right:0;`}
            role="separator"
            aria-orientation="horizontal"
            onpointerdown={(e) => startSplitDrag('y', e)}
            ondblclick={() => {
              splitY = 0.5
            }}
          ></div>
        {/if}
      </div>
    {/if}

    <!-- Multi-view status bar: every open stream, audio-authority tile most
         prominent. Same structure family as the single-stream bar (avatar /
         live badge / title / game / viewers); reads each tile's polled
         liveStatus so it refreshes with the favorites poll cadence and updates
         on authority change. Clicking a row makes that tile the authority (and
         moves chat to it) — a tile-level interaction.
         Hideable: a hide button collapses it; when hidden, a thin strip
         below the grid carries an always-visible focusable "show" button.
         Scope: MULTI-VIEW ONLY — the single-stream `.stream-info` bar
         integrates favorite/notification actions that must stay accessible, and
         keeping it untouched preserves the byte-identical multi-view-OFF
         baseline. -->
    {#if !settings.mvStatusBarHidden}
      <div class="mv-statusbar edge-host" role="status" aria-label={t('mv_statusBar')}>
        <BarEdge bar="status" />
        <button
          type="button"
          class="mv-statusbar-hide"
          onclick={() => settings.setMvStatusBarHidden(true)}
          aria-label={t('mv_hideStatusBar')}
          use:tooltip={t('mv_hideStatusBar')}
        >
          <svg
            viewBox="0 0 16 16"
            width="11"
            height="11"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"><path d="M3 6l5 5 5-5" /></svg
          >
        </button>
        {#each tileStore.tiles as tile (tile.id)}
          {@const s = tile.liveStatus}
          {@const up = tileUptime(s)}
          {@const authority = tileStore.isAuthority(tile.id)}
          <button
            type="button"
            class="mv-status-row"
            class:mv-status-row--active={authority}
            onclick={() => activateTile(tile.id)}
            aria-label={t('mv_focusTile') + ' — ' + channelLabel(tile.channel)}
            aria-current={authority ? 'true' : 'false'}
          >
            {#if (s.state === 'live' || s.state === 'offline') && s.avatarUrl}
              <img
                class="mv-status-avatar"
                data-platform={platformRing(tile.channel)}
                class:mv-status-avatar--off={s.state === 'offline'}
                src={picture(s.avatarUrl)}
                alt=""
              />
            {/if}
            <span class="mv-status-channel">{channelLabel(tile.channel)}</span>
            {#if platformTag(tile.channel)}
              <span class="platform-tag" data-platform-color={platformTag(tile.channel)}
                >{PLATFORM_NAMES[platformOf(tile.channel)]}</span
              >
            {/if}
            {#if s.state === 'live'}
              <span class="mv-status-live"><span class="mv-status-dot"></span>{t('liveBadge')}</span>
              <span class="mv-status-title" title={s.title}>{s.title}</span>
              <span class="mv-status-meta">
                {#if s.game}<span class="mv-status-game">{s.game}</span><span class="mv-status-sep">·</span>{/if}
                <span>{formatCompact(s.viewers)} {t('viewers')}</span>
                {#if up}<span class="mv-status-sep">·</span><span>{t('si_uptime', { uptime: up })}</span>{/if}
              </span>
            {:else if s.state === 'offline'}
              <span class="mv-status-offline">{t('offline')}</span>
            {:else}
              <span class="mv-status-loading">{tile.status === 'loading' ? t('player_loadingStream') : t('live')}</span>
            {/if}
          </button>
        {/each}
      </div>
    {:else}
      <!-- Hidden: a thin strip below the grid with a centered, ALWAYS-VISIBLE
           reveal button (a real <button>, so Tab reaches it). The strip is its
           own flex row beneath the grid → it cannot steal clicks from tiles or
           their controls. -->
      <div class="mv-statusbar-hoverzone" role="region" aria-label={t('mv_statusBar')}>
        <button
          type="button"
          class="mv-statusbar-reveal"
          onclick={() => settings.setMvStatusBarHidden(false)}
          aria-label={t('mv_showStatusBar')}
          aria-expanded={false}
        >
          <svg
            viewBox="0 0 16 16"
            width="11"
            height="11"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"><path d="M3 10l5-5 5 5" /></svg
          >
          <span class="mv-statusbar-reveal-label">{t('mv_showStatusBar')}</span>
        </button>
      </div>
    {/if}
  </div>

  {#if settings.chatVisible}
    <main class="mv-chat edge-host">
      <BarLayer part="chat" />
      <BarEdge bar="chat" />
      <!-- Per-message source mark for the merged view (snippet: shared by
           the message and notice branches below). Hidden entirely in the
           single-session view (e.channel is null there). -->
      {#snippet mergeBadge(e: ChatEntry)}
        {#if e.channel !== null}
          {@const av = e.tileId !== null ? mergeAvatarUrl(e.tileId) : null}
          <span class="mv-merge-src" title={channelLabel(e.channel)}>
            {#if av}
              <img
                class="mv-mini-avatar"
                data-platform={platformRing(e.channel)}
                src={picture(av)}
                alt=""
                loading="lazy"
              />
            {:else}
              <span
                class="mv-mini-avatar mv-mini-avatar--fallback"
                data-platform={platformRing(e.channel)}
                aria-hidden="true">{channelLabel(e.channel).charAt(0).toUpperCase()}</span
              >
            {/if}
          </span>
        {/if}
      {/snippet}

      <!-- Tab strip row: the MERGE button (left) + the chat tabs. Merging
           combines any subset of the open chats into one interleaved stream
           (see merged-chat.ts) — including chat-only channels added through
           the picker's input, which need no tile of their own; merged chats
           appear as ONE tab with their avatars stacked, and stop getting
           individual tabs. -->
      <div class="mv-chat-tabs-row">
        {#if tileStore.tiles.length >= 1}
          <div class="mv-merge-wrap">
            <button
              type="button"
              class="mv-merge-btn"
              class:mv-merge-btn--on={mergedIds.length >= 2}
              onclick={toggleMergePicker}
              title={t('mv_mergeChats')}
              aria-label={t('mv_mergeChats')}
              aria-expanded={mergePickerOpen}
            >
              <svg
                viewBox="0 0 16 16"
                width="14"
                height="14"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M2 4.5h7M6.5 2l3 2.5-3 2.5" />
                <path d="M14 11.5H7M9.5 9l-3 2.5 3 2.5" />
              </svg>
            </button>
            {#if mergePickerOpen}
              <!-- Invisible full-screen layer: any click outside the picker
                   (or re-clicking the button, handled above) closes it. -->
              <div class="mv-merge-backdrop" onclick={() => (mergePickerOpen = false)} role="presentation"></div>
              <div class="mv-merge-panel" role="group" aria-label={t('mv_mergeChats')}>
                <div class="mv-merge-title">{t('mv_mergeChats')}</div>
                {#each tileStore.tiles as tile (tile.id)}
                  {@const s = tile.liveStatus}
                  {@const checked = mergedIds.includes(tile.id)}
                  <button
                    type="button"
                    class="mv-merge-row"
                    class:mv-merge-row--checked={checked}
                    aria-pressed={checked}
                    disabled={!checked && mergedIds.length >= MAX_MERGED_SOURCES}
                    onclick={() => toggleMerged(tile.id)}
                  >
                    <span class="mv-tab-avatar-wrap">
                      {#if (s.state === 'live' || s.state === 'offline') && s.avatarUrl}
                        <img
                          class="mv-tab-avatar"
                          data-platform={platformRing(tile.channel)}
                          class:mv-tab-avatar--off={s.state === 'offline'}
                          src={picture(s.avatarUrl)}
                          alt=""
                        />
                      {:else}
                        <span
                          class="mv-tab-avatar mv-tab-avatar--fallback"
                          data-platform={platformRing(tile.channel)}
                          aria-hidden="true">{channelLabel(tile.channel).charAt(0).toUpperCase()}</span
                        >
                      {/if}
                    </span>
                    <span class="mv-merge-name">{channelLabel(tile.channel)}</span>
                    <span class="mv-merge-check" aria-hidden="true">{checked ? '✓' : ''}</span>
                  </button>
                {/each}
                <!-- Chat-only members (added via the input below): always
                     checked — they exist only AS members. Unticking removes
                     them, which the session reconcile answers by disposing
                     their headless IRC connection. -->
                {#each mergedExtras as channel (channel)}
                  {@const av = extraAvatars.get(channel)}
                  <button
                    type="button"
                    class="mv-merge-row mv-merge-row--checked"
                    aria-pressed="true"
                    title={t('mv_mergeChatOnly')}
                    onclick={() => toggleMerged(extraChatId(channel))}
                  >
                    <span class="mv-tab-avatar-wrap">
                      {#if av}
                        <img class="mv-tab-avatar" data-platform={platformRing(channel)} src={picture(av)} alt="" />
                      {:else}
                        <span
                          class="mv-tab-avatar mv-tab-avatar--fallback"
                          data-platform={platformRing(channel)}
                          aria-hidden="true">{channelLabel(channel).charAt(0).toUpperCase()}</span
                        >
                      {/if}
                    </span>
                    <span class="mv-merge-name">{channelLabel(channel)}</span>
                    <span class="mv-merge-check" aria-hidden="true">✓</span>
                  </button>
                {/each}
                <!-- Join a chat WITHOUT opening a stream for it. Enter
                     submits; a rejected name shows why below the field. -->
                <form class="mv-merge-add" onsubmit={onMergeAdd}>
                  <input
                    class="mv-merge-add-input"
                    type="text"
                    placeholder={t('mv_mergeAddPlaceholder')}
                    aria-label={t('mv_mergeAdd')}
                    bind:value={mergeAddValue}
                    oninput={() => (mergeAddError = null)}
                    autocomplete="off"
                    spellcheck="false"
                    maxlength="32"
                  />
                  <button type="submit" class="mv-merge-add-btn" title={t('mv_mergeAdd')} aria-label={t('mv_mergeAdd')}>
                    +
                  </button>
                </form>
                {#if settings.kickEnabled}
                  <PlatformSwitch value={mergeAddPlatform} onchange={(p) => (mergeAddPlatform = p)} />
                {/if}
                {#if mergeAddError}
                  <div class="mv-merge-error" role="alert">{mergeAddErrorText}</div>
                {/if}
              </div>
            {/if}
          </div>
        {/if}

        <!-- Tabs: one per tile, active = active chat. Clicking a tab moves ONLY
             the active chat — the audio authority stays where it is, so you can
             read one channel's chat while listening to another (asymmetric with
             tile clicks, which move both). Each tab is the channel's circular
             profile picture (from the tile's polled liveStatus; the channel
             initial stands in until the first poll lands), with a live dot for
             live channels — hover shows the channel name. Tabs share the strip
             width EQUALLY (max 4 tiles → 4 avatars quarter the bar). The strip
             still scrolls horizontally for absurdly narrow panes: its scrollbar
             is hidden, so the wheel is translated to horizontal scrolling — a
             bare overflow-x:auto strip would only scroll via shift+wheel, which
             reads as "the right tabs are unreachable". -->
        <div class="mv-chat-tabs" role="tablist" onwheel={onTabsWheel}>
          {#if mergedStack.length >= 2}
            <button
              type="button"
              class="mv-chat-tab"
              class:mv-chat-tab--active={mergedView}
              role="tab"
              aria-selected={mergedView}
              onclick={() => (mergedView = true)}
              title={mergedStack.map((m) => channelLabel(m.channel)).join(', ')}
              aria-label={t('mv_mergeChats')}
            >
              <span class="mv-tab-avatar-stack">
                {#each mergedStack as m (m.key)}
                  <span class="mv-tab-stack-item">
                    {#if m.avatar}
                      <img
                        class="mv-tab-avatar mv-tab-avatar--stack"
                        data-platform={platformRing(m.channel)}
                        src={picture(m.avatar)}
                        alt=""
                      />
                    {:else}
                      <span
                        class="mv-tab-avatar mv-tab-avatar--stack mv-tab-avatar--fallback"
                        data-platform={platformRing(m.channel)}
                        aria-hidden="true">{channelLabel(m.channel).charAt(0).toUpperCase()}</span
                      >
                    {/if}
                  </span>
                {/each}
              </span>
            </button>
          {/if}
          {#each tileStore.tiles as tile (tile.id)}
            {#if !mergedIds.includes(tile.id)}
              {@const s = tile.liveStatus}
              <button
                type="button"
                class="mv-chat-tab"
                class:mv-chat-tab--active={!mergedView && tileStore.isActiveChat(tile.id)}
                role="tab"
                aria-selected={!mergedView && tileStore.isActiveChat(tile.id)}
                onclick={() => {
                  mergedView = false
                  tileStore.selectChat(tile.id)
                }}
                title={channelLabel(tile.channel)}
                aria-label={channelLabel(tile.channel)}
              >
                <span class="mv-tab-avatar-wrap">
                  {#if (s.state === 'live' || s.state === 'offline') && s.avatarUrl}
                    <img
                      class="mv-tab-avatar"
                      data-platform={platformRing(tile.channel)}
                      class:mv-tab-avatar--off={s.state === 'offline'}
                      src={picture(s.avatarUrl)}
                      alt=""
                    />
                  {:else}
                    <span
                      class="mv-tab-avatar mv-tab-avatar--fallback"
                      data-platform={platformRing(tile.channel)}
                      aria-hidden="true">{channelLabel(tile.channel).charAt(0).toUpperCase()}</span
                    >
                  {/if}
                  {#if s.state === 'live'}<span class="mv-tab-live-dot" aria-hidden="true"></span>{/if}
                </span>
              </button>
            {/if}
          {/each}
        </div>
      </div>

      <div class="mv-chat-body">
        <!-- The shared chat renderer (loop + sticky-bottom + jump pill). The
             attribution snippet renders the merged-view per-message source
             mark; in the single-session view entries carry no origin and it
             stays hidden. Padding matches the old mv-chat-scroll. -->
        <ChatPane
          entries={chatEntries}
          placeholder={placeholderText}
          onlink={openChatLink}
          resetKey={chatResetKey}
          onfollow={(f) => (chatFollowing = f)}
          liftJump={chatModeKeys.length > 0}
          padding="6px 8px"
          attribution={mergeBadge}
        />
        {#if activePin}
          <PinnedMessage
            pin={activePin}
            thirdParty={activeSession?.thirdParty ?? new Map()}
            onlink={openChatLink}
            ondismiss={(pinId) => pinnedChat.dismiss(pinId)}
          />
        {/if}
        {#if chatModeKeys.length > 0}
          <!-- Floating chat-mode pill (shared component — see
               ChatModesPill.svelte). -->
          <ChatModesPill modes={chatModeKeys} label={t('chat_chatModes')} />
        {/if}
      </div>
    </main>
  {/if}
</div>

<style>
  .mv-main {
    display: flex;
    flex-direction: row;
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }
  .mv-stage {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: #000;
    overflow: hidden;
  }
  /* Native-engine tiles: the stage and grid stop painting so the per-tile
     aperture holes reach the surfaces beneath; the mv-backdrop (first child
     of the grid) paints the #000 around them — identical pixels to the
     grid's own background on the hls path, seams included. */
  .mv-stage--native,
  .mv-stage--native .mv-grid {
    background: transparent;
  }
  .mv-backdrop {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .mv-backdrop-rect {
    position: absolute;
    background: #000;
  }
  .mv-empty {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    padding: 20px;
    text-align: center;
    background: var(--bg-app);
  }
  :global(:root[data-gradient]) .mv-empty {
    background: transparent;
  }
  :global(:root[data-motion]) .mv-empty {
    background: var(--stage-fill);
  }
  .mv-grid {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    display: grid;
    gap: 0;
    background: #000;
    position: relative;
  }
  .mv-grid--1 {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr;
  }
  .mv-grid--2 {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr;
  }
  /* 3: TWO equal tiles on top, ONE tile CENTERED below them (same width as each
     top tile). Uses a 4-column grid; tile placement is set via inline grid-area
     on each Tile (see tileGridArea), NOT nth-child — deterministic at every
     split ratio. At the default 50/50 split tile3 is perfectly centered. */
  .mv-grid--3 {
    grid-template-columns: 1fr 1fr 1fr 1fr;
    grid-template-rows: 1fr 1fr;
  }
  .mv-grid--4 {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr 1fr;
  }

  /* Resizable splitter handles. They are absolutely-positioned children of the
     grid (position:absolute removes them from grid flow so they don't affect
     tile placement or nth-child selectors — they're rendered after the tiles).
     A 2px visible line with a larger invisible hit area (via ::before). On
     hover or active-drag the line turns accent-colored. Double-click resets. */
  .mv-splitter {
    position: absolute;
    z-index: 3;
    background: var(--border);
    transition: background 100ms;
  }
  .mv-splitter::before {
    content: '';
    position: absolute;
    inset: -5px;
  }
  .mv-splitter--col {
    width: 2px;
    transform: translateX(-50%);
    cursor: col-resize;
  }
  .mv-splitter--row {
    height: 2px;
    transform: translateY(-50%);
    cursor: row-resize;
  }
  .mv-splitter:hover,
  .mv-splitter--active {
    background: var(--accent);
  }

  /* With a frame on, the tiles sit in gutters that show the theme (an animated
     one through its tint) instead of the grid's black, and the seam lines only
     show in use, or where one frame around the whole grid leaves them to part
     the tiles. */
  .mv-grid--framed {
    background: transparent;
  }
  .mv-gutter {
    isolation: isolate;
    position: absolute;
    inset: 0;
    overflow: clip;
    pointer-events: none;
    background: var(--stage-fill);
  }
  .mv-grid--framed .mv-splitter:not(:hover):not(.mv-splitter--active) {
    background: transparent;
  }
  .mv-grid--ringed .mv-splitter:not(:hover):not(.mv-splitter--active) {
    --seam: linear-gradient(color-mix(in srgb, var(--accent) 34%, transparent) 0 0);
  }
  /* Short of the frame; the upper tiles' seam of three ends at the row's. */
  .mv-grid--ringed .mv-splitter--col:not(:hover):not(.mv-splitter--active) {
    background: var(--seam) 0 var(--tf-room) / 100% calc(100% - 2 * var(--tf-room)) no-repeat;
  }
  .mv-grid--ringed.mv-grid--3 .mv-splitter--col:not(:hover):not(.mv-splitter--active) {
    background-size: 100% calc(100% - var(--tf-room));
  }
  .mv-grid--ringed .mv-splitter--row:not(:hover):not(.mv-splitter--active) {
    background: var(--seam) var(--tf-room) 0 / calc(100% - 2 * var(--tf-room)) 100% no-repeat;
  }

  /* Status bar — all streams, focused row prominent. */
  .mv-statusbar {
    position: relative;
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    gap: 1px;
    background: var(--bg-app);
    border-top: 1px solid var(--border);
    max-height: calc(40vh / var(--ui-zoom, 1));
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .mv-statusbar-hide {
    position: absolute;
    top: 4px;
    right: 6px;
    z-index: 2;
    width: 20px;
    height: 20px;
    border: none;
    border-radius: 4px;
    background: var(--bg-hover);
    color: var(--text-secondary);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    opacity: 0.7;
  }
  .mv-statusbar-hide:hover {
    opacity: 1;
    background: var(--bg-hover-faint);
    color: var(--text-primary);
  }
  /* Hidden-state strip: a thin strip beneath the grid. Never overlaps
     tiles/controls, so it cannot steal their clicks. The reveal button inside
     is a real focusable <button> (Tab surfaces it for keyboard users) and is
     ALWAYS visible (the old hover-to-reveal button was
     undiscoverable). */
  .mv-statusbar-hoverzone {
    flex: 0 0 auto;
    height: 12px;
    position: relative;
    background: var(--bg-app);
    border-top: 1px solid var(--border);
  }
  .mv-statusbar-reveal {
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 12px;
    padding: 0 10px;
    border: none;
    border-radius: 0 0 8px 8px;
    background: var(--bg-hover);
    color: var(--text-secondary);
    font-size: 11px;
    font-family: inherit;
    cursor: pointer;
    white-space: nowrap;
  }
  .mv-statusbar-reveal:hover,
  .mv-statusbar-reveal:focus-visible {
    color: var(--text-primary);
    background: var(--bg-hover-faint);
  }
  .mv-statusbar-reveal:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .mv-statusbar-reveal-label {
    line-height: 1;
  }
  .mv-status-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 12px;
    background: var(--bg-app);
    opacity: 0.6;
    border: none;
    border-left: 3px solid transparent;
    min-width: 0;
    width: 100%;
    font: inherit;
    text-align: left;
    color: inherit;
    cursor: pointer;
  }
  .mv-status-row:hover {
    background: var(--bg-hover);
    opacity: 0.85;
  }
  .mv-status-row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .mv-status-row--active {
    opacity: 1;
    border-left-color: var(--accent);
    background: var(--bg-hover-faint);
  }
  /* Gradient and animated themes: the status bar, the chat column and its
     tab strip turn see-through over the theme backdrop (theme-fx.css); the
     rows drop their own base so the bar's glass is the only layer. The grid
     itself keeps its #000. */
  :global(:root[data-gradient]) .mv-stage {
    background: transparent;
  }
  :global(:root[data-gradient]) .mv-statusbar,
  :global(:root[data-gradient]) .mv-statusbar-hoverzone {
    background: var(--glass-app);
  }
  :global(:root[data-gradient]) .mv-status-row:not(:hover):not(.mv-status-row--active) {
    background: transparent;
  }
  :global(:root[data-gradient]) .mv-chat {
    background: var(--panel-image), var(--glass-panel);
  }
  :global(:root[data-gradient]) .mv-chat-tabs-row {
    background: var(--glass-strip);
  }
  .mv-status-avatar {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    object-fit: cover;
    flex: 0 0 auto;
  }
  .mv-status-avatar--off {
    filter: grayscale(1);
    opacity: 0.6;
  }
  .mv-status-channel {
    font-weight: 700;
    flex: 0 0 auto;
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mv-status-live {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--live);
    font-size: 11px;
    font-weight: 700;
    flex: 0 0 auto;
  }
  .mv-status-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--live);
  }
  /* Animated themes: the live dots' glow pulses (theme-fx.css). */
  :global(:root[data-motion]) .mv-status-dot {
    position: relative;
  }
  :global(:root[data-motion]) .mv-status-dot::after,
  :global(:root[data-motion]) .mv-tab-live-dot::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: 0 0 6px 1px color-mix(in srgb, var(--live) 75%, transparent);
    opacity: 0;
    pointer-events: none;
    animation: var(--fx-live-pulse);
  }
  .mv-status-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
    flex: 1 1 auto;
    color: var(--text-primary);
  }
  .mv-status-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: 0 0 auto;
    color: var(--text-secondary);
    font-size: 12px;
  }
  .mv-status-game {
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mv-status-sep {
    opacity: 0.5;
  }
  .mv-status-offline {
    color: var(--text-secondary);
    font-size: 12px;
    font-style: italic;
  }
  .mv-status-loading {
    color: var(--text-secondary);
    font-size: 12px;
  }

  /* Chat pane. */
  .mv-chat {
    flex: 0 0 var(--chat-size);
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    border-left: 1px solid var(--border);
    overflow: hidden;
  }
  /* Tab strip row: merge button (fixed width) + the tabs (share the rest).
     Same 33px bar height as before the merge button existed (31px content +
     2px border on the row). */
  .mv-chat-tabs-row {
    position: relative; /* positioning context for the merge picker panel */
    flex: 0 0 auto;
    display: flex;
    border-bottom: 1px solid var(--border);
    background: var(--bg-app);
  }
  .mv-chat-tabs {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .mv-chat-tabs::-webkit-scrollbar {
    display: none;
  }

  /* Merge button + picker. The TABS ROW is the picker's positioning context
     (the wrap is only 36px wide — the panel's percentage max-width must
     resolve against the full pane width so it can never reach past the
     window's right border). */
  .mv-merge-wrap {
    flex: 0 0 auto;
    display: inline-flex;
  }
  .mv-merge-btn {
    width: 36px;
    height: 31px;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .mv-merge-btn:hover {
    background: var(--bg-hover-faint);
    color: var(--text-primary);
  }
  .mv-merge-btn--on {
    color: var(--accent);
    border-bottom-color: var(--accent);
  }
  .mv-merge-backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
  }
  .mv-merge-panel {
    position: absolute;
    top: calc(100% + 4px);
    /* Horizontally CENTERED on the chat pane (the tabs row is the
       containing block and spans the pane's full width). Width is capped
       to the pane minus 16px so the panel keeps ~8px clearance on BOTH
       sides — the pane can be as narrow as 200px, and an uncapped panel
       would extend past the window's right border, where the pane's
       overflow:hidden truncates it. */
    left: 50%;
    transform: translateX(-50%);
    z-index: 41;
    min-width: min(200px, calc(100% - 16px));
    max-width: min(280px, calc(100% - 16px));
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: var(--shadow-menu);
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .mv-merge-title {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-dim);
    padding: 2px 6px 4px;
  }
  .mv-merge-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 6px;
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-family: inherit;
    font-size: 12px;
    cursor: pointer;
    border-radius: 4px;
    text-align: left;
  }
  .mv-merge-row:hover {
    background: var(--bg-hover-faint);
    color: var(--text-primary);
  }
  .mv-merge-row--checked {
    color: var(--text-primary);
  }
  .mv-merge-name {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mv-merge-check {
    flex: 0 0 auto;
    width: 14px;
    color: var(--accent);
    font-weight: 700;
  }
  /* Unticked rows grey out at the group cap (adding is capped in BOTH
     paths — the row simply makes the checkbox path's no-op visible). */
  .mv-merge-row:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .mv-merge-row:disabled:hover {
    background: transparent;
    color: var(--text-secondary);
  }
  /* Chat-only member input: join a channel's chat without a tile. Sits
     below the member rows, separated by a hairline. */
  .mv-merge-add {
    display: flex;
    gap: 4px;
    margin-top: 4px;
    padding-top: 6px;
    border-top: 1px solid var(--border);
  }
  .mv-merge-add-input {
    flex: 1 1 auto;
    min-width: 0;
    padding: 4px 6px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-family: inherit;
    font-size: 12px;
  }
  .mv-merge-add-input:focus {
    outline: none;
    border-color: var(--accent);
  }
  .mv-merge-add-input::placeholder {
    color: var(--text-dim);
  }
  .mv-merge-add-btn {
    flex: 0 0 auto;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg-hover-faint);
    color: var(--text-secondary);
    font-family: inherit;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    padding: 0 9px;
  }
  .mv-merge-add-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .mv-merge-error {
    padding: 4px 6px 2px;
    font-size: 11px;
    line-height: 1.35;
    color: var(--text-secondary);
  }

  /* Stacked avatar cluster for the merged tab (tiles + chat-only members,
     MAX_MERGED_SOURCES circles at most): overlapping circles, each ringed in
     the strip background so they read separately. */
  .mv-tab-avatar-stack {
    display: inline-flex;
    align-items: center;
  }
  .mv-tab-stack-item {
    display: inline-flex;
    line-height: 0;
  }
  .mv-tab-stack-item + .mv-tab-stack-item {
    margin-left: -7px;
  }
  .mv-tab-avatar--stack {
    width: 18px;
    height: 18px;
    box-shadow: 0 0 0 1.5px var(--bg-app);
  }

  /* Per-message source mark in the merged stream: the origin channel's
     avatar (or initial) before the username. */
  .mv-merge-src {
    display: inline-flex;
    margin-right: 4px;
    vertical-align: -3px;
  }
  .mv-mini-avatar {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    object-fit: cover;
    display: block;
  }
  .mv-mini-avatar--fallback {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 8px;
    font-weight: 700;
  }
  .mv-chat-tab {
    /* Even distribution: each tab takes an EQUAL share of the strip (the
       grid holds at most 4 tiles, so 4 avatars fill the bar's width
       quartered; fewer tiles spread wider). The strip's overflow-x scroll
       + wheel handler remain as the safety net for absurdly narrow panes
       where even the 22px avatars stop fitting. */
    flex: 1 1 0;
    justify-content: center;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    padding: 0 8px;
    /* Avatar tabs: 31px content + the 2px underline = the same 33px strip
       height the text tabs had (7+7 padding + 17 line-box + 2 border) — the
       chat pane below must not shift by a pixel. */
    height: 31px;
  }
  .mv-chat-tab:hover {
    background: var(--bg-hover-faint);
  }
  .mv-chat-tab--active {
    border-bottom-color: var(--accent);
  }
  .mv-tab-avatar-wrap {
    position: relative;
    display: inline-flex;
  }
  .mv-tab-avatar {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    object-fit: cover;
    display: block;
  }
  /* No avatar yet (the tile's first status poll hasn't landed) — the channel
     initial stands in, themed like an empty profile circle. */
  .mv-tab-avatar--fallback {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 700;
  }
  .mv-tab-avatar--off {
    filter: grayscale(1);
    opacity: 0.6;
  }
  /* Live marker replacing the old text tabs' "●" prefix: a small dot on the
     avatar's corner, ringed in the strip background so it reads as a badge. */
  .mv-tab-live-dot {
    position: absolute;
    right: -2px;
    bottom: -2px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--live);
    border: 1.5px solid var(--bg-app);
  }

  .mv-chat-body {
    /* Anchor for the floating overlays (pinned-message card, chat-mode pill,
       jump button) so they position within the scroll area BELOW the chat
       tabs, not over them. */
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  /* The message list / jump pill styles live in the shared ChatPane component
     (chat rendering was deduplicated there — no local copies to keep in
     sync). */
</style>
