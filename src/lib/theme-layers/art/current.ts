import type { ArtOut, ArtTheme, Edge } from './types'
import { rng, f1, svg, rect, circ, path, tile, scatter, drift, vid, rowsOf } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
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
        // Never over the picture: what would cross a corner of it goes round.
        let X = cx + x * a
        let Y = cy + y * b
        const x0 = v.x - 5
        const x1 = v.x + v.w + 5
        const ya = v.y - 5
        const yb = v.y + v.h + 5
        if (X > x0 && X < x1 && Y > ya && Y < yb) {
          const near = Math.min(X - x0, x1 - X, Y - ya, yb - Y)
          if (near === Y - ya) Y = ya
          else if (near === yb - Y) Y = yb
          else if (near === X - x0) X = x0
          else X = x1
        }
        p.push([X, Y])
      }
      return p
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
      let k = ''
      for (let j = 0; j <= N; j++) {
        const q = Math.min(n - 1, Math.round((j / N) * (n - 1))),
          e = Math.min(n - 1, q + 3),
          s = Math.max(0, q - 3)
        k += `${f1((j / N) * 100)}%{transform:translate(${f1(p[q][0])}px,${f1(p[q][1])}px) rotate(${f1(Math.atan2(p[e][1] - p[s][1], p[e][0] - p[s][0]) * 57.3)}deg)}`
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
        flow: { w: 120, T: 9, draw: specks },
      })
    }
    if (L.chat) o.chat = dr(L.chat, 0.5)
    if (L.status) o.status = dr(L.status, 0.6)
    o.stage = dr(L.stage, 0.9)
    return o
  },
}
