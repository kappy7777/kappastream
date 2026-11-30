<script lang="ts">
  // The animated themes' frame around a video (theme-frames.css draws all of
  // it from :root[data-motion]). Markup only: four rails, four corners, two
  // runners that lap the frame, and the flare. The caller positions it inside
  // a layer that covers the space around the video; in native-video mode that
  // layer's clip cuts the video's hole, so nothing here ever paints over it.
  import { untrack } from 'svelte'
  import { chatMessageTotal, chatRaidCount, frameRateFor } from './chat-pulse.svelte'
  import type { FrameState } from './theme-frame'
  import { settings } from './settings.svelte.ts'
  import type { VideoBackend } from './video-backend'

  interface Props {
    /** The framed rect in the layer's own css px. */
    x: number
    y: number
    w: number
    h: number
    state: FrameState
    /** The channel whose chat drives the pace and the raid flare. */
    channel: string | null
    /** What plays in it; its pause and resume show in the frame. */
    backend: VideoBackend | null
    /** A change glides the frame from its last rect to the new one. */
    glideKey?: string | null
  }
  const { x, y, w, h, state: frameState, channel, backend, glideKey = null }: Props = $props()

  let el = $state<HTMLElement | null>(null)

  // Whether playback is paused comes from the backend: the statuses know
  // connecting and playing, not the pause button. The delay rides out the
  // pause a live stall shows before it recovers.
  const PAUSE_MS = 600
  let paused = $state(false)
  $effect(() => {
    const b = backend
    paused = false
    if (!b) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const read = (): void => {
      if (timer) clearTimeout(timer)
      timer = null
      if (!b.paused) paused = false
      else timer = setTimeout(() => (paused = b.paused), PAUSE_MS)
    }
    const off = [b.on('pause', read), b.on('playing', read), b.on('play', read)]
    read()
    return () => {
      if (timer) clearTimeout(timer)
      for (const un of off) un()
    }
  })
  const shown = $derived<FrameState>(
    frameState === 'live' || frameState === 'paused' ? (paused ? 'paused' : 'live') : frameState,
  )

  // The flare: once when a stream starts, several times for a raid. Keyed so
  // each one restarts the animation.
  let flare = $state<{ kind: 'join' | 'raid'; n: number } | null>(null)
  let flareCount = 0
  function fire(kind: 'join' | 'raid'): void {
    flare = { kind, n: ++flareCount }
  }
  // Once per stream: a stream that was already playing when the frame came to
  // it, or that only rebuffers, does not flare.
  let seen: { channel: string | null; armed: boolean; played: boolean } = { channel: null, armed: false, played: false }
  $effect(() => {
    const now = shown
    const ch = channel
    untrack(() => {
      if (seen.channel !== ch || now === 'idle' || now === 'down') seen = { channel: ch, armed: false, played: false }
      if (now === 'loading' && !seen.played) seen.armed = true
      if (now === 'live') {
        if (seen.armed) fire('join')
        seen.armed = false
        seen.played = true
      }
    })
  })
  let lastRaid: { channel: string | null; n: number } = { channel: null, n: 0 }
  $effect(() => {
    const n = channel ? chatRaidCount(channel) : 0
    const raidsShown = settings.chatNoticesRaid
    untrack(() => {
      if (lastRaid.channel === channel && n > lastRaid.n && raidsShown) fire('raid')
      lastRaid = { channel, n }
    })
  })

  // The chat's pace sets the frame's, sampled rather than tracked per message;
  // connecting outruns any chat. Only what travels speeds up: glows and
  // flickers keep their own time, and the meters stop at double.
  const TRAVELS = /^tf-(flow2?|lap|turn|glimpse|pop|sweep)$/
  const METERS = /^tf-vu/
  const SAMPLE_MS = 4000
  const LOADING_RATE = 5
  const loading = $derived(shown === 'loading')
  $effect(() => {
    const root = el
    const ch = channel
    const rush = loading
    void settings.themeMotion // a switch starts the new theme's animations at rate 1
    if (!root || typeof root.getAnimations !== 'function') return
    let total = ch ? chatMessageTotal(ch) : 0
    let rate = 1
    const apply = (next: number): void => {
      rate = next
      for (const a of root.getAnimations({ subtree: true })) {
        const name = (a as CSSAnimation).animationName ?? ''
        if (TRAVELS.test(name)) a.updatePlaybackRate(next)
        else if (METERS.test(name)) a.updatePlaybackRate(Math.min(next, 2))
      }
    }
    // The animations of a theme just applied exist only after a style pass.
    const frame = requestAnimationFrame(() => apply(rush ? LOADING_RATE : 1))
    if (rush || !ch) return () => cancelAnimationFrame(frame)
    const timer = setInterval(() => {
      const now = chatMessageTotal(ch)
      const next = frameRateFor((now - total) / (SAMPLE_MS / 1000))
      total = now
      // Small changes are invisible and each one restarts the compositor's
      // copy of the animation.
      if (Math.abs(next - rate) > 0.12) apply(rate + (next - rate) * 0.6)
    }, SAMPLE_MS)
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(timer)
    }
  })

  // Gliding is a transform from the old rect, so the rails keep their final
  // geometry throughout.
  let last: { key: string | null; x: number; y: number; w: number; h: number } | null = null
  $effect(() => {
    const next = { key: glideKey, x, y, w, h }
    untrack(() => {
      const prev = last
      last = next
      if (!prev || prev.key === null || next.key === null || prev.key === next.key) return
      if (next.w < 1 || next.h < 1 || !el || typeof el.animate !== 'function') return
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const sx = prev.w / next.w
      const sy = prev.h / next.h
      // The origin is the frame's own corner; scaling moves the framed rect's
      // corner by the rail's share, which is too small to see mid-flight.
      el.animate(
        [
          { transform: `translate(${prev.x - next.x}px, ${prev.y - next.y}px) scale(${sx}, ${sy})` },
          { transform: 'none' },
        ],
        { duration: 420, easing: 'cubic-bezier(0.3, 1.1, 0.4, 1)' },
      )
    })
  })
</script>

<div
  bind:this={el}
  class="tf tf--{shown}"
  aria-hidden="true"
  style:--tf-x="{x}px"
  style:--tf-y="{y}px"
  style:--tf-w="{w}px"
  style:--tf-h="{h}px"
>
  <span class="tf-rail tf-t"><i></i><b></b></span>
  <span class="tf-rail tf-r"><i></i><b></b></span>
  <span class="tf-rail tf-b"><i></i><b></b></span>
  <span class="tf-rail tf-l"><i></i><b></b></span>
  <span class="tf-corner tf-tl"></span>
  <span class="tf-corner tf-tr"></span>
  <span class="tf-corner tf-br"></span>
  <span class="tf-corner tf-bl"></span>
  <span class="tf-run"><b></b></span>
  <span class="tf-run tf-run--2"><b></b></span>
  {#if channel}<span class="tf-title">{channel}</span>{/if}
  {#if flare}
    {#key flare.n}<span class="tf-flare tf-flare--{flare.kind}"></span>{/key}
  {/if}
</div>
