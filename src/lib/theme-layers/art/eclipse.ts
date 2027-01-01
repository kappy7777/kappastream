import type { ArtOut, ArtTheme, Edge } from './types'
import { rng, f1, svg, circ, path, tile, scatter, plate, drift, vid, rowsOf, raised } from './kit'
import type { Box } from '../layout'
const seam = raised((t, q) => 3.8 * q.k * (1 - t * t))

export const theme: ArtTheme = {
  seam,
  rise: (q) => (q.live ? 4 * q.k : 0),
  keep: true,
  css: `@keyframes be-str{0%,100%{opacity:.25;transform:scale(1)}50%{opacity:1;transform:scale(1.05)}}`,
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      A = '#ff4d6a',
      B = '#ffb3be',
      v = vid(L),
      cx = v.x + v.w / 2,
      cy = v.y + v.h / 2
    // streamers from the frame's edge outwards, in four sets that breathe out of step
    const R = rng(5),
      g = ['', '', '']
    for (let i = 0; i < 54; i++) {
      const a0 = (i / 54) * 6.283 + R() * 0.08,
        c = Math.cos(a0),
        q = Math.sin(a0),
        k = Math.min(v.w / 2 / Math.abs(c || 1e-6), v.h / 2 / Math.abs(q || 1e-6)),
        l = 90 + R() * 260,
        w = 1.2 + R() * 3,
        id = 'be' + i
      g[i % 3] +=
        `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f1(cx + c * k)}" y1="${f1(cy + q * k)}" x2="${f1(cx + c * (k + l))}" y2="${f1(cy + q * (k + l))}"><stop offset="0" stop-color="#ffb3be" stop-opacity="0"/><stop offset=".16" stop-color="#ff8095" stop-opacity="${f1(0.16 + R() * 0.3)}"/><stop offset="1" stop-color="#ff4d6a" stop-opacity="0"/></linearGradient><path d="M${f1(cx + c * k - q * w)} ${f1(cy + q * k + c * w)}L${f1(cx + c * (k + l))} ${f1(cy + q * (k + l))}L${f1(cx + c * k + q * w)} ${f1(cy + q * k - c * w)}z" fill="url(#${id})"/>`
    }
    const limb = (q: Edge) => {
      const h = 5 * q.k,
        lens = (a: number, b: number) =>
          `M${f1(q.cx - q.m)} ${f1(q.y)}Q${f1(q.cx)} ${f1(q.y - a * 2)} ${f1(q.cx + q.m)} ${f1(q.y)}Q${f1(q.cx)} ${f1(q.y - b * 2)} ${f1(q.cx - q.m)} ${f1(q.y)}z`
      const rays = ['', '']
      for (let n = -8; n <= 8; n++) {
        const t = n / 9,
          x = q.cx + t * q.m,
          y = q.y - h * (1 - t * t),
          l = (3 + q.R() * 5) * (1 - Math.abs(t) * 0.5) * q.k
        rays[(n + 8) % 2] +=
          `<path d="M${f1(x - 0.7)} ${f1(y)}L${f1(x + t * l)} ${f1(y - l)}L${f1(x + 0.7)} ${f1(y)}z" fill="${B}" opacity="${q.o(0.55)}"/>`
      }
      return [
        path(lens(h, h * 0.72), B, `opacity="${q.o(0.9)}"`) +
          path(lens(h * 1.25, h * 0.5), A, `opacity="${q.o(0.35)}"`),
        rays[0],
        rays[1],
      ]
    }
    o.back = `<i style="inset:0;opacity:${live ? 1 : 0.35}">${g.map((q, i) => `<i style="left:0;top:0;width:${L.W}px;height:${L.H}px;transform-origin:${f1(cx)}px ${f1(cy)}px;animation:be-str ${13 + i * 4}s ease-in-out ${-i * 5}s infinite ${run};will-change:transform,opacity">${svg(L.W, L.H, q)}</i>`).join('')}</i>`
    // shadow bands
    const sb = (() => {
        let s = ''
        const R2 = rng(8)
        for (let y = 8; y < 300; y += 15 + R2() * 9) {
          let d = `M0 ${f1(y)}`
          const a0 = 3 + R2() * 3
          d += `q30 ${f1(-a0)} 60 0t60 0t60 0t60 0`
          s += path(
            d,
            'none',
            `stroke="${R2() < 0.5 ? '#000' : B}" stroke-opacity="${f1(0.1 + R2() * 0.2)}" stroke-width="${f1(1.5 + R2() * 3)}"`,
          )
        }
        return tile(240, 308, s)
      })(),
      dt = tile(
        260,
        320,
        scatter(260, 320, 24, 4, (r) => circ(0, 0, 0.5 + r() * 0.9, B, `opacity="${f1(0.25 + r() * 0.6)}"`)),
      )
    const f = (r: Box, op: number) =>
      drift(r, sb, { T: 38, op, run, slope: -9 }) +
      plate(r, dt, { T: 36, op: f1(op * 130) / 100, run, anim: 'kk-rise', sway: 10 })
    o.title = f(L.title, 0.5)
    if (L.status) o.status = f(L.status, 0.42)
    if (L.chat) o.chat = f(L.chat, 0.36)
    if (L.side) {
      o.side = f(L.side, 0.4)
      o.rows = rowsOf(L, { line: A, wash: 'rgb(255 77 106/.18)', run, seam, live: limb })
    }
    o.stage = f(L.stage, 0.5)
    return o
  },
}
