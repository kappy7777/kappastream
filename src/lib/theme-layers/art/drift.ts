import type { ArtOut, ArtTheme, Dot, Edge } from './types'
import { rng, f1, halo, dots, circ, tile, scatter, plate, vid, rowsOf, path, raised } from './kit'
import type { Box } from '../layout'
const seam = raised((t, q) => (1 + t * t) / 2 + 4 * q.k * (1 - t * t) - 2.5)

export const theme: ArtTheme = {
  seam,
  rise: (q) => (q.live ? 4 * q.k : 0),
  keep: true,
  css: `@keyframes nd-o{to{transform:rotate(360deg)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#a066ff',
      B = '#f0dcff',
      v = vid(L),
      cx = v.x + v.w / 2,
      cy = v.y + v.h / 2,
      ky = 0.6,
      rx = v.w / 2
    const ring = (r0: number, r1: number, n: number, seed: number, T: number, big: number, cloud: number) => {
      // Drawn once, on a picture: what turns is a texture, not a huge drawing.
      const R = rng(seed),
        S = Math.ceil(r1 + 10),
        P = Math.min(2048, Math.round(2 * S * (L.native ? 0.8 : 1))),
        z0 = P / (2 * S),
        list: Dot[] = [],
        at = (a: number, q: number): [number, number] => [(S + Math.cos(a) * q) * z0, (S + Math.sin(a) * q) * z0]
      for (let i = 0; i < (cloud || 0); i++) {
        const a = R() * 6.283,
          [x, y] = at(a, r0 + (r1 - r0) * R()),
          l = 40 + R() * 90
        list.push([x, y, l * z0, [150, 90, 235], 0.5 * (0.25 + R() * 0.45), true, 0.28, a + 1.571])
      }
      for (let i = 0; i < n; i++) {
        const a = R() * 6.283,
          [x, y] = at(a, r0 + (r1 - r0) * Math.pow(R(), 0.8)),
          z = 0.4 + R() * R() * big,
          t = R()
        list.push([
          x,
          y,
          Math.max(0.6, z * z0),
          t < 0.35 ? [255, 255, 255] : t < 0.7 ? [240, 220, 255] : [201, 160, 255],
          0.3 + R() * 0.7,
          false,
        ])
        if (z > 1.2 && R() < 0.4) list.push([x, y, z * 3 * z0, [160, 102, 255], 0.25, false])
      }
      return `<i style="left:${f1(cx - S)}px;top:${f1(cy - S)}px;width:${2 * S}px;height:${2 * S}px;right:auto;bottom:auto;transform:rotate(-6deg) scaleY(${ky})"><i style="inset:0;animation:nd-o ${T}s linear infinite ${run};will-change:transform"><canvas data-cv="${dots(P, list)}" style="left:0;top:0;width:100%;height:100%"></canvas></i></i>`
    }
    const dust = (q: Edge) => {
      const g = ['', '']
      for (let n = 0; n < Math.round(70 * q.k); n++) {
        const t = (q.R() + q.R() + q.R()) / 1.5 - 1,
          x = q.cx + t * q.m,
          y = q.y - 1 - 3.2 * (1 - t * t) * q.k + (q.R() - 0.5) * 3 * (1 - t * t)
        g[n % 2] += circ(
          x,
          y,
          0.55 + q.R() * q.R() * 1.2,
          q.R() < 0.4 ? '#fff' : q.R() < 0.5 ? B : A,
          `opacity="${q.o(0.6 + q.R() * 0.4)}"`,
        )
      }
      const arc = `M${f1(q.cx - q.m)} ${f1(q.y - 1)}Q${f1(q.cx)} ${f1(q.y - 8 * q.k)} ${f1(q.cx + q.m)} ${f1(q.y - 1)}`
      return [
        path(arc, 'none', `stroke="${A}" stroke-width="5" stroke-opacity="${q.o(0.2)}" stroke-linecap="round"`),
        g[0],
        g[1],
      ]
    }
    o.back =
      ring(rx * 1.0, rx * 1.22, 420, 5, 120, 1.5, 26) +
      ring(rx * 1.16, rx * 1.46, 460, 9, 190, 1.8, 24) +
      ring(rx * 1.36, rx * 1.8, 420, 13, 290, 2.1, 18)
    const st = tile(
        420,
        420,
        scatter(420, 420, 36, 5, (r) => circ(0, 0, 0.4 + r() * 0.7, B, `opacity="${f1(0.25 + r() * 0.6)}"`)),
      ),
      p = (r: Box, q: number) => plate(r, st, { T: 90, op: q, run, sway: 19 })
    o.title = p(L.title, 0.7)
    if (L.side) {
      o.side = p(L.side, 0.6)
      o.rows = rowsOf(L, { line: A, wash: 'rgb(160 102 255/.16)', run, seam, live: dust })
    }
    if (L.chat) o.chat = p(L.chat, 0.5)
    if (L.status) o.status = p(L.status, 0.6)
    o.stage = p(L.stage, 0.9) + halo(L.stage.v, 34, '160 102 255', 0.4, { T: 14, run })
    return o
  },
}
