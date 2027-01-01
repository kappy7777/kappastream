import type { ArtOut, ArtTheme, Edge } from './types'
import { rng, f1, svg, rect, circ, path, tile, scatter, drift, vid, rowsOf, raised } from './kit'
import type { Box } from '../layout'

type Point = [number, number]

/** Spacing of the points a way is traced with, in px. */
const PACE = 6
/** How fast a streak moves, in px a second. */
const SPEED = 46
/** How far apart streaks follow each other on a way, in px. */
const APART = { native: 1100, page: 700 }
/** Room a streak keeps to the picture, in px: half its thickness and what a
 *  straight piece may be off its way. */
const CLEAR = 2
/** How far a piece of a streak may be off its way, in px. */
const OFF = 0.8
/** The most pieces a streak is made of: each is a moving part of its own. */
const PIECES = 3

/** The stretches of a way outside the picture, each from and to its edge. */
export function outside(points: Point[], v: Box): Point[][] {
  const x0 = v.x - CLEAR,
    x1 = v.x + v.w + CLEAR,
    y0 = v.y - CLEAR,
    y1 = v.y + v.h + CLEAR,
    inside = ([x, y]: Point): boolean => x > x0 && x < x1 && y > y0 && y < y1
  // Where the step from `o` (outside) to `n` (inside) meets the edge.
  const meets = (o: Point, n: Point): Point => {
    const dx = n[0] - o[0],
      dy = n[1] - o[1]
    let t = 0
    if (o[0] <= x0 && dx) t = Math.max(t, (x0 - o[0]) / dx)
    if (o[0] >= x1 && dx) t = Math.max(t, (x1 - o[0]) / dx)
    if (o[1] <= y0 && dy) t = Math.max(t, (y0 - o[1]) / dy)
    if (o[1] >= y1 && dy) t = Math.max(t, (y1 - o[1]) / dy)
    return [o[0] + dx * t, o[1] + dy * t]
  }
  const out: Point[][] = []
  let run: Point[] = []
  points.forEach((q, i) => {
    const before = points[i - 1]
    if (inside(q)) {
      if (run.length) out.push([...run, meets(before, q)])
      run = []
      return
    }
    if (before && inside(before)) run.push(meets(q, before))
    run.push(q)
  })
  if (run.length) out.push(run)
  return out
}

/** A way by its length: the point at a distance from its start, and where it
 *  heads there. Before its start and past its end it stands still. */
interface Way {
  long: number
  at: (u: number) => Point
  deg: (u: number) => number
}
export function wayOf(p: Point[]): Way {
  const far = [0]
  for (let i = 1; i < p.length; i++) far.push(far[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const long = far[far.length - 1]
  const step = (u: number): number => {
    let lo = 0,
      hi = p.length - 2
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1
      if (far[m] <= u) lo = m
      else hi = m - 1
    }
    return lo
  }
  const at = (u: number): Point => {
    const w = Math.max(0, Math.min(long, u)),
      i = step(w),
      t = (w - far[i]) / (far[i + 1] - far[i] || 1)
    return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t]
  }
  const deg = (u: number): number => {
    const a = at(Math.max(0, Math.min(long - 2, u - 1))),
      b = at(Math.min(long, Math.max(2, u + 1)))
    return Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.2958
  }
  return { long, at, deg }
}

/** How long a straight piece may be to stay on a way all along it. */
function straight(way: Way, most: number): number {
  for (let s = most; s > 8; s *= 0.85) {
    let ok = true
    for (let u = s; ok && u <= way.long; u += PACE) {
      const a = way.at(u - s),
        b = way.at(u)
      for (const t of [0.3, 0.5, 0.7]) {
        const m = way.at(u - s + s * t),
          d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        if (Math.abs((m[0] - a[0]) * (b[1] - a[1]) - (m[1] - a[1]) * (b[0] - a[0])) / d > OFF) ok = false
      }
    }
    if (ok) return s
  }
  return 8
}

/** The keyframes of a straight piece whose ends follow a way `head` and `tail`
 *  px behind the streak's front, which goes `total` px in one round. Both ends
 *  stop at the ends of the way, so the streak comes out of the picture's edge
 *  and goes in behind it. Between two keyframes the browser moves the piece in
 *  a straight line, so they are as close as the way's bends ask for. */
function follow(way: Way, head: number, tail: number, total: number): string {
  interface Pose {
    x: number
    y: number
    deg: number
    long: number
  }
  const pose = (u: number, near: number): Pose => {
    const [x, y] = way.at(u - tail),
      [hx, hy] = way.at(u - head),
      long = Math.hypot(hx - x, hy - y),
      raw = long > 1 ? Math.atan2(hy - y, hx - x) * 57.2958 : way.deg(u - tail)
    return { x, y, deg: raw + 360 * Math.round((near - raw) / 360), long }
  }
  const stops = [0, head, tail, way.long + head, way.long + tail, total].sort((a, b) => a - b),
    keys: [number, Pose][] = [[0, pose(0, 0)]]
  const add = (to: number): void => {
    const [from, a] = keys[keys.length - 1]
    if (to - from < 0.5) return
    const b = pose(to, a.deg)
    if (to - from > PACE)
      for (let u = from + PACE / 2; u < to; u += PACE / 2) {
        const t = (u - from) / (to - from),
          [x, y] = way.at(u - tail),
          [hx, hy] = way.at(u - head),
          r = (a.deg + (b.deg - a.deg) * t) / 57.2958,
          l = a.long + (b.long - a.long) * t,
          px = a.x + (b.x - a.x) * t,
          py = a.y + (b.y - a.y) * t
        if (
          Math.hypot(px - x, py - y) > OFF ||
          Math.hypot(px + Math.cos(r) * l - hx, py + Math.sin(r) * l - hy) > OFF
        ) {
          add((from + to) / 2)
          add(to)
          return
        }
      }
    keys.push([to, b])
  }
  for (const u of stops) add(u)
  const f3 = (n: number): number => Math.round(n * 1000) / 1000
  return keys
    .map(
      ([u, q]) =>
        `${f3((u / total) * 100)}%{transform:translate(${f1(q.x)}px,${f1(q.y)}px) rotate(${f1(q.deg)}deg) scaleX(${f3(q.long / (tail - head))})}`,
    )
    .join('')
}

/** A streak's colour from its tail (0) to its front (1). */
function glow(t: number): string {
  const q = Math.max(0, (t - 0.6) / 0.4),
    mix = (a: number, b: number): number => Math.round(a + (b - a) * q)
  return `rgb(${mix(34, 182)} ${mix(211, 244)} ${mix(238, 255)}/${f1((t < 0.6 ? (0.55 * t) / 0.6 : 0.55 + 0.45 * q) * 100) / 100})`
}

const seam = raised((_, q) => 3.5 * q.k)

export const theme: ArtTheme = {
  seam,
  keep: true,
  css: '',
  draw(L) {
    const o: ArtOut = {},
      play = L.play === 'live' ? 'running' : 'paused',
      A = '#22d3ee',
      B = '#b6f4ff',
      v = vid(L),
      cx = v.x + v.w / 2,
      cy = v.y + v.h / 2,
      a = (v.w / 2) * 1.04,
      b = (v.h / 2) * 1.06
    // flow round an ellipse, integrated in stretched coordinates
    const trace = (y0: number): Point[] => {
      let x = (-40 - cx) / a,
        y = y0
      const p: Point[] = []
      for (let i = 0; i < 900 && x < (L.W + 40 - cx) / a; i++) {
        const r2 = x * x + y * y || 1e-6,
          r4 = r2 * r2
        const u = 1 - (x * x - y * y) / r4,
          w = (-2 * x * y) / r4
        const m = Math.hypot(u * a, w * b) || 1e-6,
          st = PACE / m
        x += u * st
        y += w * st
        if (x * x + y * y < 1.002) {
          const k = 1.002 / Math.sqrt(x * x + y * y)
          x *= k
          y *= k
        }
        p.push([cx + x * a, cy + y * b])
      }
      return p
    }
    let st = '',
      kf = '',
      parts = '',
      id = 0,
      ways = 0
    const R = rng(9)
    for (const y0 of [
      -1.5, -1.18, -0.92, -0.7, -0.5, -0.32, -0.17, -0.05, 0.05, 0.17, 0.32, 0.5, 0.7, 0.92, 1.18, 1.5,
    ]) {
      const points = trace(y0)
      st += 'M' + points.map((q) => f1(q[0]) + ' ' + f1(q[1])).join('L')
      for (const run of L.playing ? outside(points, v) : [points]) {
        const way = wayOf(run)
        // Under native video every moving part costs the picture: a third of the ways stay empty.
        if (way.long < 60 || (L.native && ways++ % 3 === 1)) continue
        // A streak is a row of straight pieces, none longer than its way allows.
        const wish = 45 + R() * 45,
          piece = straight(way, wish),
          n = Math.min(PIECES, Math.ceil(wish / piece)),
          each = Math.min(piece, wish / n),
          long = n * each,
          apart = APART[L.native ? 'native' : 'page'],
          count = Math.max(1, Math.round((way.long + long) / apart)),
          total = Math.max(way.long + long + 40, count * apart),
          h = 1.2 + R() * 1.6,
          op = f1((0.5 + R() * 0.5) * 100) / 100,
          start = R(),
          T = total / SPEED
        for (let k = 0; k < n; k++) {
          const name = `ab-${id++}`,
            from = 1 - (k + 1) / n,
            to = 1 - k / n,
            bend = from < 0.6 && to > 0.6 ? `,${glow(0.6)} ${f1(((0.6 - from) / (to - from)) * 100)}%` : ''
          kf += `@keyframes ${name}{${follow(way, k * each, (k + 1) * each, total)}}`
          for (let j = 0; j < count; j++)
            parts += `<i style="left:0;top:0;width:0;height:0;animation:${name} ${f1(T)}s linear ${f1(-T * ((j + start) / count))}s infinite ${play};will-change:transform"><i style="left:0;top:${f1(-h / 2)}px;width:${f1(each)}px;height:${f1(h)}px;right:auto;bottom:auto;${k ? '' : 'border-radius:0 2px 2px 0;'}background:linear-gradient(90deg,${glow(from)}${bend},${glow(to)});opacity:${op}"></i></i>`
        }
      }
    }
    o.css = kf
    const lanes = (q: Edge) => [
      [-1, 0, 1]
        .map((n) => {
          const y = q.y - 3.5 * q.k,
            d = n * 3 * q.k
          return path(
            `M${f1(q.cx - q.m)} ${f1(y)}C${f1(q.cx - q.m * 0.5)} ${f1(y)} ${f1(q.cx - q.m * 0.4)} ${f1(y + d)} ${f1(q.cx)} ${f1(y + d)}S${f1(q.cx + q.m * 0.5)} ${f1(y)} ${f1(q.cx + q.m)} ${f1(y)}`,
            'none',
            `stroke="${A}" stroke-width="1" stroke-opacity="${q.o(n ? 0.4 : 0.65)}"`,
          )
        })
        .join(''),
    ]
    const specks = (q: Edge, w: number) => {
      let s = ''
      for (let x = 0; x < w; x += 120)
        s +=
          rect(x + 20, q.y - 4 * q.k, 18, 1.2, B, `rx=".6" opacity="${q.o(0.85)}"`) +
          rect(x + 78, q.y - 3.4 * q.k, 11, 1, B, `rx=".5" opacity="${q.o(0.6)}"`)
      return s
    }
    o.back = svg(L.W, L.H, path(st, 'none', `stroke="${A}" stroke-width="1" stroke-opacity=".2"`))
    o.free = parts
    const mt = tile(
        360,
        300,
        scatter(360, 300, 30, 5, (r) => circ(0, 0, 0.5 + r() * 1.1, B, `opacity="${f1(0.25 + r() * 0.6)}"`)),
      ),
      dr = (r: Box, op: number) => drift(r, mt, { T: 26, op, run: play })
    o.title = dr(L.title, 0.8) + svg(L.title.w, L.title.h, rect(0, L.title.h - 1, L.title.w, 1, A, 'opacity=".35"'))
    if (L.side) {
      o.side = dr(L.side, 0.6)
      o.rows = rowsOf(L, {
        line: A,
        wash: 'rgb(34 211 238/.16)',
        run: play,
        live: lanes,
        seam,
        flow: { w: 120, T: 9, draw: specks },
      })
    }
    if (L.chat) o.chat = dr(L.chat, 0.5)
    if (L.status) o.status = dr(L.status, 0.6)
    o.stage = dr(L.stage, 0.9)
    return o
  },
}
