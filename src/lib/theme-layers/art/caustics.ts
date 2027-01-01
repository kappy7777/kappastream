import type { ArtOut, ArtTheme, Edge } from './types'
import { rowsOf, f1, path, circ, raised } from './kit'
const seam = raised((_, q) => 3.4 * q.k)

export const theme: ArtTheme = {
  seam,
  keep: true,
  css: `:root[data-layers=caustics] .theme-backdrop::before{display:none!important}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#2ee6d0',
      B = '#d8fff8'
    const thread = (q: Edge) => {
      const strand = (ph: number, len: number) => {
        let d = '',
          n = 0
        for (let x = -q.m; x <= q.m + 0.1; x += 3) {
          const t = 1 - Math.pow(Math.abs(x) / q.m, 2.5)
          d +=
            (n++ ? 'L' : 'M') +
            f1(q.cx + x) +
            ' ' +
            f1(q.y - 3.4 * q.k + Math.sin((x / len) * 6.283 + ph) * 2.9 * q.k * t)
        }
        return d
      }
      const len = (q.m * 2) / 2.5,
        pen = (d: string, w: number, op: number) =>
          path(d, 'none', `stroke="${A}" stroke-width="${f1(w * 3)}" stroke-opacity="${q.o(op * 0.28)}"`) +
          path(d, 'none', `stroke="${B}" stroke-width="${w}" stroke-opacity="${q.o(op)}"`)
      const sparks = [-2, -1, 0, 1, 2].map((n) =>
        circ(q.cx + (n * len) / 2, q.y - 3.4 * q.k, 1.5 * q.k, '#fff', `opacity="${q.o(0.8)}"`),
      )
      return ['', pen(strand(0, len), 1.1, 0.75) + sparks.join(''), pen(strand(3.14, len), 1.1, 0.75) + sparks.join('')]
    }
    o.back = ''
    if (L.side) {
      o.side = ''
      o.rows = rowsOf(L, { line: A, wash: 'rgb(46 230 208/.14)', run, seam, live: thread })
    }
    return o
  },
}
