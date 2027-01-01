import type { ArtOut, ArtTheme, Edge } from './types'
import { f1, circ, tile, scatter, plate, vid, rowsOf, px, dvid, cross, liveAt, path, raised } from './kit'
import type { Box } from '../layout'
const seam = raised((_, q) => 3.4 * q.k)

export const theme: ArtTheme = {
  seam,
  keep: true,
  css: '',
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#a3e635',
      B = '#e9ffc0',
      v = vid(L),
      W = Math.round(L.W / 7),
      H = Math.round(L.H / 7)
    const b = liveAt(L).map((q) => [
      q.x - (L.side?.icons ? 28 : 54),
      q.y - q.h / 2,
      q.active ? 62 : 44,
      q.active ? 3.6 : 2,
    ])
    const fr = (p: number) =>
      px(W, H, (i, j) => {
        const x = i * 7,
          y = j * 7,
          d = dvid(v, x, y)
        if (d === 0 && x > v.x + 24 && x < v.x + v.w - 24 && y > v.y + 24 && y < v.y + v.h - 24) return [0, 0, 0, 0]
        let q =
          Math.sqrt(d + 6) * 0.62 +
          Math.sin(x * 0.012 + 1.3) * 0.9 +
          Math.sin(y * 0.017 - x * 0.006) * 1.1 +
          Math.sin((x + y) * 0.009) * 0.7
        for (const [bx, by, s, k] of b) q += k * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / (s * s))
        const c = Math.sin(q * 1.55 - p),
          t = Math.max(0, c),
          e = Math.pow(t, 2.2),
          g = Math.sin(q * 0.8 + p * 0 + 1)
        return [70 + 90 * e, 190 + 50 * e, 24 + 70 * e, Math.round(150 * e * (0.55 + 0.45 * Math.max(0, g)))]
      })
    const discharge = (q: Edge) => {
      const run2 = (ph: number, n: number, amp: number) => {
        let up = '',
          dn = ''
        for (let x = -q.m; x <= q.m + 0.1; x += 3) {
          const t = 1 - (x / q.m) ** 2,
            s = (0.7 + amp * (0.5 + 0.5 * Math.cos((x / q.m) * n * 3.1416 + ph))) * t * q.k
          up += (up ? 'L' : 'M') + f1(q.cx + x) + ' ' + f1(q.y - 3.4 * q.k - s)
          dn = 'L' + f1(q.cx + x) + ' ' + f1(q.y - 3.4 * q.k + s * 0.8) + dn
        }
        return up + dn + 'z'
      }
      return [
        path(run2(0, 5, 0.7), A, `opacity="${q.o(0.55)}"`),
        path(run2(0, 5, 3.1), '#8fdc2a', `opacity="${q.o(0.65)}"`) + path(run2(0, 5, 1.4), B, `opacity="${q.o(0.7)}"`),
        path(run2(3.1416, 5, 3.1), '#8fdc2a', `opacity="${q.o(0.65)}"`) +
          path(run2(3.1416, 5, 1.4), B, `opacity="${q.o(0.7)}"`),
      ]
    }
    o.back = cross(
      Array.from(
        { length: 8 },
        (_, k) =>
          `<canvas data-cv="${fr((k / 8) * Math.PI * 2)}" style="left:0;top:0;width:100%;height:100%"></canvas>`,
      ),
      26,
      run,
    )
    const sp = tile(
        300,
        380,
        scatter(300, 380, 26, 5, (r) =>
          circ(0, 0, 0.5 + r() * 1.1, r() < 0.5 ? B : A, `opacity="${f1(0.3 + r() * 0.6)}"`),
        ),
      ),
      p = (r: Box, q: number) => plate(r, sp, { T: 34, op: q, run, anim: 'kk-rise', sway: 13 })
    o.title = p(L.title, 0.8)
    if (L.side) {
      o.side = p(L.side, 0.6)
      o.rows = rowsOf(L, { line: A, wash: 'rgb(163 230 53/.14)', run, seam, live: discharge })
    }
    if (L.chat) o.chat = p(L.chat, 0.5)
    if (L.status) o.status = p(L.status, 0.6)
    o.stage = p(L.stage, 0.9)
    return o
  },
}
