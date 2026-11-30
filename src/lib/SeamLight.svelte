<script lang="ts">
  // The moving part of the "Line" bar lines: one light that circles the video
  // along the edges of the bars around it. Its four strips lie on the bars'
  // side of each edge, so it never paints over the video.
  interface Props {
    /** The area the bars surround, in css px of the fixed layer. */
    x: number
    y: number
    w: number
    h: number
  }
  const { x, y, w, h }: Props = $props()
  // Each side's share of the lap, so the light keeps one speed at any shape.
  const p = $derived(2 * (w + h))
  const marks = $derived({ a: w / p, b: 0.5, c: 0.5 + w / p })
  const LAP_MS = 14000
  const TAIL = 200
  let el = $state<HTMLElement | null>(null)

  // Built in script because the keyframe offsets depend on the shape.
  $effect(() => {
    const root = el
    const m = marks
    if (!root || typeof root.animate !== 'function' || p < 400) return
    const tail = TAIL / p
    const strips = root.querySelectorAll<HTMLElement>('u')
    const runs = [
      { axis: 'X', dir: 1, from: 0, to: m.a },
      { axis: 'Y', dir: 1, from: m.a, to: m.b },
      { axis: 'X', dir: -1, from: m.b, to: m.c },
      { axis: 'Y', dir: -1, from: m.c, to: 1 },
    ]
    const anims = runs.map((r, i) => {
      const at = (pct: string): string => `translate${r.axis}(${pct})`
      const start = at(r.dir > 0 ? '-100%' : '100%')
      const gone = at(r.dir > 0 ? `${TAIL}px` : `-${TAIL}px`)
      // The tail leaves after the corner; the last strip's tail wraps into
      // the next lap.
      const frames: Keyframe[] =
        i < 3
          ? [
              { offset: 0, transform: start },
              { offset: r.from, transform: start },
              { offset: r.to, transform: at('0%') },
              { offset: Math.min(1, r.to + tail), transform: gone },
              { offset: 1, transform: gone },
            ]
          : [
              { offset: 0, transform: at('0%') },
              { offset: tail, transform: gone },
              { offset: tail, transform: start },
              { offset: r.from, transform: start },
              { offset: 1, transform: at('0%') },
            ]
      return strips[i].animate(frames, { duration: LAP_MS, iterations: Infinity })
    })
    for (const a of anims) a.startTime = 0
    return () => anims.forEach((a) => a.cancel())
  })
</script>

<div
  bind:this={el}
  class="seam-light"
  aria-hidden="true"
  style:left="{x}px"
  style:top="{y}px"
  style:width="{w}px"
  style:height="{h}px"
>
  <i class="sl-t"><u></u></i>
  <i class="sl-r"><u></u></i>
  <i class="sl-b"><u></u></i>
  <i class="sl-l"><u></u></i>
</div>
