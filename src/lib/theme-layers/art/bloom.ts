import type { ArtOut, ArtTheme, Edge } from './types'
import { f1, rep, circ, path, strips, tile, scatter, plate, rowsOf, raised } from './kit'
import type { Box } from '../layout'
const seam = raised((_, q) => 2.4 * q.k)

export const theme: ArtTheme = {
  seam,
  keep: true,
  css: `@keyframes ob-o{0%,100%{transform:rotate(var(--a)) scale(.86)}50%{transform:rotate(var(--b)) scale(1.06)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#ff5cc8',
      B = '#ffc4ec'
    const spray = (q: Edge) => {
      const y = q.y - 2.4 * q.k
      const petal = (side: number, x0: number, l: number, up: number) => {
        const a = q.cx + side * x0 * q.m,
          b = q.cx + side * (x0 + l) * q.m,
          c = (a + b) / 2
        return `M${f1(a)} ${f1(y)}Q${f1(c)} ${f1(y - up * 2 * q.k)} ${f1(b)} ${f1(y - up * 0.2 * q.k)}Q${f1(c)} ${f1(y + 1.6 * q.k)} ${f1(a)} ${f1(y)}z`
      }
      const set = (x0: number, l: number, up: number, q0: number) =>
        [-1, 1]
          .map((n) =>
            path(
              petal(n, x0, l, up),
              A,
              `fill-opacity="${q.o(q0 * 0.45)}" stroke="${B}" stroke-width=".8" stroke-opacity="${q.o(q0)}"`,
            ),
          )
          .join('')
      return [
        set(0.02, 0.36, 4, 0.8) + circ(q.cx, y, 1.9 * q.k, B, `opacity="${q.o(0.95)}"`),
        set(0.3, 0.36, 3.4, 0.7),
        set(0.58, 0.4, 2.8, 0.6),
      ]
    }
    o.back = ''
    // one petal pointing up from (0,0), length 1
    const pet = (l: number, wd: number, op: number) => {
      const w = l * wd,
        p = `M0 0C${f1(-w * 0.9)} ${f1(-l * 0.25)} ${f1(-w)} ${f1(-l * 0.8)} 0 ${f1(-l)}C${f1(w)} ${f1(-l * 0.8)} ${f1(w * 0.9)} ${f1(-l * 0.25)} 0 0z`
      let vn = ''
      for (let k = -3; k <= 3; k++)
        vn += `M0 0Q${f1(w * 0.24 * k)} ${f1(-l * 0.5)} ${f1(w * 0.13 * k)} ${f1(-l * (0.92 - Math.abs(k) * 0.05))}`
      return `<path d="${p}" fill="url(#obp)" opacity="${op}"/><path d="${vn}" fill="none" stroke="${B}" stroke-width=".6" stroke-opacity="${f1(op * 0.5 * 10) / 10}"/><path d="${p}" fill="none" stroke="${B}" stroke-width="1.1" stroke-opacity="${op}"/>`
    }
    const pd = `<linearGradient id="obp" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stop-color="#ff5cc8" stop-opacity=".5"/><stop offset=".6" stop-color="#dc28aa" stop-opacity=".16"/><stop offset="1" stop-color="#ff99de" stop-opacity=".34"/></linearGradient>`
    // a fan of petals at (x,y) opening around direction dir
    const fan = (
      x: number,
      y: number,
      l: number,
      dir: number,
      n: number,
      sp: number,
      op: number,
      T: number,
      dl: number,
    ) =>
      rep(n, (i) => {
        const a = dir + (i - (n - 1) / 2) * sp,
          k = 1 - 0.16 * Math.abs(i - (n - 1) / 2)
        return `<i style="left:${f1(x)}px;top:${f1(y)}px;width:0;height:0;right:auto;bottom:auto;--a:${f1(a - (i - (n - 1) / 2) * sp * 0.28)}deg;--b:${f1(a + (i - (n - 1) / 2) * sp * 0.1)}deg;animation:ob-o ${T}s ease-in-out ${f1(dl - i * 0.8)}s infinite ${run};will-change:transform"><svg width="2" height="2" style="overflow:visible"><defs>${pd}</defs>${pet(l * k, 0.3, op)}</svg></i>`
      })
    const po = tile(
        280,
        340,
        scatter(280, 340, 26, 5, (r) =>
          circ(0, 0, 0.5 + r() * 1.2, r() < 0.6 ? B : '#fff', `opacity="${f1(0.25 + r() * 0.6)}"`),
        ),
      ),
      p = (r: Box, op: number) => plate(r, po, { T: 36, op, run, anim: 'kk-rise', sway: 14 })
    {
      const { h } = L.title
      o.title =
        p(L.title, 0.8) +
        L.title.gaps
          .map(([a, c], g) => {
            return `<i style="left:${f1(a)}px;top:0;width:${f1(c - a)}px;height:${h}px;right:auto;bottom:auto;overflow:hidden">${fan(g ? c - a + 6 : (c - a) * 0.5, h + 26, g ? 104 : 128, g ? -58 : 0, g ? 4 : 6, g ? 24 : 34, 0.36, 27, -g * 8)}</i>`
          })
          .join('')
    }
    if (L.side) {
      const { w, h, icons, tail } = L.side
      o.side =
        p(L.side, 0.6) +
        fan(
          icons ? -4 : -8,
          h + 8,
          icons ? 110 : Math.max(150, Math.min(tail + 60, 210)),
          icons ? 14 : 36,
          icons ? 2 : 4,
          icons ? 24 : 22,
          0.5,
          27,
          -3,
        ) +
        fan(w + 8, h * 0.3, icons ? 60 : 120, -70, 3, 26, 0.2, 31, -12)
      o.rows = rowsOf(L, { line: A, wash: 'rgb(255 92 200/.18)', run, seam, live: spray })
    }
    if (L.chat) {
      const { w, h } = L.chat
      o.chat =
        p(L.chat, 0.5) +
        fan(w + 10, h + 10, 210, -38, 4, 22, 0.34, 29, -5) +
        fan(-8, -12, 150, 142, 3, 24, 0.22, 33, -14) +
        fan(w + 8, h * 0.46, 110, -82, 3, 26, 0.2, 26, -9)
    }
    if (L.status) {
      const { w, h } = L.status
      o.status = p(L.status, 0.6) + fan(w + 6, h + 14, 118, -52, 4, 20, 0.55, 25, -6)
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        q = Math.max(S.l, S.t, 18)
      const l = Math.min(150, q * 1.9)
      o.stage =
        p(L.stage, 0.95) +
        fan(v.x + 10, v.y + 10, l, -45, S.l > 18 ? 4 : 3, 30, 0.8, 24, 0) +
        fan(v.x + v.w - 10, v.y + 10, l, 45, S.l > 18 ? 4 : 3, 30, 0.8, 27, -7) +
        fan(v.x + v.w - 10, v.y + v.h - 10, l, 135, S.l > 18 ? 4 : 3, 30, 0.8, 23, -13) +
        fan(v.x + 10, v.y + v.h - 10, l, 225, S.l > 18 ? 4 : 3, 30, 0.8, 29, -18) +
        (S.l > 18
          ? fan(-6, h * 0.5, S.l * 1.1, 90, 3, 34, 0.6, 26, -5) +
            fan(w + 6, h * 0.5, S.r * 1.1, -90, 3, 34, 0.6, 28, -12)
          : '')
    }
    return o
  },
}
