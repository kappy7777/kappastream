<script lang="ts">
  // The lines around one of the app's bars under an animated theme (opt-in,
  // theme-frames.css). The host carries the class `edge-host`; the seam it
  // shares with the video is the side that moves.
  import { untrack } from 'svelte'
  import { settings } from './settings.svelte.ts'

  interface Props {
    bar: 'title' | 'side' | 'status' | 'chat'
    /** Stacked layout: the chat meets the video above it, not beside it. */
    stacked?: boolean
  }
  const { bar, stacked = false }: Props = $props()

  const shown = $derived(settings.themeMotion !== undefined && settings.barLines !== 'off')
  let el = $state<HTMLElement | null>(null)

  // The bars' animations belong together (the outline's glow passes from one
  // to the next) but the bars mount and show at different times, so every one
  // that starts is put on the document's clock.
  function sync(): void {
    if (!el || typeof el.getAnimations !== 'function') return
    for (const a of el.getAnimations({ subtree: true })) if (a.startTime !== 0) a.startTime = 0
  }
  $effect(() => {
    void settings.themeMotion
    void settings.barLines
    void settings.barLinesMotion
    const root = el
    if (!root) return
    const frame = requestAnimationFrame(() => untrack(sync))
    root.addEventListener('animationstart', sync)
    return () => {
      cancelAnimationFrame(frame)
      root.removeEventListener('animationstart', sync)
    }
  })
</script>

{#if shown}
  <span
    bind:this={el}
    class="bar-edge bar-edge--{bar} bar-edge--{settings.barLines}"
    class:bar-edge--stacked={stacked}
    aria-hidden="true"
  >
    <i class="be-t"><u></u></i>
    <i class="be-r"><u></u></i>
    <i class="be-b"><u></u></i>
    <i class="be-l"><u></u></i>
  </span>
{/if}
