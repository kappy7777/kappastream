<script lang="ts">
  // Keyboard focus under an animated theme: one set of viewfinder brackets
  // that glides to the focused control. It stands in for the engine's focus
  // ring only while it is on screen (the root class below), so a control never
  // ends up without an indicator.
  import { onMount } from 'svelte'
  import { settings } from './settings.svelte.ts'

  interface Props {
    /** The measured UI-scale zoom (App's .zoom-probe). */
    zoomK: number
  }
  const { zoomK }: Props = $props()

  const ROOT_CLASS = 'ks-focus-brackets'
  const PAD = 3
  let target = $state<Element | null>(null)
  let box = $state<{ x: number; y: number; w: number; h: number } | null>(null)
  let keyboard = false

  function clear(): void {
    target = null
    box = null
  }

  // Whether the control is out of sight: scrolled out of a list, or part of
  // the chrome a fullscreen player covers.
  function hidden(el: Element, r: DOMRect): boolean {
    if (document.querySelector('.app--fullscreen') && !el.closest('.player')) return true
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p)
      if (o.overflowX === 'visible' && o.overflowY === 'visible') continue
      const c = p.getBoundingClientRect()
      if (c.width > 0 && c.height > 0 && (cx < c.left || cx > c.right || cy < c.top || cy > c.bottom)) return true
    }
    return false
  }

  function measure(): void {
    const el = target
    if (!el) return
    if (!el.isConnected || document.activeElement !== el) {
      clear()
      return
    }
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1 || hidden(el, r)) {
      box = null
      return
    }
    const k = zoomK || 1
    const next = { x: r.left / k - PAD, y: r.top / k - PAD, w: r.width / k + 2 * PAD, h: r.height / k + 2 * PAD }
    if (!box || box.x !== next.x || box.y !== next.y || box.w !== next.w || box.h !== next.h) box = next
  }

  function onFocusIn(e: FocusEvent): void {
    if (!keyboard || !(e.target instanceof Element) || e.target === document.body) {
      clear()
      return
    }
    target = e.target
    measure()
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Tab') keyboard = true
    }
    const onPointer = (): void => {
      keyboard = false
      clear()
    }
    const onFocusOut = (): void => {
      // A control removed while focused fires no focusin for its successor.
      setTimeout(measure, 0)
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('scroll', measure, { capture: true, passive: true })
    window.addEventListener('resize', measure)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('scroll', measure, { capture: true })
      window.removeEventListener('resize', measure)
      document.documentElement.classList.remove(ROOT_CLASS)
    }
  })

  const visible = $derived(box !== null && settings.themeMotion !== undefined)
  $effect(() => {
    document.documentElement.classList.toggle(ROOT_CLASS, visible)
  })
  // Layout can move the control without a scroll or resize (a list
  // re-sorting, a panel opening): re-measure while the brackets show.
  $effect(() => {
    if (!visible) return
    const timer = setInterval(measure, 250)
    return () => clearInterval(timer)
  })
</script>

{#if visible && box}
  <div
    class="focus-brackets"
    aria-hidden="true"
    style:width="{box.w}px"
    style:height="{box.h}px"
    style:transform="translate({box.x}px, {box.y}px)"
  >
    <i></i><i></i><i></i><i></i>
  </div>
{/if}
