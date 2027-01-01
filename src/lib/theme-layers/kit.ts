// Drawing helpers for the bar layers. A scene describes its art as plain
// shapes and `build` makes the elements, so no markup is ever parsed. The same
// layout gives the same shapes, so a part is only rebuilt when it changed.

import type { Box, LayoutRow, SideBox, ThemeLayout } from './layout'

export interface Shape {
  tag: string
  /** A text run. */
  text?: string
  attrs?: Record<string, string>
  style?: string
  kids?: Shape[]
}

export interface LayerArt {
  title?: Shape[]
  side?: Shape[]
  /** Scrolls with the favorites. */
  rows?: Shape[]
  /** What `rows` draws in the foot, in the same space; it stays at the bottom
   *  of the sidebar, behind the list. */
  foot?: Shape[]
  /** What the active row's marker is cut to, where the theme's lines are not
   *  the rows' own edges: a clip-path in the marker's px (theme-layers.css). */
  field?: string
  /** How far that reaches below the row, in px. */
  low?: number
  chat?: Shape[]
  status?: Shape[]
  /** Drawn once per rect around the video, in the stage's own px. */
  stage?: (r: Box) => Shape[]
  /** Behind the bars' glass; once per rect around the video, in window px. */
  back?: (r: Box) => Shape[]
  /** Window-wide, and never over the picture. */
  free?: Shape[]
  /** Inside the theme's own scene, over its first layer. */
  scene?: Shape[]
  /** Keyframes that depend on the layout. */
  css?: string
  /** Starts what draws while it runs; returns its end. */
  after?: (root: ParentNode) => () => void
}

/** The rows, each with the height its line is drawn at. Art that rises above the
 *  edge it stands on leaves less room over it than under the line before, and
 *  the text between the two looks low. So a line is let down by its `rise`, the
 *  height of its middle: in whole px, which keeps hairlines sharp, and a little
 *  less, as the text itself stands a little above the middle of its row. The
 *  last row only has that much room where the list goes on below it. */
export function levelled(
  side: Pick<SideBox, 'rows' | 'room'>,
  rise: (i: number) => number,
): (LayoutRow & { edge: number })[] {
  return side.rows.map((row, i) => {
    const sink = i === side.rows.length - 1 && side.room < MARKER_RISE ? 0 : Math.max(0, Math.round(rise(i) - 0.4))
    return { ...row, edge: row.y + row.h + sink }
  })
}

/** The outline of the active row's field: along its top, then back along its
 *  bottom, in the rows' px; `top` and `end` are the row's own edges. */
export interface RowField {
  top: number
  end: number
  points: number[][]
}

/** How far the active row's marker reaches above its row (theme-layers.css). */
export const MARKER_RISE = 12

/** The active row's field as the marker's clip-path. */
export function markerCut(field: RowField | null): Pick<LayerArt, 'field' | 'low'> {
  if (!field) return {}
  return {
    field: `polygon(${field.points.map(([x, y]) => `${n1(x)}px ${n1(y - field.top + MARKER_RISE)}px`).join(',')})`,
    low: Math.max(0, Math.ceil(Math.max(...field.points.map(([, y]) => y)) - field.end)),
  }
}

export interface LayerScene {
  /** Whether the theme's own scene stays behind the layers. */
  keep?: boolean
  /** Whether its picture under the list stays at the foot of the sidebar. */
  foot?: boolean
  draw: (l: ThemeLayout, native?: boolean, paused?: boolean) => LayerArt
}

const SVG_NS = 'http://www.w3.org/2000/svg'

const HTML = new Set(['i', 'b', 'canvas'])

/** Pictures worked out from a layout, by the id a canvas names. */
export type Pictures = ReadonlyMap<string, { w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> }>

export function build(shape: Shape, pics?: Pictures): Node {
  if (shape.text !== undefined) return document.createTextNode(shape.text)
  const el = HTML.has(shape.tag) ? document.createElement(shape.tag) : document.createElementNS(SVG_NS, shape.tag)
  if (shape.attrs) for (const [name, value] of Object.entries(shape.attrs)) el.setAttribute(name, value)
  if (shape.style) (el as HTMLElement | SVGElement).style.cssText = shape.style
  const pic = pics?.get(shape.attrs?.['data-cv'] ?? '')
  if (pic && el instanceof HTMLCanvasElement) {
    el.width = pic.w
    el.height = pic.h
    el.getContext('2d')?.putImageData(new ImageData(pic.data, pic.w, pic.h), 0, 0)
  }
  if (shape.kids) for (const kid of shape.kids) el.append(build(kid, pics))
  return el
}

export type Rng = () => number

export function rng(seed: number): Rng {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One decimal, no trailing zero. */
export const n1 = (v: number): string => String(Math.round(v * 10) / 10)
/** Two decimals, for opacities and scales. */
export const n2 = (v: number): string => String(Math.round(v * 100) / 100)

export function times<T>(count: number, f: (i: number) => T): T[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => f(i))
}

export function svg(w: number, h: number, kids: Shape[], defs: Shape[] = []): Shape {
  return {
    tag: 'svg',
    attrs: { width: n1(w), height: n1(h), viewBox: `0 0 ${n1(w)} ${n1(h)}` },
    kids: defs.length > 0 ? [{ tag: 'defs', kids: defs }, ...kids] : kids,
  }
}

export const path = (d: string, attrs: Record<string, string>): Shape => ({ tag: 'path', attrs: { d, ...attrs } })

export const stroke = (color: string, width: number, opacity = 1): Record<string, string> => ({
  fill: 'none',
  stroke: color,
  'stroke-width': n2(width),
  'stroke-opacity': n2(opacity),
})

export function rect(x: number, y: number, w: number, h: number, fill: string, opacity = 1): Shape {
  return { tag: 'rect', attrs: { x: n1(x), y: n1(y), width: n1(w), height: n1(h), fill, opacity: n2(opacity) } }
}

export type Stop = [offset: number, color: string, opacity: number]

const stopShapes = (stops: Stop[]): Shape[] =>
  stops.map(([offset, color, opacity]) => ({
    tag: 'stop',
    attrs: { offset: n2(offset), 'stop-color': color, 'stop-opacity': n2(opacity) },
  }))

export function gradient(id: string, stops: Stop[], vertical = true): Shape {
  const dir: Record<string, string> = vertical ? { x2: '0', y2: '1' } : {}
  return { tag: 'linearGradient', attrs: { id, ...dir }, kids: stopShapes(stops) }
}

export function radial(id: string, at: Record<string, string>, stops: Stop[]): Shape {
  return { tag: 'radialGradient', attrs: { id, ...at }, kids: stopShapes(stops) }
}

/** A positioned box; `cls` carries its look and motion (theme-layers.css). */
export function part(cls: string, b: Box, style = '', kids: Shape[] = []): Shape {
  const pos = `left:${n1(b.x)}px;top:${n1(b.y)}px;width:${n1(b.w)}px;height:${n1(b.h)}px`
  return { tag: 'i', attrs: { class: cls }, style: `${pos};${style}`, kids }
}

export const clipBox = (b: Box, kids: Shape[]): Shape => part('tl-clip', b, '', kids)

/** Duration and phase of an endless animation. */
export const timing = (seconds: number, phase: number): string =>
  `animation-duration:${n1(seconds)}s;animation-delay:${n1(-phase)}s`

/** A tiled plate that falls by one tile height, lined up with the window so
 *  that what falls passes from bar to bar. `area` is in window px; the plate is
 *  placed at `at` in its layer. A slant is a skew about the window's top. The
 *  opacity is the plate's own: on a parent it would cost a surface per frame. */
export function fallPlate(
  cls: string,
  tile: { w: number; h: number },
  area: Box,
  at: { x: number; y: number },
  opts: { opacity: number; slant?: number },
): Shape {
  const slant = opts.slant ?? 0
  const pad = slant ? Math.ceil(Math.tan((Math.abs(slant) * Math.PI) / 180) * (area.y + area.h)) + 4 : 0
  const w = area.w + 2 * pad
  const plate = part(
    `tl-plate ${cls}`,
    { x: 0, y: -tile.h, w, h: area.h + tile.h },
    `opacity:${n2(opts.opacity)};background-position:${n1(-(area.x - pad))}px ${n1(-area.y)}px`,
  )
  const skew = slant ? `transform-origin:${pad}px ${n1(-area.y)}px;transform:skewX(${slant}deg)` : ''
  return clipBox({ x: at.x, y: at.y, w: area.w, h: area.h }, [
    part('tl-hold', { x: -pad, y: 0, w, h: area.h }, skew, [plate]),
  ])
}

/** The lower edge of a live card: its middle, half its length, its y, its scale. */
export interface RowEdge {
  cx: number
  m: number
  y: number
  k: number
  active: boolean
}

/** The wash over the active row, as far as its field reaches. */
function washOf(w: number, field: RowField, color: string): Shape {
  const ys = field.points.map(([, y]) => y)
  const y = Math.floor(Math.min(...ys))
  const h = Math.ceil(Math.max(...ys)) - y
  const d = field.points.map(([px, py], i) => `${i ? 'L' : 'M'}${n1(px)} ${n1(py - y)}`).join('')
  const shade = gradient(
    'tl-wash',
    [
      [0.35, color, 0],
      [1, color, 1],
    ],
    false,
  )
  return part('tl-breathe', { x: 0, y, w, h }, timing(11, 0), [
    svg(w, h, [path(`${d}z`, { fill: 'url(#tl-wash)' })], [shade]),
  ])
}

/** The quiet mark of a theme's rows: a hairline under each, a soft glow at the
 *  end of live ones, a wash over the active one. */
export function markRows(
  l: ThemeLayout,
  colors: { line: string; wash: string },
  live?: (edge: RowEdge) => Shape[],
  field: RowField | null = null,
): Shape[] {
  const side = l.side
  if (!side) return []
  const inset = side.icons ? 8 : 10
  const lines: Shape[] = []
  const lights: Shape[] = []
  side.rows.forEach((row, i) => {
    const edge = row.edge ?? row.y + row.h
    if (row.live && live) {
      const m = side.w / 2 - (side.icons ? 5 : 10)
      lights.push(
        part('tl-breathe', { x: 0, y: edge - 16, w: side.w, h: 17 }, timing(11, (i % 4) * 3), [
          svg(side.w, 17, live({ cx: side.w / 2, m, y: 15, k: side.icons ? 0.7 : 1, active: row.active })),
        ]),
      )
    } else {
      lines.push(rect(inset, edge - 1, side.w - 2 * inset, 0.8, colors.line, row.live ? 0.5 : 0.15))
    }
    if (row.active && field) {
      lights.push(washOf(side.w, field, colors.wash))
    } else if (row.active) {
      lights.push(
        part(
          'tl-breathe',
          { x: 0, y: row.y, w: side.w, h: row.h },
          `background:linear-gradient(270deg,${colors.wash},transparent 65%);${timing(11, 0)}`,
        ),
      )
    }
  })
  return [svg(side.w, side.inner, lines), ...lights]
}
