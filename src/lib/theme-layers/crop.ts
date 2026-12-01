// Cuts what is as large as its layer down to a rect of it. The band around a
// video and the layer behind the glass are shown as up to four strips; a plate
// or a fade of the whole size in each of them is memory and fill rate for
// something nobody sees.

import type { Shape } from './kit'
import type { Box } from './layout'

export const prop = (style: string, name: string): string | undefined =>
  new RegExp(`(?:^|;)\\s*${name}:([^;]+)`).exec(style)?.[1].trim()

export const without = (style: string, name: string): string =>
  style.replace(new RegExp(`(^|;)\\s*${name}:[^;]*`, 'g'), '$1')

/** A length in px; a bare 0 is one too. */
export const num = (style: string, name: string): number | undefined => {
  const m = new RegExp(`(?:^|;)\\s*${name}:(?:(-?[\\d.]+)px|(0)(?=;|$))`).exec(style)
  return m ? Number(m[1] ?? 0) : undefined
}

/** How far a set of keyframes carries what it moves, in px; null: too far to say. */
export type Reach = (animation: string) => { px: number; scale: number; moves: boolean; turns: boolean } | null

export function reachOf(body: string): ReturnType<Reach> {
  if (/skew|matrix|translate[^(]*\([^)]*%/.test(body) || (/rotate/.test(body) && /translate/.test(body))) return null
  let px = 0
  let scale = 0
  for (const m of body.matchAll(/translate[XY3d]*\(([^)]*)\)/g)) {
    for (const n of m[1].matchAll(/-?[\d.]+/g)) px = Math.max(px, Math.abs(Number(n[0])))
  }
  for (const m of body.matchAll(/scale[XY]?\(([^)]*)\)/g)) {
    for (const n of m[1].matchAll(/-?[\d.]+/g)) scale = Math.max(scale, Math.abs(Number(n[0]) - 1))
  }
  return { px, scale, moves: /transform/.test(body), turns: /rotate/.test(body) }
}

const f1 = (n: number): number => Math.round(n * 10) / 10

/** The element's box in its parent, when it is written in px or fills it. */
export function boxIn(s: Shape, pw: number, ph: number): Box | null {
  const style = s.style ?? ''
  if (/(?:^|;)\s*inset:0(?:;|$)/.test(style)) return { x: 0, y: 0, w: pw, h: ph }
  const x = num(style, 'left')
  const y = num(style, 'top')
  const len = (name: string, all: number): number | undefined => (prop(style, name) === '100%' ? all : num(style, name))
  const w = len('width', pw)
  const h = len('height', ph)
  return x === undefined || y === undefined || w === undefined || h === undefined ? null : { x, y, w, h }
}

export function place(style: string, b: Box): string {
  let s = style
  for (const name of ['inset', 'left', 'top', 'right', 'bottom', 'width', 'height']) s = without(s, name)
  return `left:${f1(b.x)}px;top:${f1(b.y)}px;width:${f1(b.w)}px;height:${f1(b.h)}px;${s.replace(/^;+/, '')}`
}

const meet = (a: Box, b: Box): Box | null => {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const w = Math.min(a.x + a.w, b.x + b.w) - x
  const h = Math.min(a.y + a.h, b.y + b.h) - y
  return w > 0 && h > 0 ? { x, y, w, h } : null
}

const grow = (b: Box, n: number): Box => ({ x: b.x - n, y: b.y - n, w: b.w + 2 * n, h: b.h + 2 * n })

/** Smaller than this, cutting gains nothing. */
const LARGE = 90_000

function shiftPattern(s: Shape, dx: number, dy: number): Shape {
  if (s.tag === 'pattern') {
    const at = (name: string): number => Number(s.attrs?.[name] ?? 0)
    return { ...s, attrs: { ...s.attrs, x: String(f1(at('x') - dx)), y: String(f1(at('y') - dy)) } }
  }
  return s.kids?.length ? { ...s, kids: s.kids.map((k) => shiftPattern(k, dx, dy)) } : s
}

/** A tiled plate (art/kit): its pattern is moved so the cut shows the same part of it. */
function cutPlate(s: Shape, r: Box, own: Box): Shape | null {
  const [axis, tile, pad, slant] = s.attrs!['data-p'].split(' ')
  const t = Number(tile)
  const p = Number(pad)
  const k = Math.tan((Number(slant) * Math.PI) / 180)
  const style = s.style ?? ''
  const inner = s.kids?.[0]
  if (!inner) return s
  const origin = prop(style, 'transform-origin')?.split(' ') ?? []
  if (axis === 'y') {
    const c = { x: r.x - p, y: r.y, w: r.w + 2 * p, h: r.h }
    const at = place(style, c)
    return {
      ...s,
      style: k ? `${without(at, 'transform-origin')};transform-origin:${p}px ${f1(parseFloat(origin[1]) - r.y)}px` : at,
      kids: [
        shiftPattern({ ...inner, style: place(inner.style ?? '', { x: 0, y: -t, w: c.w, h: r.h + t }) }, r.x, r.y),
      ],
    }
  }
  // Sideways: a slanted plate is shifted by its slope, so what shows in the
  // rect comes from elsewhere along it.
  const ox = parseFloat(origin[0] ?? '0')
  const ends = [k * (r.x - ox), k * (r.x + r.w - ox)]
  const c = meet(own, { x: r.x, y: r.y - Math.max(...ends), w: r.w, h: r.h + Math.abs(ends[1] - ends[0]) })
  if (!c) return null
  const at = place(style, c)
  return {
    ...s,
    style: k ? `${without(at, 'transform-origin')};transform-origin:${f1(ox - c.x)}px 50%` : at,
    kids: [
      shiftPattern(
        { ...inner, style: place(inner.style ?? '', { x: -t, y: 0, w: c.w + t, h: c.h }) },
        c.x,
        c.y - own.y,
      ),
    ],
  }
}

/** What a box of no size (a point to turn about) may hold around it. */
const AROUND = 260
/** Shadows and drawings that reach over their box. */
const OVER = 60

/** Whether nothing of `s`, wherever its own motion takes it, can be seen in `r`. */
function gone(s: Shape, b: Box, r: Box, reach: Reach): boolean {
  const style = s.style ?? ''
  if (/(?:^|;)\s*transform:(?!scale[XY]?\(0?\.\d+\)(?:;|$))/.test(style) && b.w * b.h > 0) return false
  const anim = prop(style, 'animation') ?? 'none'
  const far = reach(anim)
  if (!far || (s.kids ?? []).some((k) => /animation:(?!none)/.test(JSON.stringify(k)) && !reachAll(k, reach)))
    return false
  const point = b.w * b.h === 0
  const n =
    far.px + (point ? AROUND : OVER + (far.scale + (far.turns ? 0.5 : 0)) * Math.max(b.w, b.h)) + inner(s, reach)
  return meet(grow(b, n), r) === null
}

const reachAll = (s: Shape, reach: Reach): boolean =>
  reach(prop(s.style ?? '', 'animation') ?? 'none') !== null && (s.kids ?? []).every((k) => reachAll(k, reach))

/** How far the moving things inside may go. */
const inner = (s: Shape, reach: Reach): number =>
  Math.max(
    0,
    ...(s.kids ?? []).map((k) => (reach(prop(k.style ?? '', 'animation') ?? 'none')?.px ?? 0) + inner(k, reach)),
  )

/** `s` cut to `r` (both in a parent of pw x ph), for a parent that now begins at `o`. */
function fit(s: Shape, r: Box, pw: number, ph: number, o: { x: number; y: number }, reach: Reach): Shape | null {
  const style = s.style ?? ''
  if (s.tag === 'svg') {
    const w = Number(s.attrs?.width)
    const h = Number(s.attrs?.height)
    const whole = !/overflow:visible/.test(style) && s.attrs?.viewBox === `0 0 ${s.attrs?.width} ${s.attrs?.height}`
    const c = whole && w * h > LARGE ? meet(r, { x: 0, y: 0, w, h }) : null
    if (whole && w * h > LARGE && !c) return null
    if (!c) return o.x || o.y ? { ...s, style: `${style};left:${f1(-o.x)}px;top:${f1(-o.y)}px` } : s
    return {
      ...s,
      attrs: {
        ...s.attrs,
        width: `${f1(c.w)}`,
        height: `${f1(c.h)}`,
        viewBox: `${f1(c.x)} ${f1(c.y)} ${f1(c.w)} ${f1(c.h)}`,
      },
      // What is cut off must not make the layer larger again.
      style: `${style};left:${f1(c.x - o.x)}px;top:${f1(c.y - o.y)}px;overflow:hidden`,
    }
  }
  const b = boxIn(s, pw, ph)
  if (!b) return s
  if (s.attrs?.['data-p'] !== undefined) {
    const plate = cutPlate(s, r, b)
    if (!plate) return null
    const at = boxIn(plate, pw, ph)!
    return { ...plate, style: place(plate.style ?? '', { ...at, x: at.x - o.x, y: at.y - o.y }) }
  }
  const moved = (): Shape => (o.x || o.y ? { ...s, style: place(style, { ...b, x: b.x - o.x, y: b.y - o.y }) } : s)
  if (gone(s, b, r, reach)) return null
  const inside = b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h
  const paints = /(?:background|box-shadow|border|mask)[\w-]*:/.test(style)
  if (s.tag === 'canvas' || inside || b.w * b.h < LARGE || paints || /(?:^|;)\s*transform:/.test(style)) return moved()
  // A child that is not placed in px stays where its parent's box puts it.
  if ((s.kids ?? []).some((k) => k.tag !== 'svg' && boxIn(k, b.w, b.h) === null)) return moved()
  const far = reach(prop(style, 'animation') ?? 'none')
  if (!far || far.turns) return moved()
  const c = meet(grow(r, far.px + far.scale * Math.max(b.w, b.h) * 0.5), b)
  if (!c) return null
  const d = { x: c.x - b.x, y: c.y - b.y }
  let at = place(style, { x: c.x - o.x, y: c.y - o.y, w: c.w, h: c.h })
  if (far.scale > 0) {
    const [ox, oy] = (prop(style, 'transform-origin') ?? '50% 50%').split(' ')
    const px = (v: string, all: number): number => (v.endsWith('%') ? (parseFloat(v) / 100) * all : parseFloat(v))
    at = `${without(at, 'transform-origin')};transform-origin:${f1(px(ox, b.w) - d.x)}px ${f1(px(oy, b.h) - d.y)}px`
  }
  const kids = (s.kids ?? [])
    .map((k) => fit(k, { ...c, x: d.x, y: d.y }, b.w, b.h, d, reach))
    .filter((k): k is Shape => k !== null)
  if ((s.kids ?? []).length > 0 && kids.length === 0) return null
  if (kids.some((k) => k.tag === 'canvas')) at += ';overflow:hidden'
  return { ...s, style: at, kids }
}

export function crop(shapes: readonly Shape[], r: Box, w: number, h: number, reach: Reach): Shape[] {
  return shapes.map((s) => fit(s, r, w, h, { x: 0, y: 0 }, reach)).filter((s): s is Shape => s !== null)
}

/** Marked by the adapter: a fade whose box can shrink to what it draws. Only a
 *  browser knows how large that is. */
export const FIT = 'data-fit'
const STROKE = 16

export function shrink(root: ParentNode): void {
  const todo: (() => void)[] = []
  for (const el of root.querySelectorAll<HTMLElement>(`[${FIT}]`)) {
    const art = el.firstElementChild
    if (!(art instanceof SVGSVGElement) || typeof art.getBBox !== 'function') continue
    const drawn = art.getBBox()
    const view = art.viewBox.baseVal
    const all = { x: view.x, y: view.y, w: view.width, h: view.height }
    const c =
      drawn.width > 0 || drawn.height > 0
        ? meet(grow({ x: drawn.x, y: drawn.y, w: drawn.width, h: drawn.height }, STROKE), all)
        : null
    if (!c) {
      todo.push(() => el.remove())
      continue
    }
    if (c.w * c.h > all.w * all.h * 0.8) continue
    const x = Math.floor(c.x)
    const y = Math.floor(c.y)
    const w = Math.ceil(c.x + c.w) - x
    const h = Math.ceil(c.y + c.h) - y
    const left = el.offsetLeft + art.clientLeft + (x - all.x)
    const top = el.offsetTop + (y - all.y)
    const css = getComputedStyle(el)
    const [ox, oy] = css.transformOrigin.split(' ').map(parseFloat)
    todo.push(() => {
      el.style.inset = 'auto'
      el.style.left = `${left}px`
      el.style.top = `${top}px`
      el.style.width = `${w}px`
      el.style.height = `${h}px`
      if (el.getAttribute(FIT) === 'move') el.style.transformOrigin = `${ox - (x - all.x)}px ${oy - (y - all.y)}px`
      art.setAttribute('width', `${w}`)
      art.setAttribute('height', `${h}`)
      art.setAttribute('viewBox', `${x} ${y} ${w} ${h}`)
      art.style.overflow = 'hidden'
      art.style.left = '0'
      art.style.top = '0'
    })
  }
  for (const f of todo) f()
}
