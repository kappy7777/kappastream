import type { ArtOut, ArtTheme } from './types'
import { f1, svg, rect, tile, scatter, plate, vid, px } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
  rise: (q) => (q.live ? 1.5 : 0),
  keep: true,
  css: `@keyframes op-a{0%,100%{transform:rotate(-7deg);opacity:.55}50%{transform:rotate(7deg);opacity:1}}@keyframes op-b{0%,100%{transform:rotate(6deg);opacity:1}50%{transform:rotate(-8deg);opacity:.5}}`,
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      lo = live ? 1 : 0.45,
      v = vid(L),
      SP = ['255 130 150', '255 180 120', '255 235 140', '150 245 180', '130 225 255', '160 160 255', '220 150 255']
    const S = 256,
      RGB = SP.map((c) => c.split(' ').map(Number))
    const fan = (
      x: number,
      y: number,
      a: number,
      sp: number,
      r: number,
      op: number,
      an: string,
      T: number,
      dl: number,
    ) => {
      const q = sp / (SP.length + 1)
      const id = px(S, S, (i, j) => {
        const dx = (i + 0.5) / S - 0.5,
          dy = (j + 0.5) / S - 0.5,
          d = Math.hypot(dx, dy) * 2,
          t = (((((Math.atan2(dx, -dy) * 57.2958 - (a - sp / 2)) % 360) + 540) % 360) - 180) / q,
          m = d < 0.1 ? 1 : d < 0.5 ? 1 - ((d - 0.1) / 0.4) * 0.28 : Math.max(0, 0.72 * (1 - (d - 0.5) / 0.5))
        if (t <= 0 || t >= SP.length + 1 || m <= 0) return [0, 0, 0, 0]
        const k = Math.min(SP.length - 1, Math.max(0, Math.floor(t) - 1)),
          n = Math.min(SP.length - 1, Math.max(0, Math.floor(t))),
          f = t < 1 ? 0 : t - Math.floor(t),
          edge = Math.min(1, t, SP.length + 1 - t)
        const c = [0, 1, 2].map((z) => RGB[k][z] * (1 - f) + RGB[n][z] * f)
        return [c[0], c[1], c[2], Math.round(255 * 0.75 * m * edge)]
      })
      return `<i style="left:${f1(x - r)}px;top:${f1(y - r)}px;width:${2 * r}px;height:${2 * r}px;right:auto;bottom:auto;opacity:${f1(op * lo * 100) / 100}"><i style="inset:0;animation:${an} ${T}s ease-in-out ${dl}s infinite ${run};will-change:transform,opacity"><canvas data-cv="${id}" style="left:0;top:0;width:100%;height:100%"></canvas></i></i>`
    }
    const R0 = Math.max(380, L.H * 0.62)
    o.back =
      fan(v.x, v.y, -58, 74, R0, 0.8, 'op-a', 31, 0) +
      fan(v.x + v.w, v.y, 58, 74, R0, 0.8, 'op-b', 37, -9) +
      fan(v.x + v.w, v.y + v.h, 122, 74, R0, 0.8, 'op-a', 34, -15) +
      fan(v.x, v.y + v.h, 238, 74, R0, 0.8, 'op-b', 29, -21)
    const line = (x: number, y: number, w: number, h: number, vert: number, T: number, dl: number) =>
      `<i style="left:${f1(x)}px;top:${f1(y)}px;width:${f1(w)}px;height:${f1(h)}px;right:auto;bottom:auto;background:linear-gradient(${vert ? 180 : 90}deg,${SP.concat(
        [SP[0]],
      )
        .map((c) => `rgb(${c}/.9)`)
        .join(',')});animation:kk-bre ${T}s ease-in-out ${dl}s infinite ${run};will-change:opacity"></i>`
    const fl = tile(
        340,
        360,
        scatter(340, 360, 24, 5, (r) => {
          const s = 1 + r() * 2.4
          return `<path d="M0 ${f1(-s)}L${f1(s * 0.8)} 0 0 ${f1(s)} ${f1(-s * 0.8)} 0z" transform="rotate(${(r() * 90) | 0})" fill="rgb(${SP[(r() * 7) | 0]})" opacity="${f1(0.25 + r() * 0.5)}"/>`
        }),
      ),
      p = (r: Box, q: number) => plate(r, fl, { T: 44, op: q, run, anim: 'kk-rise', sway: 16 })
    {
      const { w, h } = L.title
      o.title = p(L.title, 0.8) + line(0, h - 1.6, w, 1.6, 0, 15, 0)
    }
    if (L.side) {
      const { w, h, rows, inner, icons } = L.side
      o.side = p(L.side, 0.6) + line(w - 1.6, 0, 1.6, h, 1, 17, -5)
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.edge
        if (!r.live) b += rect(icons ? 8 : 10, y - 1, w - (icons ? 16 : 20), 0.8, '#c4a8ff', 'opacity=".14"')
        if (r.live) {
          const q = icons ? 6 : 10
          e += `<i style="left:${q}px;top:${f1(y - (r.active ? 2.6 : 2.2))}px;width:${f1(w - 2 * q)}px;height:${r.active ? 2.2 : 1.6}px;background:linear-gradient(90deg,transparent,${SP.map((c) => `rgb(${c})`).join(',')},transparent);animation:kk-bre ${9 + i * 2}s ease-in-out ${-i * 4}s infinite ${run};will-change:opacity"></i>`
        }
        if (r.active)
          e += `<i style="left:0;top:${f1(r.y)}px;width:${w}px;height:${f1(r.h)}px;background:linear-gradient(105deg,transparent 30%,${SP.map((c, k) => `rgb(${c}/.14) ${45 + k * 8}%`).join(',')},transparent);animation:kk-bre 12s ease-in-out infinite ${run};will-change:opacity"></i>`
      })
      o.rows = svg(w, inner, b) + e
    }
    if (L.chat) o.chat = p(L.chat, 0.5) + line(0, 0, 1.6, L.chat.h, 1, 16, -8)
    if (L.status) o.status = p(L.status, 0.6) + line(0, 0, L.status.w, 1.6, 0, 18, -3)
    o.stage = p(L.stage, 0.9)
    return o
  },
}
