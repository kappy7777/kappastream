<script lang="ts">
  // The gradient and animated themes' frame around a video (theme-frames.css
  // draws all of it from :root[data-frame-art]). Markup only: four rails, four
  // corners, two runners that lap the frame, and the flare. The caller
  // positions it inside a layer that covers the space around the video; in
  // native-video mode that layer's clip cuts the video's hole, so nothing here
  // ever paints over it.
  import { untrack } from 'svelte'
  import { MediaQuery } from 'svelte/reactivity'
  import { channelLabel } from './channel-name'
  import { chatRaidCount, chatSpeedMeter, frameRateFor } from './chat-pulse.svelte'
  import {
    easePace,
    FRAME_LOADING_PACE,
    frameAnimationRate,
    setAnimationSpeed,
    type FrameRank,
    type FrameState,
  } from './theme-frame'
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
    /** Only the lead moves. */
    rank?: FrameRank
  }
  const { x, y, w, h, state: frameState, channel, backend, rank = 'lead' }: Props = $props()

  let el = $state<HTMLElement | null>(null)

  // A still frame shows the state by dimming alone: no pace and no flare.
  const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)')
  const moves = $derived(
    rank === 'lead' && settings.themeMotion !== undefined && settings.themeFrameMotion && !reducedMotion.current,
  )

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
  let flare = $state<{ kind: 'join' | 'raid'; n: number; art: string | undefined } | null>(null)
  let flareCount = 0
  function fire(kind: 'join' | 'raid'): void {
    if (!moves) return
    flare = { kind, n: ++flareCount, art: settings.themeFrameArt }
  }
  // A flare that has played stays in the DOM: the still class would replay it
  // on the way out, and so would another theme's frame.
  $effect(() => {
    if (!moves || flare?.art !== settings.themeFrameArt) flare = null
  })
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

  // The chat's pace sets the frame's: from a rolling average, and so gradually
  // that no change shows. Connecting outruns any chat, with a quick ramp to
  // either side. The speed setting scales all of it.
  const PACE_MS = 1000
  const PACE_STEP = 1.015
  const RAMP_MS = 100
  const RAMP_STEP = 1.12
  const loading = $derived(shown === 'loading')
  let pace = 1
  let ramping = false
  function applySpeeds(): void {
    if (!el || typeof el.getAnimations !== 'function') return
    for (const a of el.getAnimations({ subtree: true })) {
      const speed = frameAnimationRate((a as CSSAnimation).animationName ?? '', pace, settings.themeFrameSpeed / 100)
      if (speed !== null) setAnimationSpeed(a, speed)
    }
  }
  $effect(() => {
    void settings.themeFrameSpeed
    if (moves) untrack(applySpeeds)
  })
  $effect(() => {
    const rush = loading
    const goal = rush ? FRAME_LOADING_PACE : 1
    const chatSpeed = channel ? chatSpeedMeter(channel) : null
    if (!moves) {
      // It starts over: a connect or a chat from before it held still is past.
      pace = 1
      ramping = false
    }
    if (!moves || !el) return
    if (rush) ramping = true
    const next = (): number => {
      if (ramping) return easePace(pace, goal, RAMP_STEP)
      const chatPace = chatSpeed ? frameRateFor(chatSpeed()) : 1
      return Math.abs(chatPace / pace - 1) < 0.01 ? pace : easePace(pace, chatPace, PACE_STEP)
    }
    let timer: ReturnType<typeof setTimeout>
    const step = (): void => {
      const to = next()
      if (to !== pace) {
        pace = to
        applySpeeds()
      }
      if (ramping && !rush && pace === goal) ramping = false
      timer = setTimeout(step, ramping ? RAMP_MS : PACE_MS)
    }
    // Fresh animations exist only after a style pass.
    const frame = requestAnimationFrame(() => {
      applySpeeds()
      step()
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  })
</script>

<!-- Rebuilt for another theme: its animations could keep the timings set on
     this one's (setAnimationSpeed). -->
{#key settings.themeFrameArt}
  <div
    bind:this={el}
    class="tf tf--{shown} tf--{rank}"
    class:tf--still={!moves}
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
    {#if channel}<span class="tf-title">{channelLabel(channel)}</span>{/if}
    {#if flare && flare.art === settings.themeFrameArt}
      {#key flare.n}<span class="tf-flare tf-flare--{flare.kind}"></span>{/key}
    {/if}
  </div>
{/key}
