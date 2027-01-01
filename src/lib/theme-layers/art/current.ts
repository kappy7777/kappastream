import type { ArtOut, ArtTheme, Edge } from './types'
import { rng, f1, svg, rect, circ, path, tile, scatter, drift, vid, rowsOf, raised } from './kit'
import type { Box } from '../layout'

/** The longest streak, in px: it trails behind the point that follows the way. */
const STREAK = 130
/** Samples along a move and along a streak, at most this far apart. */
const STEP = 3

/** How much a streak shortens or grows from one point of its way to the next,
 *  as a share of STREAK. */
const SHRINK = 0.05

/** How much of a streak fits behind a point that goes the way `deg` points,
 *  as a share of STREAK in steps of SHRINK. */
function room(v: Box, x: number, y: number, deg: number): number {
  const r = (deg * Math.PI) / 180
  // The ray back from the point against the picture with 2 px round it.
  let enter = 0,
    leave = Infinity
  for (const [at, d, lo, hi] of [
    [x, -Math.cos(r), v.x - 2, v.x + v.w + 2],
    [y, -Math.sin(r), v.y - 2, v.y + v.h + 2],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (at <= lo || at >= hi) return 1
      continue
    }
    const t0 = (lo - at) / d,
      t1 = (hi - at) / d
    enter = Math.max(enter, Math.min(t0, t1))
    leave = Math.min(leave, Math.max(t0, t1))
    if (enter >= leave) return 1
  }
  return Math.min(1, +(Math.floor(Math.max(0, enter - STEP) / STREAK / SHRINK) * SHRINK).toFixed(2))
}

/** Whether a streak passes over the picture while it moves from pose `a` to
 *  pose `b` ([x, y, degrees, length], as the keyframes write them; the length
 *  is a share of STREAK), each value going straight from one to the other. */
function crosses(v: Box, a: number[], b: number[]): boolean {
  const m = STREAK + 2
  if (
    Math.max(a[0], b[0]) + m < v.x ||
    Math.min(a[0], b[0]) - m > v.x + v.w ||
    Math.max(a[1], b[1]) + m < v.y ||
    Math.min(a[1], b[1]) - m > v.y + v.h
  )
    return false
  const turn = (Math.abs(b[2] - a[2]) * Math.PI * STREAK) / 180
  const grow = Math.abs(b[3] - a[3]) * STREAK
  const steps = Math.max(1, Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), turn, grow) / STEP))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      x = a[0] + (b[0] - a[0]) * t,
      y = a[1] + (b[1] - a[1]) * t,
      r = ((a[2] + (b[2] - a[2]) * t) * Math.PI) / 180,
      long = (a[3] + (b[3] - a[3]) * t) * STREAK
    for (let d = 0; ; d = Math.min(long, d + STEP)) {
      const px = x - Math.cos(r) * d,
        py = y - Math.sin(r) * d
      // 2 px: half the thickest streak, plus what sampling can miss.
      if (px > v.x - 2 && px < v.x + v.w + 2 && py > v.y - 2 && py < v.y + v.h + 2) return true
      if (d >= long) break
    }
  }
  return false
}

/** Free room around the picture, in px. */
const ROOM = 5
/** Spacing of the points of a way, in px: the streaks' speed counts in them. */
const PACE = 6

/** A way that never runs over the picture: each run of points that falls
 *  within ROOM of it is replaced by the way round its edge, corners included,
 *  from where the run begins to where it ends. */
export function keepOff(points: number[][], v: Box): number[][] {
  const x0 = v.x - ROOM,
    x1 = v.x + v.w + ROOM,
    ya = v.y - ROOM,
    yb = v.y + v.h + ROOM,
    W = x1 - x0,
    H = yb - ya,
    P = 2 * (W + H)
  const inside = (q: number[]): boolean => q[0] > x0 && q[0] < x1 && q[1] > ya && q[1] < yb
  // Where a point lies along the edge, clockwise from the top left corner,
  // after moving it straight out to the nearest side.
  const along = ([X, Y]: number[]): number => {
    const near = Math.min(Y - ya, x1 - X, yb - Y, X - x0)
    if (near === Y - ya) return X - x0
    if (near === x1 - X) return W + (Y - ya)
    if (near === yb - Y) return W + H + (x1 - X)
    return 2 * W + H + (yb - Y)
  }
  const at = (s: number): number[] => {
    const t = ((s % P) + P) % P
    if (t < W) return [x0 + t, ya]
    if (t < W + H) return [x1, ya + t - W]
    if (t < 2 * W + H) return [x1 - (t - W - H), yb]
    return [x0, yb - (t - 2 * W - H)]
  }
  // Where the step from `o` (outside) to `n` (inside) meets the edge.
  const meets = (o: number[], n: number[]): number[] => {
    let t = 0
    const dx = n[0] - o[0],
      dy = n[1] - o[1]
    if (o[0] <= x0 && dx) t = Math.max(t, (x0 - o[0]) / dx)
    if (o[0] >= x1 && dx) t = Math.max(t, (x1 - o[0]) / dx)
    if (o[1] <= ya && dy) t = Math.max(t, (ya - o[1]) / dy)
    if (o[1] >= yb && dy) t = Math.max(t, (yb - o[1]) / dy)
    return [o[0] + dx * t, o[1] + dy * t]
  }
  const out: number[][] = []
  for (let i = 0; i < points.length; i++) {
    if (!inside(points[i])) {
      out.push(points[i])
      continue
    }
    let j = i
    while (j + 1 < points.length && inside(points[j + 1])) j++
    const from = along(i > 0 ? meets(points[i - 1], points[i]) : points[i])
    const to = along(j + 1 < points.length ? meets(points[j + 1], points[j]) : points[j])
    let by = (((to - from) % P) + P) % P
    if (by > P / 2) by -= P
    // The corners on the way, then even steps between them.
    const lo = Math.min(from, from + by),
      hi = Math.max(from, from + by),
      stops = [from, from + by]
    for (const c of [0, W, W + H, 2 * W + H])
      for (const turn of [-P, 0, P]) if (c + turn > lo && c + turn < hi) stops.push(c + turn)
    stops.sort((m, n) => (by > 0 ? m - n : n - m))
    out.push(at(from))
    for (let k = 1; k < stops.length; k++) {
      const steps = Math.max(1, Math.round(Math.abs(stops[k] - stops[k - 1]) / PACE))
      for (let q = 1; q <= steps; q++) out.push(at(stops[k - 1] + ((stops[k] - stops[k - 1]) * q) / steps))
    }
    i = j
  }
  return out
}

const seam = raised((_, q) => 3.5 * q.k)

export const theme: ArtTheme = {
  seam,
  keep: true,
  css: '',
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#22d3ee',
      B = '#b6f4ff',
      v = vid(L),
      cx = v.x + v.w / 2,
      cy = v.y + v.h / 2,
      a = (v.w / 2) * 1.04,
      b = (v.h / 2) * 1.06
    // flow round an ellipse, integrated in stretched coordinates
    const lines: number[][][] = []
    const trace = (y0: number) => {
      let x = (-40 - cx) / a,
        y = y0
      const p = []
      for (let i = 0; i < 900 && x < (L.W + 40 - cx) / a; i++) {
        const r2 = x * x + y * y || 1e-6,
          r4 = r2 * r2
        const u = 1 - (x * x - y * y) / r4,
          w = (-2 * x * y) / r4
        const m = Math.hypot(u * a, w * b) || 1e-6,
          st = 6 / m
        x += u * st
        y += w * st
        if (x * x + y * y < 1.002) {
          const k = 1.002 / Math.sqrt(x * x + y * y)
          x *= k
          y *= k
        }
        p.push([cx + x * a, cy + y * b])
      }
      return keepOff(p, v)
    }
    ;[-1.5, -1.18, -0.92, -0.7, -0.5, -0.32, -0.17, -0.05, 0.05, 0.17, 0.32, 0.5, 0.7, 0.92, 1.18, 1.5].forEach((y) =>
      lines.push(trace(y)),
    )
    let st = '',
      kf = '',
      parts = ''
    const R = rng(9)
    lines.forEach((p, i) => {
      st +=
        'M' +
        p
          .filter((_, k) => k % 6 === 0)
          .map((q: number[]) => f1(q[0]) + ' ' + f1(q[1]))
          .join('L')
      const n = p.length,
        N = 16
      // A streak is straight and trails its point, so where the way turns round
      // a corner of the picture it would reach back into it: there it is only
      // as long as fits, also on the way from one point to the next, and it
      // shrinks and grows back over a few points rather than at once.
      const poses = p.map((_, q) => {
        const e = Math.min(n - 1, q + 3),
          s = Math.max(0, q - 3),
          x = f1(p[q][0]),
          y = f1(p[q][1]),
          deg = f1(Math.atan2(p[e][1] - p[s][1], p[e][0] - p[s][0]) * 57.3)
        return [x, y, deg, room(v, x, y, deg)]
      })
      for (let q = 0; q + 1 < n; q++) {
        const here = poses[q],
          next = poses[q + 1]
        while ((here[3] > 0 || next[3] > 0) && crosses(v, here, next)) {
          here[3] = Math.max(0, +(here[3] - SHRINK).toFixed(2))
          next[3] = Math.max(0, +(next[3] - SHRINK).toFixed(2))
        }
      }
      for (let q = 1; q < n; q++) poses[q][3] = Math.min(poses[q][3], +(poses[q - 1][3] + SHRINK).toFixed(2))
      for (let q = n - 2; q >= 0; q--) poses[q][3] = Math.min(poses[q][3], +(poses[q + 1][3] + SHRINK).toFixed(2))
      // The way keeps off the picture, but a streak goes in a straight line
      // from one keyframe to the next, which near the picture cuts across a
      // corner of it. Where a move would, a point of the way in between
      // becomes a keyframe too.
      const keys = [0]
      const add = (from: number, to: number): void => {
        if (to <= from) return
        if (to - from > 1 && crosses(v, poses[from], poses[to])) {
          const m = (from + to) >> 1
          add(from, m)
          add(m, to)
        } else keys.push(to)
      }
      for (let j = 1; j <= N; j++) add(keys[keys.length - 1], Math.min(n - 1, Math.round((j / N) * (n - 1))))
      let k = '',
        last = -1
      for (const q of keys) {
        const at = f1((q / (n - 1)) * 100),
          [x, y, deg, len] = poses[q]
        if (at <= last) continue
        last = at
        k += `${at}%{transform:translate(${x}px,${y}px) rotate(${deg}deg) scaleX(${len})}`
      }
      kf += `@keyframes ab-${i}{${k}}`
      const T = (n * 6) / 46
      for (let j = 0; j < (L.native ? 2 : 3); j++) {
        const l = 50 + R() * 80,
          h = 1.2 + R() * 1.6
        parts += `<i style="left:0;top:0;width:0;height:0;animation:ab-${i} ${f1(T)}s linear ${f1((-T * (j + R() * 0.7)) / (L.native ? 2 : 3))}s infinite ${run};will-change:transform"><i style="left:${f1(-l)}px;top:${f1(-h / 2)}px;width:${f1(l)}px;height:${f1(h)}px;right:auto;bottom:auto;border-radius:2px;background:linear-gradient(90deg,transparent,rgb(34 211 238/.55) 60%,${B});opacity:${f1(0.5 + R() * 0.5)}"></i></i>`
      }
    })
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
      dr = (r: Box, op: number) => drift(r, mt, { T: 26, op, run })
    o.title = dr(L.title, 0.8) + svg(L.title.w, L.title.h, rect(0, L.title.h - 1, L.title.w, 1, A, 'opacity=".35"'))
    if (L.side) {
      o.side = dr(L.side, 0.6)
      o.rows = rowsOf(L, {
        line: A,
        wash: 'rgb(34 211 238/.16)',
        run,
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
