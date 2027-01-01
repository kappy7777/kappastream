import type { ArtOut, ArtTheme, Rng } from './types'
import { rng, f1, svg, lg, rep, rect, circ, path, strips, tile, scatter, drift } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
  rise: () => 1,
  keep: true,
  foot: true,
  css: `@keyframes du-tr{from{transform:translateY(0)}to{transform:translateY(24px)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#e0a96d',
      B = '#f5d3a6'
    o.back = ''
    const g1 = tile(
        420,
        240,
        scatter(
          420,
          240,
          70,
          3,
          (r) =>
            `<path d="M0 0h${f1(0.6 + r() * 1.8)}" stroke="${r() < 0.5 ? A : B}" stroke-width="${f1(0.6 + r() * 0.7)}" stroke-linecap="round" opacity="${f1(0.3 + r() * 0.6)}"/>`,
        ),
      ),
      g2 = tile(
        520,
        300,
        scatter(
          520,
          300,
          46,
          7,
          (r) =>
            `<path d="M0 0q${f1(3 + r() * 4)} ${f1(-1 + r() * 2)} ${f1(8 + r() * 10)} 0" fill="none" stroke="${B}" stroke-width="${f1(0.6 + r() * 0.6)}" stroke-linecap="round" opacity="${f1(0.1 + r() * 0.22)}"/>`,
        ),
      ),
      g3 = tile(
        640,
        340,
        scatter(
          640,
          340,
          20,
          11,
          (r) =>
            circ(0, 0, 0.9 + r() * 1.1, B, `opacity="${f1(0.5 + r() * 0.5)}"`) +
            `<path d="M-9 0h7" stroke="${B}" stroke-width=".8" opacity=".4"/>`,
        ),
      )
    const wind = (r: Box, op: number) =>
      drift(r, g1, { T: 21, op, run, slope: 3 }) +
      drift(r, g2, { T: 13, op: f1(op * 85) / 100, run, slope: 2 }) +
      drift(r, g3, { T: 10, op, run, slope: 4 })
    const dg = lg('dug', [
      [0, '#f0c890'],
      [1, '#8a5426'],
    ])
    // a drift: flat side at y, higher towards x1
    const slope = (x0: number, x1: number, y: number, hh: number, r: Rng, ex = '') => {
      const w = x1 - x0
      return path(
        `M${f1(x0)} ${f1(y)}C${f1(x0 + w * 0.5)} ${f1(y - hh * 0.1)} ${f1(x0 + w * 0.72)} ${f1(y - hh * 0.45)} ${f1(x1)} ${f1(y - hh)}V${f1(y)}z`,
        'url(#dug)',
        ex,
      )
    }
    const bed = (x0: number, x1: number, y: number, hh: number, r: Rng) => {
      let d = `M${f1(x0)} ${f1(y)}V${f1(y - hh * 0.4)}`,
        x = x0
      while (x < x1 - 1) {
        const s = Math.min(x1 - x, 50 + r() * 90),
          k = hh * (0.35 + r() * 0.9)
        d += `c${f1(s * 0.4)} ${f1(-k + hh * 0.3)} ${f1(s * 0.65)} ${f1(-k + hh * 0.3)} ${f1(s)} 0`
        x += s
      }
      return path(d + `V${f1(y)}z`, 'url(#dug)')
    }
    {
      const { w, h } = L.title
      o.title = wind(L.title, 0.8) + svg(w, h, bed(0, w, h, 2.6, rng(3)), dg)
    }
    if (L.side) {
      const { w, rows, inner, icons, tail } = L.side,
        R = rng(9)
      o.side = wind(L.side, 0.5)
      let b = ''
      rows.forEach((r, _i) => {
        const y = r.edge - 0.5
        b +=
          rect(icons ? 8 : 10, y - 0.8, w - (icons ? 16 : 20), 0.8, A, `opacity="${r.live ? 0.35 : 0.15}"`) +
          slope(
            w - (r.active ? 110 : r.live ? 80 : icons ? 20 : 44),
            w - 1,
            y,
            r.active ? 8 : r.live ? 6 : 3.2,
            R,
            `opacity="${r.live ? 1 : 0.7}"`,
          )
        if (r.active) b += rect(0, r.y, w, r.h, 'url(#dua)')
      })
      if (tail > 40) b += slope(w * 0.1, w, inner, Math.min(tail * 0.4, icons ? 30 : 52), R) + bed(0, w, inner, 9, R)
      o.rows = svg(
        w,
        inner,
        b,
        dg +
          lg(
            'dua',
            [
              [0, A, 0.02],
              [1, A, 0.16],
            ],
            'x',
          ),
      )
    }
    if (L.chat) {
      const { w, h } = L.chat,
        R = rng(13)
      o.chat =
        wind(L.chat, 0.46) +
        svg(
          w,
          h,
          slope(w * 0.35, w, h, 24, R, 'opacity=".85"') +
            bed(0, w, h, 5, R) +
            rep(5, (i) => path(`M${w} ${f1(40 + (i * h) / 5.4)}q-7 14-3 34q1 16 3 22z`, 'url(#dug)', 'opacity=".8"')),
          dg,
        )
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        R = rng(17)
      let rp = ''
      for (let i = 0; i < 7; i++) {
        const y = low + 10 + (i * (h - low - 12)) / 6.4
        let d = `M${f1(free + 30 + i * 14)} ${f1(y)}`
        for (let x = free + 30 + i * 14; x < w; x += 46) d += `q11 ${f1(-3.5)} 23 0t23 0`
        rp += path(d, 'none', `stroke="${A}" stroke-opacity="${f1(0.16 + i * 0.05)}" stroke-width="1.3"`)
      }
      o.status = wind(L.status, 0.6) + svg(w, h, rp + bed(0, w, h, 4.5, R) + slope(w - 130, w, h, 20, R), dg)
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        R = rng(23)
      let b = '',
        e = ''
      if (S.t > 3)
        b +=
          bed(v.x + 2, v.x + v.w - 2, v.y + 0.5, Math.min(5, S.t * 0.4), R) +
          slope(v.x + v.w - 190, v.x + v.w - 2, v.y + 0.5, Math.min(9, S.t * 0.6), R)
      if (S.b > 3) b += bed(0, w, h, Math.min(5, S.b * 0.45), R)
      const tr = (x: number) =>
        (e += `<i style="left:${f1(x)}px;top:${f1(v.y)}px;width:3px;height:${f1(h - v.y)}px;right:auto;bottom:auto;overflow:hidden;opacity:.75"><i style="left:0;top:-24px;width:3px;height:${f1(h - v.y + 24)}px;right:auto;bottom:auto;background:repeating-linear-gradient(${B} 0 1.5px,transparent 1.5px 6px,${A} 6px 7px,transparent 7px 12px);animation:du-tr 1.6s linear infinite ${run};will-change:transform"></i></i>`)
      if (S.l > 18) {
        b += bed(0, S.l, h, 14, R) + slope(0, S.l, h, 38, R)
        tr(v.x - 4)
      }
      if (S.r > 18) {
        b += bed(w - S.r, w, h, 14, R) + slope(w - S.r, w, h, 56, R)
        tr(v.x + v.w + 1)
      }
      o.stage = wind(L.stage, 0.95) + e + svg(w, h, b, dg)
    }
    return o
  },
}
