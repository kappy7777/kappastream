<script lang="ts">
  // The light ring around multi-view's audible tile while one theme frame goes
  // round the whole grid (theme-frames.css). It glides when the sound moves.
  import { untrack } from 'svelte'
  import { MediaQuery } from 'svelte/reactivity'

  interface Props {
    /** The tile's rect in the layer's own css px. */
    x: number
    y: number
    w: number
    h: number
    /** The tile: a change glides the ring from its last rect to the new one. */
    glideKey: string
  }
  const { x, y, w, h, glideKey }: Props = $props()
  const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)')
  let el = $state<HTMLElement | null>(null)

  // Gliding is a transform from the old rect, so the ring keeps its final
  // geometry throughout.
  let last: { key: string; x: number; y: number; w: number; h: number } | null = null
  $effect(() => {
    const next = { key: glideKey, x, y, w, h }
    untrack(() => {
      const prev = last
      last = next
      if (!prev || prev.key === next.key) return
      if (next.w < 1 || next.h < 1 || !el || typeof el.animate !== 'function') return
      if (reducedMotion.current) return
      el.animate(
        [
          {
            transform: `translate(${prev.x - next.x}px, ${prev.y - next.y}px) scale(${prev.w / next.w}, ${prev.h / next.h})`,
          },
          { transform: 'none' },
        ],
        { duration: 420, easing: 'cubic-bezier(0.3, 1.1, 0.4, 1)' },
      )
    })
  })
</script>

<div
  bind:this={el}
  class="tf-ring"
  aria-hidden="true"
  style:left="{x}px"
  style:top="{y}px"
  style:width="{w}px"
  style:height="{h}px"
></div>
