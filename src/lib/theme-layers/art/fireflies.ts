import type { ArtOut, ArtTheme, Rng } from './types'
import { rng, f1, svg, box, lg, rep, rect, circ, path, strips } from './kit'
export const theme: ArtTheme = {
  rise: (q) => (q.live ? 3 : 2),
  keep: true,
  foot: true,
  css: `@keyframes bf-a{0%,100%{transform:translate(0,0)}20%{transform:translate(16px,-12px)}45%{transform:translate(4px,-26px)}70%{transform:translate(-18px,-10px)}}@keyframes bf-b{0%,100%{transform:translate(0,0)}25%{transform:translate(-20px,8px)}50%{transform:translate(-8px,-16px)}75%{transform:translate(14px,-6px)}}@keyframes bf-g{0%,100%{opacity:.08}12%{opacity:1}34%{opacity:.75}55%{opacity:.08}}@keyframes bf-sway{0%,100%{transform:skewX(-1.4deg)}50%{transform:skewX(1.6deg)}}@keyframes bf-wat{0%,100%{transform:translateX(-12px)}50%{transform:translateX(12px)}}@keyframes bf-lamp{0%,100%{opacity:.7}50%{opacity:1}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      Y = '#e3f25c',
      W = '#f6ffb0',
      G = ['#2b5218', '#3d6e22', '#5e9a2a', '#1c3a10']
    o.back = ''
    const fly = (x: number, y: number, s: number, i: number, dim = 1) =>
      `<i style="left:${f1(x)}px;top:${f1(y)}px;width:0;height:0;right:auto;bottom:auto;animation:${i % 2 ? 'bf-a' : 'bf-b'} ${17 + (i % 5) * 4}s ease-in-out ${-i * 3.7}s infinite ${run};will-change:transform"><i style="left:${-s}px;top:${-s}px;width:${2 * s}px;height:${2 * s}px;right:auto;bottom:auto;border-radius:50%;background:radial-gradient(circle,${W} 0 9%,rgb(227 242 92/.85) 16%,rgb(227 242 92/.22) 38%,transparent 70%);opacity:${dim};animation:bf-g ${5.5 + (i % 4) * 1.7}s ease-in-out ${-i * 2.3}s infinite ${run};will-change:opacity"></i></i>`
    const flies = (x0: number, x1: number, y0: number, y1: number, n: number, seed: number, s = 11) => {
      const r = rng(seed)
      if (L.native) n = Math.ceil(n * 0.5)
      return rep(n, (i) => fly(x0 + r() * (x1 - x0), y0 + ((i + r()) * (y1 - y0)) / n, s * (0.6 + r() * 0.7), i + seed))
    }
    const moss = (x: number, y: number, l: number, r: Rng, _c = 2) => {
      let s = ''
      const n = 3 + ((r() * 3) | 0)
      for (let i = 0; i < n; i++) {
        const dx = (i - n / 2) * 3.2,
          q = l * (0.5 + r() * 0.5)
        s += `<path d="M${f1(x + dx)} ${f1(y)}q${f1(-3 + r() * 6)} ${f1(q * 0.5)} ${f1(-2 + r() * 4)} ${f1(q)}" stroke="${G[(r() * 3) | 0]}" stroke-width="${f1(1.2 + r() * 1.4)}" fill="none" stroke-linecap="round" opacity="${f1(0.6 + r() * 0.4)}"/>`
      }
      return s
    }
    const reed = (x: number, y: number, l: number, r: Rng, cat = 0.35) => {
      const dx = (r() - 0.5) * l * 0.22
      let s = path(
        `M${f1(x)} ${f1(y)}Q${f1(x + dx * 0.2)} ${f1(y - l * 0.6)} ${f1(x + dx)} ${f1(y - l)}`,
        'none',
        `stroke="${G[(r() * 3) | 0]}" stroke-width="${f1(1.4 + r() * 1.3)}" stroke-linecap="round"`,
      )
      if (r() < cat)
        s += `<rect x="${f1(x + dx - 2.2)}" y="${f1(y - l - 4)}" width="4.400" height="15" rx="2.200" fill="#6b4a22" transform="rotate(${f1(dx * 0.5)} ${f1(x + dx)} ${f1(y - l)})"/>`
      return s
    }
    const pad = (x: number, y: number, r: number, a: number) =>
      `<g transform="translate(${f1(x)} ${f1(y)}) scale(1 .42) rotate(${a})"><path d="M0 0L${r} ${-r * 0.3}A${r} ${r} 0 1 0 ${r} ${r * 0.3}z" fill="${G[1]}"/><path d="M0 0L${-r * 0.9} 0M0 0L${-r * 0.5} ${r * 0.7}M0 0L${-r * 0.5} ${-r * 0.7}" stroke="${Y}" stroke-opacity=".3"/></g>`
    const blossom = (x: number, y: number, s: number) =>
      `<g transform="translate(${f1(x)} ${f1(y)}) scale(${s})">${[-60, -30, 0, 30, 60].map((a) => `<path transform="rotate(${a})" d="M0 0C-3-4-2.500-8 0-10 2.500-8 3-4 0 0z" fill="${a ? '#f4f7d8' : '#fffef0'}"/>`).join('')}<circle r="1.600" cy="-1.500" fill="#e3b23c"/></g>`
    const bough = (d: string, w: number) =>
      path(d, 'none', `stroke="#3a3216" stroke-width="${w}" stroke-linecap="round"`) +
      path(
        d,
        'none',
        `stroke="#56481e" stroke-width="${f1(w * 0.3)}" stroke-linecap="round" transform="translate(0 ${f1(-w * 0.25)})"`,
      )
    {
      const { w, h } = L.title,
        R = rng(3)
      let b = '',
        m = ''
      const g1 = L.title.gaps[1]
      b +=
        circ(g1[0] + (g1[1] - g1[0]) * 0.62, 18, 11, '#f3f5c8', 'opacity=".85"') +
        circ(g1[0] + (g1[1] - g1[0]) * 0.62 - 4, 15, 2.2, '#cfd59a') +
        circ(g1[0] + (g1[1] - g1[0]) * 0.62 + 3, 21, 1.6, '#cfd59a')
      b += circ(g1[0] + (g1[1] - g1[0]) * 0.62, 18, 24, Y, 'opacity=".10"')
      L.title.gaps.forEach(([a, c]) => {
        b += bough(`M${f1(a)} 4Q${f1(a + (c - a) * 0.3)} 10 ${f1(a + (c - a) * 0.55)} 5T${f1(c)} 6`, 3.4)
        for (let x = a + 10; x < c - 6; x += 13 + R() * 12)
          if (Math.abs(x - (g1[0] + (g1[1] - g1[0]) * 0.62)) > 17) m += moss(x, 6, 14 + R() * 20, R)
      })
      for (let x = 4; x < w; x += 16 + R() * 16) m += moss(x, h - 5, 4 + R() * 4, R)
      o.title =
        svg(w, h, b) +
        `<i style="inset:0;transform-origin:50% 0;animation:bf-sway 11s ease-in-out infinite ${run};will-change:transform">${svg(w, h, m)}</i>` +
        L.title.gaps.map(([a, c], i) => flies(a + 8, c - 8, 22, h - 4, i ? 3 : 5, 11 + i * 7, 10)).join('')
    }
    if (L.side) {
      const { w, h, rows, head, icons, tail, inner } = L.side,
        R = rng(17)
      o.side =
        flies(8, w - 8, head + 30, h - 20, icons ? 5 : 12, 31, icons ? 9 : 13) +
        svg(
          w,
          h,
          rep(icons ? 3 : 5, () => reed(2 + R() * 5, h, 60 + R() * h * 0.5, R, 0.2)),
        )
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.edge - 2,
          x1 = r.live ? w - 10 : w * 0.8
        b += path(
          `M0 ${f1(y)}Q${f1(x1 * 0.3)} ${f1(y - 2)} ${f1(x1 * 0.6)} ${f1(y)}T${f1(x1)} ${f1(y - (r.live ? 3 : 0))}`,
          'none',
          `stroke="${G[2]}" stroke-width="${r.live ? 1.6 : 1.1}" opacity="${r.live ? 0.9 : 0.5}"`,
        )
        if (!icons)
          for (let x = 56; x < x1 - 8; x += 30)
            b += `<path d="M${x} ${f1(y - 0.5)}q4-5 8-1-3 3-8 1z" fill="${G[2]}" opacity="${r.live ? 0.9 : 0.45}"/>`
        if (r.live) {
          b += blossom(w - 9, y - 3, r.active ? 1.15 : 0.85)
          e += fly(w - 11, r.y + 14, r.active ? 15 : 11, i + 2)
        } else b += `<path d="M${f1(x1)} ${f1(y)}q-1-6 3-8 2 5-3 8z" fill="${G[2]}" opacity=".7"/>`
        if (r.active)
          e += box(
            0,
            r.y,
            w,
            r.h,
            `background:radial-gradient(ellipse 40% 90% at 96% 80%,rgb(227 242 92/.3),transparent);animation:bf-lamp 9s ease-in-out infinite ${run};will-change:opacity`,
          )
      })
      if (tail > 46) {
        const gy = inner - Math.min(34, tail * 0.3)
        b +=
          path(`M0 ${gy}H${w}V${inner}H0z`, '#1a3a18', 'opacity=".75"') +
          rect(0, gy, w, 1.4, Y, 'opacity=".45"') +
          rep(5, (i) =>
            path(
              `M${f1(10 + R() * w * 0.7)} ${f1(gy + 6 + i * 5)}q10-2 20 0t20 0`,
              'none',
              `stroke="${W}" stroke-opacity=".18"`,
            ),
          ) +
          rep(icons ? 3 : 9, (i) =>
            reed((icons ? 4 : 6) + i * (icons ? 5 : 6) + R() * 4, gy + 6, tail * 0.25 + R() * tail * 0.36, R, 0.6),
          )
        const jx = icons ? w * 0.6 : w * 0.66,
          s = icons ? 0.55 : Math.min(1.1, tail / 110),
          jy = gy + 4
        b +=
          pad(icons ? w * 0.6 : w * 0.66, gy + 6, icons ? 20 : 34, 20) +
          (icons ? '' : pad(w * 0.4, gy + 20, 16, 120) + pad(w * 0.9, gy + 22, 12, 60) + blossom(w * 0.4, gy + 17, 1)) +
          `<g transform="translate(${f1(jx)} ${f1(jy)}) scale(${f1(s * 100) / 100})"><rect x="-17" y="-42" width="34" height="42" rx="7" fill="#dff0c0" opacity=".14" stroke="#e8f5c8" stroke-opacity=".7" stroke-width="1.500"/><rect x="-13" y="-49" width="26" height="8" rx="2" fill="#7a6a3a"/><path d="M-13-38v30" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/><path d="M-12-49q12-20 24 0" fill="none" stroke="#8a7a44" stroke-width="1.400"/></g>`
        e +=
          box(
            jx - 52 * s,
            jy - 22 * s - 52 * s,
            104 * s,
            104 * s,
            `background:radial-gradient(circle,rgb(227 242 92/.4),transparent 64%);animation:bf-lamp 7s ease-in-out infinite ${run};will-change:opacity`,
          ) +
          [
            [-6, -14],
            [5, -22],
            [-3, -30],
            [7, -10],
          ]
            .slice(0, icons ? 2 : 4)
            .map(
              ([x, y], i) =>
                `<i style="left:${f1(jx + x * s - 6)}px;top:${f1(jy + y * s - 6)}px;width:12px;height:12px;border-radius:50%;background:radial-gradient(circle,${W} 0 14%,rgb(227 242 92/.7) 24%,transparent 70%);animation:bf-g ${5 + i}s ease-in-out ${-i * 2}s infinite ${run};will-change:opacity"></i>`,
            )
            .join('')
      }
      o.rows = svg(w, inner, b) + e
    }
    if (L.chat) {
      const { w, h } = L.chat,
        R = rng(23)
      let rd = ''
      for (let i = 0; i < 11; i++) rd += reed(w - 1 - R() * R() * 16, h, 80 + R() * h * 0.62, R, 0.4)
      let m = ''
      for (let x = 6; x < w; x += 15 + R() * 14) m += moss(x, -2, 16 + R() * 34, R)
      o.chat =
        `<i style="inset:0;transform-origin:50% 0;opacity:.4;animation:bf-sway 13s ease-in-out infinite ${run};will-change:transform">${svg(w, h, m)}</i><i style="inset:0;transform-origin:50% 100%;opacity:.85;animation:bf-sway 15s ease-in-out -4s infinite ${run};will-change:transform">${svg(w, h, rd)}</i>` +
        flies(10, w - 10, 30, h - 10, 12, 47, 12) +
        svg(
          w,
          h,
          rep(4, () => reed(1 + R() * 3, h, 50 + R() * 140, R, 0.2)),
        )
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        R = rng(29),
        x0 = free + 4,
        wy = low + 14
      const b =
        path(`M${x0 - 40} ${h}Q${x0} ${wy + 2} ${x0 + 70} ${wy}H${w}V${h}z`, 'url(#bfw)') +
        rect(x0 + 60, wy, w - x0 - 60, 1, Y, 'opacity=".35"')
      let rf = ''
      for (let i = 0; i < 14; i++) {
        const x = x0 + 30 + R() * (w - x0 - 60),
          y = wy + 5 + R() * (h - wy - 10)
        rf += path(
          `M${f1(x)} ${f1(y)}q9-2 18 0t18 0`,
          'none',
          `stroke="${W}" stroke-opacity="${f1(0.15 + R() * 0.25)}"`,
        )
      }
      let pd = ''
      for (let i = 0; i < 6; i++)
        pd += pad(x0 + 50 + (i * (w - x0 - 230)) / 6 + R() * 16, wy + 10 + R() * (h - wy - 18), 9 + R() * 7, R() * 360)
      const bx = w - 96,
        by = wy + 16
      const boat = `<path d="M${bx - 48} ${by - 9}Q${bx} ${by - 2} ${bx + 50} ${by - 11}Q${bx + 40} ${by + 7} ${bx + 26} ${by + 8}H${bx - 28}Q${bx - 42} ${by + 6} ${bx - 48} ${by - 9}z" fill="#5a4220"/><path d="M${bx - 48} ${by - 9}Q${bx} ${by - 2} ${bx + 50} ${by - 11}" fill="none" stroke="#a07a3c" stroke-width="1.800"/><path d="M${bx + 34} ${by - 8}v-17h-9" fill="none" stroke="#8a6a34" stroke-width="1.600"/><rect x="${bx + 21}" y="${by - 25}" width="8" height="10" rx="1.500" fill="#ffe9a0"/><path d="M${bx - 20} ${by + 2}L${bx - 58} ${by + 16}" stroke="#8a6a34" stroke-width="1.800"/>`
      o.status =
        svg(
          w,
          h,
          b,
          lg('bfw', [
            [0, '#2b5218', 0.6],
            [1, '#0e1e08', 0.75],
          ]),
        ) +
        `<i style="inset:0;animation:bf-wat 17s ease-in-out infinite ${run};will-change:transform">${svg(w, h, rf + pd)}</i>` +
        svg(w, h, boat + rep(6, () => reed(w - 4 - R() * 22, h + 2, 26 + R() * 24, R, 0.6))) +
        box(
          bx - 25,
          by - 70,
          100,
          100,
          `background:radial-gradient(circle,rgb(255 233 160/.4),transparent 60%);animation:bf-lamp 8s ease-in-out infinite ${run};will-change:opacity`,
        ) +
        flies(x0 + 20, w - 120, low + 4, h - 6, 7, 61, 11) +
        flies(20, free, h * 0.55, h - 4, 3, 67, 9)
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        R = rng(37)
      let b = '',
        m = '',
        e = ''
      if (S.t > 5) for (let x = 6; x < w; x += 11 + R() * 13) m += moss(x, -1, Math.min(S.t + 1, 6 + R() * 18), R)
      if (S.b > 5) for (let x = 3; x < w; x += 9 + R() * 16) b += reed(x, h + 1, Math.min(S.b, 5 + R() * 14), R, 0.12)
      ;[
        [0, S.l, 1],
        [w - S.r, S.r, -1],
      ].forEach(([x, q, d], i) => {
        if (q < 26) return
        const tx = d > 0 ? x + q * 0.22 : x + q * 0.78
        b +=
          path(
            `M${f1(tx - q * 0.12)} 0C${f1(tx - q * 0.1)} ${h * 0.5} ${f1(tx - q * 0.12)} ${h * 0.8} ${f1(tx - q * 0.34)} ${h}H${f1(tx + q * 0.36)}C${f1(tx + q * 0.12)} ${h * 0.82} ${f1(tx + q * 0.1)} ${h * 0.5} ${f1(tx + q * 0.12)} 0z`,
            '#352d14',
          ) +
          rep(7, () =>
            path(
              `M${f1(tx - q * 0.06 + R() * q * 0.12)} ${f1(R() * h * 0.8)}q2 30-1 60`,
              'none',
              'stroke="#6a5a28" stroke-width="1.200" opacity=".7"',
            ),
          )
        for (let k = 0; k < 4; k++) {
          const y = h * (0.08 + k * 0.2)
          b += bough(
            `M${f1(tx)} ${f1(y + 14)}Q${f1(tx + d * q * 0.3)} ${f1(y + 2)} ${f1(tx + d * q * 0.62)} ${f1(y)}`,
            2.4,
          )
          for (let j = 0; j < 3; j++) m += moss(tx + d * q * (0.25 + j * 0.17), y + 4, 30 + R() * 40, R)
        }
        b += rep(5, () => reed(x + R() * q, h + 2, 40 + R() * 80, R, 0.4))
        e += flies(x + 6, x + q - 6, 20, h - 30, 7, 71 + i * 9, 13)
      })
      if (S.t > 8 && S.l < 26) e += flies(20, w - 20, 4, S.t - 2, 5, 83, 8)
      if (S.b > 8) e += flies(20, w - 20, v.y + v.h + 4, h - 4, 5, 89, 8)
      o.stage =
        svg(w, h, b) +
        `<i style="inset:0;transform-origin:50% 0;animation:bf-sway 12s ease-in-out infinite ${run};will-change:transform">${svg(w, h, m)}</i>` +
        e
    }
    return o
  },
}
