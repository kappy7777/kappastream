<script lang="ts">
  // Draws an animated theme's art into the app's bars (lib/theme-layers). The
  // art depends on where everything is, so the layout is measured as a whole
  // and redrawn when it changes; a part whose markup stays the same is left
  // alone, so its motion goes on.
  import { onMount, untrack } from 'svelte'
  import { backdropRects, type BackdropRect } from './native-aperture.svelte.ts'
  import { settings, type ThemeMotion } from './settings.svelte.ts'
  import type { VideoBackend } from './video-backend'
  import { around, measureLayout, type Box } from './theme-layers/layout'
  import { layerHosts, onLayerHosts, type LayerPart } from './theme-layers/hosts'
  import { layerScene } from './theme-layers'
  import { shrink } from './theme-layers/crop'
  import { pictures } from './theme-layers/art/kit'
  import { build, clipBox, part, type LayerScene, type Shape } from './theme-layers/kit'

  interface Props {
    /** What may be painted in native mode, in visual px; null on hls. */
    rects: readonly BackdropRect[] | null
    /** The picture and the picture with its frame, in visual px. */
    picture: Box | null
    framed: Box | null
    win: { w: number; h: number }
    zoom: number
    backend: VideoBackend | null
  }
  const { rects, picture, framed, win, zoom, backend }: Props = $props()

  // The art follows a layout that has come to rest, not every step towards it.
  const SETTLE_MS = 180

  // The scene of a theme before stays until the next one is there, so a switch
  // between two of them does not pass through the bare bars.
  let current = $state<{ motion: ThemeMotion; scene: LayerScene } | null>(null)
  let back = $state<HTMLElement | null>(null)

  $effect(() => {
    const motion = settings.themeMotion
    const load = layerScene(motion)
    if (!motion || !load) {
      current = null
      return
    }
    let wanted = true
    load().then(
      (scene) => {
        if (wanted) current = { motion, scene }
      },
      () => {
        if (wanted) current = null
      },
    )
    return () => {
      wanted = false
    }
  })

  $effect(() => {
    const motion = current?.motion
    const root = document.documentElement
    if (!motion) return
    root.dataset.layers = motion
    return () => {
      delete root.dataset.layers
    }
  })

  // All parts share one clock: it began at this point of the document's
  // timeline, and stands still while the video is paused.
  let paused = false
  let began = 0
  let stoppedAt = 0

  // The pause button, not a stall: a live stream that recovers pauses shortly.
  const PAUSE_MS = 600
  $effect(() => {
    const b = backend
    const root = document.documentElement
    if (!b) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const now = (): number => Number(document.timeline?.currentTime ?? 0)
    const set = (on: boolean): void => {
      if (on === paused) return
      if (on) {
        root.dataset.layersPaused = ''
        stoppedAt = now()
      } else {
        delete root.dataset.layersPaused
        began += now() - stoppedAt
      }
      paused = on
      // What a paused scene shows differently (signs go dim, meters rest).
      untrack(() => schedule(0))
    }
    const read = (): void => {
      if (timer) clearTimeout(timer)
      timer = null
      if (!b.paused) set(false)
      else timer = setTimeout(() => set(b.paused), PAUSE_MS)
    }
    const off = [b.on('pause', read), b.on('playing', read), b.on('play', read)]
    read()
    return () => {
      if (timer) clearTimeout(timer)
      for (const un of off) un()
      set(false)
    }
  })

  const drawn = new WeakMap<HTMLElement, string>()
  function fill(el: HTMLElement | null | undefined, shapes: Shape[]): void {
    if (!el) return
    const key = shapes.length > 0 ? JSON.stringify(shapes) : ''
    if ((drawn.get(el) ?? '') === key) return
    drawn.set(el, key)
    el.replaceChildren(...shapes.map((s) => build(s, pictures)))
    shrink(el)
    keepTime(el)
  }

  /** One clock for all parts, also for one that is redrawn later. */
  function keepTime(el: Element): void {
    if (typeof el.getAnimations !== 'function') return
    requestAnimationFrame(() => {
      for (const a of el.getAnimations({ subtree: true })) {
        if (a.effect?.getTiming().iterations !== Infinity) continue
        if (paused) a.currentTime = stoppedAt - began
        else if (a.startTime !== began) a.startTime = began
      }
    })
  }

  /** A rect of a layer with the art shown through it, placed as in the whole. */
  const slice = (r: Box, art: Shape[], w: number, h: number): Shape =>
    clipBox(r, [part('tl-hold', { x: -r.x, y: -r.y, w, h }, '', art)])

  /** The active row's marker is inside the list, beside the rows' art, and
   *  moves with it where its edge does. */
  function cutMarker(rows: HTMLElement | undefined, field?: string, low = 0): void {
    const list = rows?.parentElement
    if (field) list?.style.setProperty('--fav-field', field)
    else list?.style.removeProperty('--fav-field')
    list?.style.setProperty('--fav-low', `${low}px`)
    const marker = list?.querySelector('.fav-marker')
    if (!field || !marker || typeof marker.getAnimations !== 'function') return
    // Both are set: after a pause the rows go on from where they stood, which
    // is a little off the clock.
    if (rows && marker.getAnimations({ subtree: true }).some((a) => a.effect?.getTiming().iterations === Infinity)) {
      keepTime(rows)
      keepTime(marker)
    }
  }

  function draw(): void {
    const s = untrack(() => current?.scene)
    const host = (p: LayerPart): HTMLElement | undefined => layerHosts().get(p)
    if (!s) {
      stop?.()
      stop = null
      sheet.textContent = ''
      document.documentElement.removeAttribute('data-layers-own')
      for (const el of document.querySelectorAll<HTMLElement>('.theme-backdrop > i:first-child')) fill(el, [])
      for (const el of layerHosts().values()) fill(el, [])
      cutMarker(host('rows'))
      fill(back, [])
      return
    }
    if (win.w < 1 || win.h < 1) return
    const l = measureLayout(document, win, zoom, framed, s.foot === true)
    const native = rects !== null
    const art = s.draw(l, native, paused)
    document.documentElement.toggleAttribute('data-layers-own', s.keep === false)
    stop?.()
    stop = null
    sheet.textContent = art.css ?? ''
    for (const el of document.querySelectorAll<HTMLElement>('.theme-backdrop > i:first-child'))
      fill(el, art.scene ?? [])
    fill(host('title'), art.title ?? [])
    // The foot is the bottom of the sidebar: the end of the list's art, lined
    // up as if the list went on, stays there behind the rows as they scroll.
    const side = l.side
    const foot =
      side && side.foot > 0 && art.foot?.length
        ? [
            clipBox({ x: 0, y: side.h - side.foot, w: side.w, h: side.foot }, [
              part('tl-hold', { x: 0, y: side.foot - side.inner, w: side.w, h: side.inner }, '', art.foot),
            ]),
          ]
        : []
    fill(host('side'), [...(art.side ?? []), ...foot])
    const rows = host('rows')
    // A list that does not scroll must not start to because of its art.
    rows?.style.setProperty('--rows-h', l.side?.scrolls ? `${Math.floor(l.side.end)}px` : '100%')
    fill(rows, art.rows ?? [])
    cutMarker(rows, art.field, art.low)
    fill(host('chat'), art.chat ?? [])
    fill(host('status'), art.status ?? [])
    const stage = l.stage
    const stageArt = art.stage
    fill(
      host('stage'),
      stage && stageArt
        ? (l.playing && (native || s.keep === undefined)
            ? around(stage, l.video)
            : [{ x: 0, y: 0, w: stage.w, h: stage.h }]
          ).map((r) => slice(r, stageArt(r), stage.w, stage.h))
        : [],
    )
    const backArt = art.back
    const z = zoom || 1
    // On hls the video covers the middle; only native video needs the hole.
    const holes = picture && s.keep === undefined ? [picture] : []
    const list = rects ?? backdropRects({ x: 0, y: 0, w: win.w, h: win.h }, holes)
    fill(back, [
      ...(backArt
        ? list.map((b) => {
            const r = { x: b.left / z, y: b.top / z, w: b.width / z, h: b.height / z }
            return slice(r, backArt(r), l.w, l.h)
          })
        : []),
      ...(art.free?.length ? [part('tl-hold', { x: 0, y: 0, w: l.w, h: l.h }, '', art.free)] : []),
    ])
    if (art.after && back) stop = art.after(back)
  }

  const sheet = document.createElement('style')
  let stop: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  function schedule(wait = SETTLE_MS): void {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      untrack(draw)
      observe()
    }, wait)
  }

  // The bars come and go (sidebar mode, chat, theater mode), so what is watched
  // is renewed with every drawing.
  const WATCHED =
    '.bar, .bar-left, .bar-right, .search-wrap, .sidebar, .sidebar-list, .chat, .mv-chat, .mv-stage, .stream-info, .stream-info-row--meta, .stream-info-actions, .player-fold'
  let sizes: ResizeObserver | null = null
  let rowsSeen: MutationObserver | null = null
  let watched: Element[] = []
  function observe(): void {
    if (!untrack(() => current) || !sizes || !rowsSeen) return
    const now = [document.documentElement, ...document.querySelectorAll(WATCHED)]
    if (now.length === watched.length && now.every((el, i) => el === watched[i])) return
    watched = now
    sizes.disconnect()
    rowsSeen.disconnect()
    for (const el of now) sizes.observe(el)
    const list = document.querySelector('.sidebar-list')
    if (list) rowsSeen.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
  }
  onMount(() => {
    document.head.append(sheet)
    sizes = new ResizeObserver(() => schedule())
    rowsSeen = new MutationObserver((list) => {
      // The rows' own changes, not their content's and not the art's.
      if (list.some((m) => m.target instanceof Element && m.target.matches('.fav, .sidebar-list'))) schedule()
    })
    const off = onLayerHosts(() => schedule())
    return () => {
      off()
      stop?.()
      sheet.remove()
      if (timer) clearTimeout(timer)
      sizes?.disconnect()
      rowsSeen?.disconnect()
    }
  })

  $effect(() => {
    watched = []
    // A new scene is drawn at once, over the layout as it is.
    schedule(current ? 0 : SETTLE_MS)
  })
  $effect(() => {
    void rects
    void picture
    void framed
    void win
    void zoom
    untrack(() => schedule())
  })
</script>

<div class="theme-back" aria-hidden="true" bind:this={back}></div>
