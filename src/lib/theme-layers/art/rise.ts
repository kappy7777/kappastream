import type { ArtOut, ArtTheme, Rng } from './types'
import { rng, f1, svg, box, rg, rect, strips, tile, scatter, plate, breathe } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
  rise: (q) => (q.live ? 1 : 0),
  keep: true,
  foot: true,
  css: `@keyframes er-g{0%,100%{opacity:.35}30%{opacity:.8}55%{opacity:.5}78%{opacity:1}}`,
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      lo = live ? 1 : 0.4,
      A = '#ff8a3d',
      B = '#ffd9a0',
      R0 = '#e6641e'
    o.back = ''
    const em = (r: Rng, q: number) =>
      `<circle r="${f1(q * 2.6)}" fill="${A}" opacity=".14"/><circle r="${f1(q)}" fill="${r() < 0.4 ? B : A}" opacity="${f1(0.5 + r() * 0.5)}"/>`
    const e1 = tile(
        260,
        340,
        scatter(260, 340, 40, 3, (r) => em(r, 0.4 + r() * 0.6)),
      ),
      e2 = tile(
        340,
        460,
        scatter(340, 460, 28, 7, (r) => em(r, 0.8 + r() * 0.8)),
      ),
      e3 = tile(
        420,
        600,
        scatter(
          420,
          600,
          16,
          11,
          (r) =>
            `<path d="M0 0q${f1(-2 + r() * 4)} 7 ${f1(-1 + r() * 2)} 13" fill="none" stroke="${R0}" stroke-width="1" stroke-opacity=".5"/>` +
            em(r, 1.2 + r() * 1.1),
        ),
      )
    const up = (r: Box, op: number) =>
      plate(r, e1, { T: 30, op: f1(op * 80) / 100, run, anim: 'kk-rise' }) +
      plate(r, e2, { T: 21, op: f1(op * 90) / 100, run, anim: 'kk-rise', sway: 10 }) +
      plate(r, e3, { T: 15, op, run, anim: 'kk-rise', sway: 7 })
    const hot = (r: Box) => plate(r, e3, { T: 15, op: 1, run, anim: 'kk-rise' })
    // a smouldering edge: an uneven line of hot spots lying at y, two sets out of step
    const edge = (w: number, h: number, x0: number, x1: number, y: number, k: number, seed: number, T = 9) => {
      const r = rng(seed),
        g = ['', '']
      for (let x = x0; x < x1; x += 5 + r() * 12) {
        const l = 6 + r() * 22
        g[r() < 0.5 && !L.native ? 0 : 1] +=
          `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(l)}" ry="${f1(k * (1.6 + r() * 2))}" fill="url(#erh)"/>` +
          rect(x - l * 0.4, y - 0.9, l * 0.8, 1.4, B, `opacity="${f1(0.25 + r() * 0.7)}" rx=".7"`)
      }
      return `<i style="inset:0;opacity:${lo}">${g
        .map(
          (s, i) =>
            s &&
            `<i style="inset:0;animation:er-g ${T + i * 4}s ease-in-out ${-i * 5 - (seed % 5)}s infinite ${run};will-change:opacity">${svg(
              w,
              h,
              s,
              rg('erh', [
                [0, '#ffb066', 0.75],
                [0.5, R0, 0.35],
                [1, R0, 0],
              ]),
            )}</i>`,
        )
        .join('')}</i>`
    }
    {
      const { w, h } = L.title
      o.title = up(L.title, 0.8) + edge(w, h, 0, w, h - 0.5, 1.3, 3)
    }
    if (L.side) {
      const { w, rows, inner, icons, tail } = L.side
      o.side = up(L.side, 0.66)
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.y + r.h
        if (!r.live) b += rect(icons ? 8 : 10, y - 1, w - (icons ? 16 : 20), 0.8, A, 'opacity=".15"')
        else
          e += `<i style="left:0;top:${f1(r.edge - r.h)}px;width:${w}px;height:${f1(r.h)}px;overflow:hidden">${edge(w, r.h, icons ? 4 : 8, w - 4, r.h - 1, r.active ? 1.7 : 0.8, 21 + i * 4, 8)}</i>`
        if (r.active)
          e += box(
            0,
            r.y,
            w,
            r.h,
            `background:linear-gradient(0deg,rgb(255 138 61/.22),transparent 80%);animation:kk-bre 9s ease-in-out infinite ${run};will-change:opacity`,
          )
      })
      o.rows =
        svg(w, inner, b) +
        e +
        (tail > 30
          ? `<i style="left:0;top:${f1(inner - tail)}px;width:${w}px;height:${f1(tail)}px;overflow:hidden">${edge(w, tail, 0, w, tail - 1, 3.2, 37, 11)}<i style="inset:0;background:linear-gradient(0deg,rgb(230 100 30/.3),transparent 70%);animation:kk-bre 12s ease-in-out infinite ${run};will-change:opacity"></i></i>`
          : '')
    }
    if (L.chat) {
      const { w, h } = L.chat
      o.chat =
        up(L.chat, 0.46) +
        `<i style="left:0;top:0;width:9px;height:${h}px;overflow:hidden">${hot({ ...L.chat, w: 9 })}</i><i style="left:${w - 9}px;top:0;width:9px;height:${h}px;overflow:hidden">${hot({ ...L.chat, x: L.chat.x + w - 9, w: 9 })}</i>` +
        edge(w, h, 0, w, h - 1, 2.2, 41)
    }
    if (L.status) {
      const { w, h } = L.status
      o.status =
        up(L.status, 0.62) +
        edge(w, h, 0, w, h - 1, 3, 47, 10) +
        breathe(
          box(0, h * 0.5, w, h * 0.5, 'background:linear-gradient(0deg,rgb(230 100 30/.34),transparent)'),
          13,
          0,
          run,
        )
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L)
      let e = ''
      if (S.t > 3) e += edge(w, h, v.x, v.x + v.w, v.y - 1, Math.min(1.4, S.t / 9), 53)
      if (S.b > 3)
        e +=
          edge(w, h, v.x, v.x + v.w, v.y + v.h + 1.5, Math.min(1.6, S.b / 8), 59) +
          edge(w, h, 0, w, h - 1, Math.min(1.8, S.b / 7), 61)
      if (S.l > 18)
        e +=
          edge(w, h, 0, S.l, h - 1, 4, 67) +
          edge(w, h, w - S.r, w, h - 1, 4, 71) +
          breathe(
            box(0, h * 0.55, S.l, h * 0.45, 'background:linear-gradient(0deg,rgb(230 100 30/.4),transparent)') +
              box(w - S.r, h * 0.55, S.r, h * 0.45, 'background:linear-gradient(0deg,rgb(230 100 30/.4),transparent)'),
            11,
            0,
            run,
          )
      o.stage = up(L.stage, 1) + e
    }
    return o
  },
}
