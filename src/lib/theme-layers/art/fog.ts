import type { ArtOut, ArtTheme, Edge } from './types'
import { rep, f1, strips, rowsOf, px, fbm } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
  rise: (q) => (q.live ? 3 * q.k : 0),
  keep: true,
  css: `@keyframes gf-b{0%,100%{transform:translateY(6px) scaleY(.94)}50%{transform:translateY(-6px) scaleY(1.05)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused'
    const wisp = (q: Edge) => {
      const id = 'fgw',
        d = `<radialGradient id="${id}"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".5" stop-color="#dfe3ea" stop-opacity=".3"/><stop offset="1" stop-color="#dfe3ea" stop-opacity="0"/></radialGradient>`,
        e = (t: number, rx: number, ry: number, dy: number, op: number) =>
          `<ellipse cx="${f1(q.cx + t * q.m)}" cy="${f1(q.y - dy * q.k)}" rx="${f1(rx * q.m)}" ry="${f1(ry * q.k)}" fill="url(#${id})" opacity="${q.o(op)}"/>`
      return [
        e(0, 1, 1.6, 1.5, 0.75),
        e(-0.3, 0.62, 5, 2, 0.6) + e(0.42, 0.45, 3.6, 3, 0.5),
        e(0.3, 0.66, 5, 2, 0.6) + e(-0.46, 0.42, 3.6, 3, 0.5),
        d,
      ]
    }
    o.back = ''
    const n1 = fbm(6, 3, 5, 5),
      n2 = fbm(5, 3, 19, 5),
      sm = (a: number, b: number, t: number) => {
        t = Math.max(0, Math.min(1, (t - a) / (b - a)))
        return t * t * (3 - 2 * t)
      }
    const mk = (n: (x: number, y: number) => number, c: number[], gain: number, bank: number) => ({
      w: 640,
      h: 220,
      u: px(256, 88, (i, j) => {
        const q = sm(0.36, 0.74, n((i / 256) * (n === n1 ? 6 : 5), (j / 88) * 3))
        const g = bank ? Math.pow(j / 87, 1.25) : Math.sin((j / 87) * Math.PI)
        return [c[0], c[1], c[2], Math.round(255 * gain * q * g)]
      }),
    })
    const F1 = mk(n1, [206, 212, 224], 0.62, 1),
      F2 = mk(n2, [150, 158, 174], 0.6, 1),
      S1 = mk(n2, [190, 196, 208], 0.4, 0)
    const layer = (
      r: Box,
      t: { w: number; h?: number; u: string },
      y: number,
      hh: number,
      T: number,
      dir: number,
      op: number,
    ) =>
      `<i style="left:0;top:${f1(y)}px;width:${f1(r.w)}px;height:${f1(hh)}px;right:auto;bottom:auto;overflow:hidden;opacity:${op}"><i style="left:${-t.w}px;top:0;width:${f1(r.w + t.w)}px;height:100%;right:auto;bottom:auto;--d:${t.w}px;animation:${dir > 0 ? 'kk-right' : 'kk-left'} ${T}s linear infinite ${run};will-change:transform">${rep(r.w / t.w + 2, (n) => `<canvas data-cv="${t.u}" style="left:${f1(n * t.w - (r.x % t.w))}px;top:0;width:${t.w}px;height:100%"></canvas>`)}</i></i>`
    const bank = (r: Box, h: number, k: number, op: number) =>
      `<i style="inset:0;transform-origin:50% 100%;animation:gf-b 24s ease-in-out infinite ${run};will-change:transform">${layer(r, F2, h - k, k + 6, 58, -1, f1(op * 85) / 100) + layer(r, F1, h - k * 0.74, k * 0.74 + 6, 41, 1, op)}</i>`
    {
      const { h } = L.title
      o.title = bank(L.title, h, h * 1.1, 0.7)
    }
    if (L.side) {
      const { w, h, rows, head } = L.side,
        ac = rows.find((r) => r.active)
      o.side = layer(L.side, S1, head, h - head, 74, 1, 0.3) + bank(L.side, h, h * 0.46, 0.8)
      o.rows =
        (ac
          ? `<i style="left:0;top:${f1(ac.y - 14)}px;width:${w}px;height:${f1(ac.h + 28)}px;background:linear-gradient(transparent,rgb(10 10 12/.5) 25% 75%,transparent)"></i>`
          : '') + rowsOf(L, { line: '#d4d8e0', wash: 'rgb(212 216 224/.1)', run, live: wisp })
    }
    if (L.chat) {
      const { h } = L.chat
      o.chat = layer(L.chat, S1, 0, h, 82, -1, 0.22) + bank(L.chat, h, h * 0.3, 0.5)
    }
    if (L.status) {
      const { h } = L.status
      o.status = bank(L.status, h, h * 0.95, 0.62)
    }
    {
      const { h, v } = L.stage,
        S = strips(L)
      o.stage =
        layer(L.stage, S1, 0, h, 66, 1, 0.3) +
        (S.t > 4 ? layer(L.stage, F1, v.y - Math.min(26, S.t + 6), Math.min(26, S.t + 6) + 2, 37, 1, 0.9) : '') +
        bank(L.stage, h, S.l > 18 ? h * 0.5 : Math.max(24, S.b * 2.4), 0.95)
    }
    return o
  },
}
