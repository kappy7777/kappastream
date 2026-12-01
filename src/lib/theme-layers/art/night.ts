import type { ArtOut, ArtTheme } from './types'
import { rng, f1, svg, rect, circ, path, strips, breathe, px, fbm } from './kit'
export const theme: ArtTheme = {
  keep: true,
  css: `@keyframes sn-l{0%,100%{opacity:.12}50%{opacity:.85}}`,
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      lo = live ? 1 : 0.35,
      A = '#4f8bff',
      B = '#e6f0ff',
      R = rng(5),
      W = L.W,
      H = L.H
    // the Milky Way: noise along a diagonal
    const n = fbm(10, 5, 9, 5)
    const mw = px(320, 165, (i, j) => {
      const d = Math.abs(j / 165 - 0.08 - (i / 320) * 0.75) * 2.6,
        k = Math.exp(-d * d * 5),
        q = Math.max(0, n((i / 320) * 10, (j / 165) * 5) - 0.3) * 2.1
      return [120 + 60 * q, 165 + 50 * q, 255, Math.round(88 * k * q)]
    })
    const g = ['', '', '', '']
    for (let i = 0; i < 620; i++) {
      const x = R() * W,
        y = R() * H,
        z = 0.35 + Math.pow(R(), 3) * 1.5
      g[i % 4] +=
        circ(x, y, z, R() < 0.8 ? B : '#ffe9c8', `opacity="${f1(0.3 + R() * 0.7)}"`) +
        (z > 1.1 ? circ(x, y, z * 3.2, A, 'opacity=".2"') : '')
    }
    o.back =
      `<canvas data-cv="${mw}" style="left:0;top:0;width:100%;height:100%"></canvas>` +
      g
        .map(
          (s, i) =>
            `<i style="inset:0;animation:kk-bre ${11 + i * 4}s ease-in-out ${-i * 6}s infinite ${run};will-change:opacity">${svg(W, H, s)}</i>`,
        )
        .join('')
    const star = (x: number, y: number, r: number) =>
      circ(x, y, r * 3.4, A, 'opacity=".22"') +
      circ(x, y, r, B) +
      (r > 1.5
        ? path(
            `M${f1(x)} ${f1(y - r * 4)}L${f1(x + r * 0.34)} ${f1(y)} ${f1(x)} ${f1(y + r * 4)} ${f1(x - r * 0.34)} ${f1(y)}zM${f1(x - r * 4)} ${f1(y)}L${f1(x)} ${f1(y + r * 0.34)} ${f1(x + r * 4)} ${f1(y)} ${f1(x)} ${f1(y - r * 0.34)}z`,
            B,
            'opacity=".75"',
          )
        : '')
    const lines = (w: number, h: number, segs: number[][][], T: number, dl: number, op = 0.8) =>
      `<i style="inset:0;opacity:${lo}"><i style="inset:0;animation:sn-l ${T}s ease-in-out ${dl}s infinite ${run};will-change:opacity">${svg(w, h, path(segs.map(([a, b]) => `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`).join(''), 'none', `stroke="#9cc0ff" stroke-width="1" stroke-opacity="${op}"`))}</i></i>`
    const con = (
      w: number,
      h: number,
      x0: number,
      y0: number,
      ww: number,
      hh: number,
      pts: number[][],
      ed: number[][],
      T: number,
      dl: number,
      s = 1,
    ) => {
      const p = pts.map(([a, b, r]) => [x0 + a * ww, y0 + b * hh, r * s])
      return (
        lines(
          w,
          h,
          ed.map(([a, b]) => [p[a], p[b]]),
          T,
          dl,
        ) + svg(w, h, p.map((q: number[]) => star(q[0], q[1], q[2])).join(''))
      )
    }
    const F = [
      [
        [
          [0, 0.7, 1],
          [0.16, 0.3, 1.5],
          [0.34, 0.55, 1],
          [0.5, 0.2, 1.2],
          [0.7, 0.6, 1.6],
          [0.86, 0.35, 1],
          [1, 0.75, 1.1],
        ],
        [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
        ],
      ],
      [
        [
          [0, 0.3, 1.2],
          [0.25, 0.75, 1],
          [0.45, 0.25, 1.6],
          [0.7, 0.7, 1.1],
          [1, 0.3, 1.2],
          [0.62, 0.1, 0.9],
        ],
        [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [2, 5],
        ],
      ],
    ]
    {
      const { w, h } = L.title
      o.title = L.title.gaps
        .map(([a, c], i) => con(w, h, a + 10, 4, c - a - 20, h - 9, F[i % 2][0], F[i % 2][1], 23 + i * 6, -i * 9))
        .join('')
    }
    if (L.side) {
      const { w, rows, inner, icons } = L.side
      const p = rows.map((r, i) => [
        w - (icons ? 6 : 7 + ((i * 37) % 5)),
        r.y + r.h - (r.live ? 9 : r.h / 2),
        r.active ? 2.3 : r.live ? 1.7 : 0.8,
      ])
      let b = ''
      rows.forEach((r, i) => {
        b +=
          rect(icons ? 8 : 10, r.y + r.h - 1, w - (icons ? 16 : 20), 0.8, A, `opacity="${r.live ? 0.35 : 0.14}"`) +
          star(p[i][0], p[i][1], p[i][2])
      })
      const lv = p.filter((_, i) => rows[i].live),
        of = p.filter((_, i) => !rows[i].live)
      o.rows =
        svg(w, inner, b) +
        lines(
          w,
          inner,
          lv.slice(1).map((q, i) => [lv[i], q]),
          17,
          0,
          1,
        ) +
        lines(
          w,
          inner,
          (lv.length ? [lv[lv.length - 1]] : [])
            .concat(of)
            .slice(1)
            .map((q, i) => [(lv.length ? [lv[lv.length - 1]] : []).concat(of)[i], q]),
          29,
          -8,
          0.5,
        ) +
        rows
          .filter((r) => r.active)
          .map(
            (r) =>
              `<i style="left:0;top:${f1(r.y)}px;width:${w}px;height:${f1(r.h)}px;background:linear-gradient(270deg,rgb(79 139 255/.2),transparent 65%);animation:kk-bre 11s ease-in-out infinite ${run};will-change:opacity"></i>`,
          )
          .join('')
    }
    if (L.chat) {
      const { w, h } = L.chat,
        R6 = rng(61)
      let b = ''
      for (let i = 0; i < 16; i++) b += star(R6() < 0.6 ? w - 3 - R6() * 6 : R6() * w, R6() * h, 0.7 + R6() * 0.8)
      o.chat = breathe(svg(w, h, b), 17, -5, run)
    }
    if (L.status) {
      const { w, h, free, low } = L.status
      o.status =
        con(w, h, free + 20, low + 6, (w - free) * 0.46, h - low - 14, F[1][0], F[1][1], 26, -4) +
        con(w, h, free + 20 + (w - free) * 0.54, low + 6, (w - free) * 0.38, h - low - 14, F[0][0], F[0][1], 30, -16)
    }
    {
      const { w, h, v: q } = L.stage,
        S = strips(L)
      const c = [
        [q.x - 1, q.y - 1],
        [q.x + q.w + 1, q.y - 1],
        [q.x + q.w + 1, q.y + q.h + 1],
        [q.x - 1, q.y + q.h + 1],
      ]
      const m = [
        [-2, -2],
        [w + 2, -2],
        [w + 2, h + 2],
        [-2, h + 2],
      ]
      let e =
        lines(
          w,
          h,
          c.map((p, i) => [p, m[i]]),
          19,
          0,
        ) + svg(w, h, c.map((p) => star(p[0], p[1], 1.5)).join(''))
      ;[
        [0, S.l],
        [w - S.r, S.r],
      ].forEach(([x, k], i) => {
        if (k < 26) return
        const pts = F[i][0].map(([a, b, r]) => [b, a, r])
        e += con(w, h, x + k * 0.18, h * 0.14, k * 0.64, h * 0.7, pts, F[i][1], 28 + i * 5, -i * 9, 1.1)
      })
      o.stage = e
    }
    return o
  },
}
