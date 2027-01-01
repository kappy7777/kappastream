import type { ArtOut, ArtTheme, Rng, Tile } from './types'
import { rng, f1, svg, lg, rg, circ, path, strips, tile, scatter, plate, edgesOf, breathe } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
  rise: (q) => (q.live || q.act ? 3 : 0),
  keep: false,
  plates: 3,
  css: `@keyframes sf-gust{0%,100%{transform:translateX(-16px)}35%{transform:translateX(10px)}60%{transform:translateX(20px)}80%{transform:translateX(-4px)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      SN = '#f6faff'
    const fl = (r: Rng, a: number, b: number, o1: number, o2: number) =>
      circ(0, 0, a + r() * (b - a), SN, `opacity="${f1((o1 + r() * (o2 - o1)) * 100) / 100}"`)
    const soft = (r: Rng, a: number, b: number, op: number) => {
        const q = a + r() * (b - a)
        return `<circle r="${f1(q)}" fill="url(#sfb)" opacity="${f1(op * (0.5 + r() * 0.5) * 100) / 100}"/>`
      },
      bd = rg('sfb', [
        [0, '#fff', 0.9],
        [0.45, '#eaf4ff', 0.5],
        [1, '#cfe6ff', 0],
      ])
    const xt = (r: Rng) => {
      const s = 3 + r() * 3.2
      return `<g transform="rotate(${(r() * 60) | 0}) scale(${f1(s * 10) / 100})" stroke="#fff" stroke-width="1.300" stroke-linecap="round" opacity="${f1(0.6 + r() * 0.4)}">${[0, 60, 120].map((q) => `<path transform="rotate(${q})" d="M0-10V10M0-6.500l-2.600-2.600M0-6.500l2.600-2.600M0 6.500l-2.600 2.600M0 6.500l2.600 2.600"/>`).join('')}</g>`
    }
    const t0 = tile(
        220,
        240,
        scatter(220, 240, 120, 3, (r) => fl(r, 0.35, 0.7, 0.25, 0.6)),
      ),
      t1 = tile(
        300,
        340,
        scatter(300, 340, 96, 5, (r) => fl(r, 0.6, 1.1, 0.4, 0.8)),
      ),
      t2 = tile(
        360,
        420,
        scatter(360, 420, 66, 7, (r) => fl(r, 1, 1.7, 0.6, 1)),
      ),
      t3 = tile(
        440,
        520,
        scatter(440, 520, 44, 11, (r) => fl(r, 1.6, 2.5, 0.75, 1)),
      ),
      t5 = tile(
        820,
        900,
        scatter(820, 900, 7, 17, (r) => soft(r, 9, 16, 0.42)),
        bd,
      )
    const t4b = tile(
      560,
      640,
      scatter(560, 640, 20, 13, (r, i) => (i % 3 ? soft(r, 4, 7, 0.8) : xt(r))),
      bd,
    )
    const full = { x: 0, y: 0, w: L.W, h: L.H }
    const far = (t: Tile, T: number, op: number, sw: number) => plate(full, t, { T, op, sway: sw, run })
    o.back =
      `<i style="inset:0;background:radial-gradient(75% 60% at 78% -6%,rgb(150 196 240/.30),transparent 70%),radial-gradient(80% 60% at 10% 110%,rgb(61 111 158/.34),transparent 70%),linear-gradient(#0c1a2c,#060c16 70%)"></i>` +
      far(t0, 46, 0.8, 19) +
      far(t1, 33, 0.75, 17)
    // the near layers share one wind
    const near = (r: Box, op: number) =>
      `<i style="left:-24px;top:0;width:${f1(r.w + 48)}px;height:${f1(r.h)}px;right:auto;bottom:auto;animation:sf-gust 23s ease-in-out infinite ${run};will-change:transform">${((q) => plate(q, t1, { T: 27, op: f1(op * 70) / 100, run }) + plate(q, t2, { T: 20, op: f1(op * 85) / 100, run, sway: 11 }) + plate(q, t3, { T: 15, op, run, sway: 9 }) + plate(q, t4b, { T: 12, op: f1(op * 90) / 100, run, sway: 13 }) + plate(q, t5, { T: 9.5, op: f1(op * 80) / 100, run, sway: 15 }))({ x: r.x - 24, y: r.y, w: r.w + 48, h: r.h })}</i>`
    const defs = lg('sfs', [
      [0, '#ffffff'],
      [1, '#b4cbe6'],
    ])
    const cap = (x0: number, x1: number, y: number, hh: number, r: Rng, dir = -1) => {
      let t = `L${f1(x0)} ${f1(y + dir * hh * 0.4)}`,
        x = x0
      while (x < x1 - 1) {
        const q = Math.min(x1 - x, 14 + r() * 34),
          k = hh * (0.3 + r() * 0.55)
        t += `c${f1(q * 0.25)} ${f1(dir * k)} ${f1(q * 0.75)} ${f1(dir * k)} ${f1(q)} 0`
        x += q
      }
      return path(`M${f1(x0)} ${f1(y)}${t}L${f1(x1)} ${f1(y)}z`, 'url(#sfs)')
    }
    const drift2 = (x0: number, x1: number, y: number, hh: number, r: Rng) => {
      let d = `M${f1(x0)} ${f1(y)}V${f1(y - hh * 0.5)}`,
        x = x0
      while (x < x1 - 1) {
        const s = Math.min(x1 - x, 60 + r() * 110),
          k = hh * (0.2 + r() * 0.8) - hh * 0.45
        d += `c${f1(s * 0.35)} ${f1(-k)} ${f1(s * 0.65)} ${f1(-k)} ${f1(s)} 0`
        x += s
      }
      return path(d + `V${f1(y)}z`, 'url(#sfs)', 'opacity=".92"')
    }
    const fern = (x: number, y: number, a: number, l: number, d: number) => {
      if (d < 0 || l < 3) return ''
      const x2 = x + Math.cos(a) * l,
        y2 = y + Math.sin(a) * l
      let s = `M${f1(x)} ${f1(y)}L${f1(x2)} ${f1(y2)}`
      for (let k = 1; k < 5; k++) {
        const t = k / 5
        s +=
          fern(x + (x2 - x) * t, y + (y2 - y) * t, a + 0.95, l * 0.42 * (1.15 - t), d - 1) +
          fern(x + (x2 - x) * t, y + (y2 - y) * t, a - 0.95, l * 0.42 * (1.15 - t), d - 1)
      }
      return s
    }
    const ice = (x: number, y: number, as: number[], l: number, r: Rng, op: number) =>
      path(
        as.map((a) => fern(x, y, a, l * (0.7 + r() * 0.45), 2)).join(''),
        'none',
        `stroke="#dcecff" stroke-width=".8" opacity="${op}"`,
      )
    {
      const { w, h } = L.title,
        R = rng(3)
      o.title = near(L.title, 0.95) + svg(w, h, cap(0, w, 0, 3.4, R, 1), defs)
    }
    if (L.side) {
      const { w, h, rows, head, icons, inner, tail } = L.side,
        R = rng(9)
      o.side =
        near(L.side, icons ? 0.9 : 0.8) +
        svg(
          w,
          h,
          ice(0, h - (tail > 30 ? 16 : 0), [-0.9, -0.42, -1.3], icons ? 60 : 96, R, 0.3) + cap(0, w, head, 2.6, R),
          defs,
        )
      let b = '',
        e = ''
      // Live cards: deeper snow with icicles under it and glints on the crystals.
      const glint = ['', '']
      edgesOf(L).forEach((q) => {
        let ice2 = ''
        for (let x = -q.m + 3; x < q.m - 3; x += 4 + q.R() * 8) {
          const t = 1 - Math.abs(x / q.m) * 0.5,
            l = (2.5 + q.R() * 5.5) * t * q.k,
            g = 0.9 + q.R() * 0.8
          ice2 += `M${f1(q.cx + x - g)} ${f1(q.y - 0.4)}L${f1(q.cx + x)} ${f1(q.y + l)}L${f1(q.cx + x + g)} ${f1(q.y - 0.4)}z`
        }
        b += path(ice2, 'url(#sfi)', `opacity="${q.o(0.8)}"`)
        for (let n = 0; n < 5; n++) {
          const x = q.cx + ((n + 0.5) / 5) * 2 * q.m - q.m + (q.R() - 0.5) * 14 * q.k,
            s = (n === 2 ? 3.6 : 2.3) * q.k
          glint[n % 2] += path(
            [0, 1, 2]
              .map(
                (k) =>
                  `M${f1(x - Math.cos(k * 1.047) * s)} ${f1(q.y - 3 - Math.sin(k * 1.047) * s)}L${f1(x + Math.cos(k * 1.047) * s)} ${f1(q.y - 3 + Math.sin(k * 1.047) * s)}`,
              )
              .join(''),
            'none',
            `stroke="#fff" stroke-width=".9" stroke-linecap="round" stroke-opacity="${q.o(1)}"`,
          )
        }
      })
      rows.forEach((r) => {
        const y = r.edge
        b += cap(icons ? 4 : r.live ? 6 : 50, w - (icons ? 4 : 5), y - 0.6, r.active ? 5 : r.live ? 4.2 : 2.6, R)
        if (r.active)
          e += `<i style="left:0;top:${f1(r.y)}px;width:${w}px;height:${f1(r.h - 1)}px;background:linear-gradient(90deg,rgb(10 22 38/.6),rgb(10 22 38/.35)),radial-gradient(ellipse 90% 120% at 100% 50%,rgb(191 224 255/.3),transparent)"></i>`
      })
      o.rows =
        e +
        svg(
          w,
          inner,
          b + drift2(0, w, inner, tail > 40 ? 22 : 7, R),
          defs +
            lg('sfi', [
              [0, '#eaf5ff', 0.95],
              [1, '#9fd0ff', 0.35],
            ]),
        ) +
        glint.map((t, i) => (t ? breathe(svg(w, inner, t), 7 + i * 3, -i * 4, run) : '')).join('')
    }
    if (L.chat) {
      const { w, h } = L.chat,
        R = rng(15)
      o.chat =
        near(L.chat, 0.64) +
        svg(
          w,
          h,
          ice(w, 0, [2.2, 2.7, 1.75], 88, R, 0.2) + ice(w, h, [-2.2, -2.7, -1.75], 80, R, 0.2) + drift2(0, w, h, 7, R),
          defs,
        )
    }
    if (L.status) {
      const { w, h } = L.status,
        R = rng(21)
      o.status = near(L.status, 0.8) + svg(w, h, cap(0, w, 0, 2.8, R, 1) + drift2(0, w, h, 6, R), defs)
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        R = rng(27)
      let b = ''
      if (S.t > 3) b += cap(v.x - 1, v.x + v.w + 1, v.y + 0.5, Math.min(9, S.t - 1), R)
      if (S.b > 3) b += drift2(0, w, h, Math.min(8, S.b * 0.6), R)
      if (S.l > 18) b += drift2(0, S.l + 4, h, 26, R) + ice(0, 0, [0.4, 0.85, 1.3], 70, R, 0.36)
      if (S.r > 18) b += drift2(w - S.r - 4, w, h, 30, R) + ice(w, 0, [1.85, 2.3, 2.75], 70, R, 0.36)
      o.stage = near(L.stage, 1) + svg(w, h, b, defs)
    }
    return o
  },
}
