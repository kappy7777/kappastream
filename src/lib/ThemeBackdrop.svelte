<script lang="ts">
  // The gradient and animated themes' backdrop (theme-fx.css): hidden under
  // every other theme; its three children carry an animated theme's motion.
  //
  // Over native video it must not cover an aperture hole. Cutting the hole
  // with clip-path makes WebKit draw the whole moving scene into a surface of
  // its own and mask it, every frame, which at 4K costs most of a 60 Hz
  // refresh. So the scene is shown through up to MAX_SLICES plain rectangles
  // instead, each with a copy of it in the same place: a rectangular clip is a
  // scissor. Only more complicated layouts (multi-view) are clipped.
  import { untrack } from 'svelte'
  import { backdropClipPath, MAX_SLICES, type BackdropRect } from './native-aperture.svelte.ts'
  import { settings } from './settings.svelte.ts'

  interface Props {
    /** The framed rect as --focus-* properties. */
    focusStyle: string | undefined
    /** What may be painted, in visual px, or null for the whole window. */
    rects: readonly BackdropRect[] | null
    /** The window in visual px. */
    win: { w: number; h: number }
    /** Visual px into the layer's own px. */
    fmt: (v: number) => string
  }
  const { focusStyle, rects, win, fmt }: Props = $props()

  const slices = $derived(rects && rects.length > 0 && rects.length <= MAX_SLICES ? rects : null)
  const clip = $derived(rects && !slices ? backdropClipPath(rects, fmt) : undefined)

  let host = $state<HTMLElement | null>(null)

  // The copies come and go with the layout but show one scene, so every
  // animation runs on the document's clock. It also keeps the scene where it
  // was when the video starts and the layer is rebuilt.
  function sync(): void {
    if (!host || typeof host.getAnimations !== 'function') return
    for (const a of host.getAnimations({ subtree: true })) {
      if (a.startTime !== 0 && a.effect?.getTiming().iterations === Infinity) a.startTime = 0
    }
  }
  $effect(() => {
    void settings.themeMotion
    void slices?.length
    const root = host
    if (!root) return
    untrack(sync)
    const frame = requestAnimationFrame(() => untrack(sync))
    root.addEventListener('animationstart', sync)
    return () => {
      cancelAnimationFrame(frame)
      root.removeEventListener('animationstart', sync)
    }
  })
</script>

<!-- display: contents; the backdrop's own layer is fixed. -->
<div class="theme-backdrop-host" bind:this={host} aria-hidden="true">
  {#if slices}
    {#each slices as r, i (i)}
      <div
        class="theme-backdrop-slice"
        style="left:{fmt(r.left)}px; top:{fmt(r.top)}px; width:{fmt(r.width)}px; height:{fmt(r.height)}px;"
      >
        <div
          class="theme-backdrop theme-backdrop--sliced"
          style="{focusStyle ?? ''} left:{fmt(-r.left)}px; top:{fmt(-r.top)}px; width:{fmt(win.w)}px; height:{fmt(
            win.h,
          )}px;"
        >
          <i></i>
          <i></i>
          <i></i>
        </div>
      </div>
    {/each}
  {:else}
    <div class="theme-backdrop" style={focusStyle} style:clip-path={clip}>
      <i></i>
      <i></i>
      <i></i>
    </div>
  {/if}
</div>

<style>
  .theme-backdrop-host {
    display: contents;
  }
  .theme-backdrop-slice {
    position: fixed;
    z-index: -2147483646;
    overflow: hidden;
    pointer-events: none;
    contain: strict;
  }
</style>
