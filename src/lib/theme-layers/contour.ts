// Moss Contour: a map of the interface. The height of every point grows with
// its distance from the video, live channels are hills in the favorites and
// the active one is the summit; the lines of equal height bend around them.

import type { Box, ThemeLayout } from './layout'
import { allEdges, fieldOf, raised } from './art/kit'
import {
  levelled,
  markerCut,
  markRows,
  n1,
  part,
  path,
  rng,
  stroke,
  svg,
  times,
  timing,
  type LayerArt,
  type LayerScene,
  type Shape,
  type RowEdge,
} from './kit'

const LINE = '#9fd468'
const INDEX_LINE = '#d8efb8'
const CELL = 8
const GAP = 1.05
/** The level sets that fade into each other: the lines seem to move outwards,
 *  while nothing but opacity changes. */
const SETS = 6
const CYCLE = 24

type Bump = [x: number, y: number, radius: number, height: number]

interface Field {
  nx: number
  ny: number
  z: Float32Array
  max: number
}

function bumps(l: ThemeLayout): Bump[] {
  const r = rng(12)
  const out: Bump[] = []
  for (let i = 0; i < 26; i++) out.push([r() * l.w, r() * l.h, 46 + r() * 90, (r() - 0.45) * 2.3])
  const side = l.side
  if (side) {
    for (const row of side.rows) {
      if (!row.live) continue
      const x = side.x + side.w * (side.icons ? 0.5 : 0.74)
      const y = side.y + side.head + row.y + row.h / 2
      if (y < side.y + side.h) out.push([x, y, row.active ? 46 : 30, row.active ? 5.2 : 2.6])
    }
  }
  return out
}

function field(l: ThemeLayout): Field {
  const v = l.video
  const nx = Math.ceil(l.w / CELL) + 2
  const ny = Math.ceil(l.h / CELL) + 2
  const z = new Float32Array(nx * ny)
  const hills = bumps(l)
  let max = 0
  for (let j = 0; j < ny; j++) {
    const y = j * CELL
    for (let i = 0; i < nx; i++) {
      const x = i * CELL
      const d = Math.hypot(Math.max(v.x - x, x - v.x - v.w, 0), Math.max(v.y - y, y - v.y - v.h, 0))
      const wave = Math.sin(x * 0.011 + y * 0.007) * 9 + Math.sin(y * 0.019 - x * 0.004) * 7
      let h = Math.sqrt(d + 1) * 0.62 + (d > 2 ? wave * 0.07 * Math.min(1, d / 40) : 0)
      const near = Math.min(1, (d + 4) / 36)
      for (const [bx, by, s, k] of hills) {
        const e = ((x - bx) ** 2 + ((y - by) * 1.25) ** 2) / (s * s)
        if (e < 7) h += k * Math.exp(-e) * near
      }
      z[j * nx + i] = h
      if (h > max) max = h
    }
  }
  return { nx, ny, z, max }
}

/** Segments that share their ends, strung together: a third of the text and of
 *  what the browser keeps for it. */
export function chain(segs: readonly [string, string][]): string {
  const at = new Map<string, number[]>()
  segs.forEach(([p, q], i) => {
    for (const end of [p, q]) {
      const list = at.get(end)
      if (list) list.push(i)
      else at.set(end, [i])
    }
  })
  const done = new Uint8Array(segs.length)
  const next = (end: string): string | null => {
    const i = at.get(end)?.find((k) => !done[k])
    if (i === undefined) return null
    done[i] = 1
    return segs[i][0] === end ? segs[i][1] : segs[i][0]
  }
  let d = ''
  const walk = (from: string): void => {
    let end = next(from)
    if (end === null) return
    d += `M${from}`
    for (; end !== null; end = next(end)) d += `L${end}`
  }
  // Open lines from one of their ends first, then the closed ones.
  for (const [end, list] of at) if (list.length === 1) walk(end)
  for (const end of at.keys()) walk(end)
  return d
}

/** The lines at one level inside a rect (marching squares). */
function isoLine(f: Field, level: number, r: Box): string {
  const { nx, ny, z } = f
  const i0 = Math.max(0, Math.floor(r.x / CELL))
  const j0 = Math.max(0, Math.floor(r.y / CELL))
  const i1 = Math.min(nx - 2, Math.floor((r.x + r.w) / CELL))
  const j1 = Math.min(ny - 2, Math.floor((r.y + r.h) / CELL))
  const segs: [string, string][] = []
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i
      const a = z[k] - level
      const b = z[k + 1] - level
      const c = z[k + nx + 1] - level
      const e = z[k + nx] - level
      const m = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (e > 0 ? 8 : 0)
      if (m === 0 || m === 15) continue
      const x = i * CELL
      const y = j * CELL
      const top = `${n1(x + (CELL * a) / (a - b))} ${y}`
      const right = `${x + CELL} ${n1(y + (CELL * b) / (b - c))}`
      const bottom = `${n1(x + (CELL * e) / (e - c))} ${y + CELL}`
      const left = `${x} ${n1(y + (CELL * a) / (a - e))}`
      const seg = (p: string, q: string): void => {
        segs.push([p, q])
      }
      if (m === 1 || m === 14) seg(left, top)
      else if (m === 2 || m === 13) seg(top, right)
      else if (m === 3 || m === 12) seg(left, right)
      else if (m === 4 || m === 11) seg(right, bottom)
      else if (m === 6 || m === 9) seg(top, bottom)
      else if (m === 7 || m === 8) seg(left, bottom)
      else if (m === 5) {
        seg(left, top)
        seg(right, bottom)
      } else {
        seg(top, right)
        seg(left, bottom)
      }
    }
  }
  return chain(segs)
}

function lineSet(f: Field, set: number, r: Box): Shape[] {
  let thin = ''
  let thick = ''
  let n = 0
  for (let level = 0.9 + (GAP * set) / SETS; level < f.max; level += GAP, n++) {
    const d = isoLine(f, level, r)
    if (n % 4 === 1) thick += d
    else thin += d
  }
  return [path(thin, stroke(LINE, 1, 0.34)), path(thick, stroke(INDEX_LINE, 1.5, 0.5))]
}

const ISOLINES = 4
const LIFT = 7
const ridge = (t: number): number => Math.exp(-(((t + 0.34) / 0.3) ** 2)) + 0.7 * Math.exp(-(((t - 0.42) / 0.26) ** 2))

/** Two low hills in profile, one isoline above the other. */
function hill(e: RowEdge): Shape[] {
  return times(ISOLINES, (n) => {
    const lift = (1 - n / ISOLINES) * LIFT * e.k
    let d = ''
    for (let x = -e.m; x <= e.m + 0.1; x += 3) d += `${d ? 'L' : 'M'}${n1(e.cx + x)} ${n1(e.y - lift * ridge(x / e.m))}`
    const index = n === 0
    return path(d, stroke(index ? INDEX_LINE : LINE, index ? 1.2 : 0.9, (index ? 0.8 : 0.55) * (e.active ? 1.2 : 0.9)))
  })
}

/** The active row's field begins at the ridge of the hills above it, and its own
 *  hills stand in it. */
const crest = raised((t, q) => LIFT * q.k * ridge(t))
const base = raised((t, q) => (LIFT / ISOLINES) * q.k * ridge(t))

function draw(l: ThemeLayout): LayerArt {
  const f = field(l)
  const edges = allEdges(l)
  const side = l.side && { ...l.side, rows: levelled(l.side, (i) => (edges[i].live ? 3.4 * edges[i].k : 0)) }
  const active = fieldOf({ side }, base, { above: crest })
  return {
    rows: markRows({ ...l, side }, { line: LINE, wash: 'rgb(159 212 104/.14)' }, hill, active),
    ...markerCut(active),
    back: (r) =>
      times(SETS, (k) =>
        part('tl-set', r, timing(CYCLE, CYCLE - (k * CYCLE) / SETS), [
          svg(r.w, r.h, [
            { tag: 'g', attrs: { transform: `translate(${n1(-r.x)} ${n1(-r.y)})` }, kids: lineSet(f, k, r) },
          ]),
        ]),
      ),
  }
}

export const scene: LayerScene = { draw }
