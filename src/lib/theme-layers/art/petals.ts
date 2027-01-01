import type { ArtOut, ArtTheme, Edge, Rng } from './types'
import { rng, f1, svg, box, lg, rep, rect, path, strips, tile, scatter, plate, curveAt, fieldOf, outline } from './kit'
import type { Box } from '../layout'
/** The branch under a row: two curves, the second going on from the first. */
const branch = (w: number, edge: number, icons: boolean, live: boolean): number[][][] => {
  const y = edge - 2.5,
    x = icons ? 3 : 4,
    len = live || icons ? w - 9 : w * 0.72,
    knee = [len * 0.7, y + 0.5]
  return [
    [[x, y + 3], [w * 0.3, y - 1], knee],
    [knee, [2 * knee[0] - w * 0.3, 2 * knee[1] - y + 1], [len, y - (live ? 5 : 0)]],
  ]
}
const seam = (q: Edge): ((x: number) => number) => curveAt(branch(q.cx * 2, q.y + 1, q.k < 1, q.live))

export const theme: ArtTheme = {
  seam,
  keep: true,
  foot: true,
  plates: 3,
  css: `@keyframes sk-fall{0%{transform:translate(0,0) rotate(0)}25%{transform:translate(9px,calc(var(--d)*.25)) rotate(80deg)}50%{transform:translate(-5px,calc(var(--d)*.5)) rotate(190deg)}75%{transform:translate(8px,calc(var(--d)*.75)) rotate(270deg)}100%{transform:translate(0,var(--d)) rotate(360deg)}}
@keyframes sk-sway{0%,100%{transform:rotate(-.7deg)}50%{transform:rotate(.8deg)}}@keyframes sk-nod{0%,100%{transform:translateX(-1.5px) skewX(-.6deg)}50%{transform:translateX(1.5px) skewX(.8deg)}}@keyframes sk-float{0%,100%{transform:translateX(-7px)}50%{transform:translateX(9px)}}@keyframes sk-glow{0%,100%{opacity:.65}50%{opacity:1}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      BK = '#5f3038',
      BK2 = '#9a5a64',
      PK = ['#ff9ec2', '#ffc1d8', '#ffd6e6', '#f582ad']
    const petal = (s: number, c: string) =>
      `<path transform="scale(${s})" d="M0 9.500C-4.500 9.500-8.500 5.500-8.500.500-8.500-4.500-5.500-9.500-2-10.500L0-7.500 2-10.500C5.500-9.500 8.500-4.500 8.500.500 8.500 5.500 4.500 9.500 0 9.500z" fill="${c}"/>`
    const bloom = (x: number, y: number, s: number, a = 0, c = 1) =>
      `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${a | 0}) scale(${f1(s * 100) / 100})">${[0, 72, 144, 216, 288].map((q) => `<path transform="rotate(${q})" d="M0-.5C-4-3-4.800-7.500-2-10.500L0-8.600 2-10.500C4.800-7.500 4-3 0-.5z" fill="${PK[c]}"/>`).join('')}<circle r="2" fill="#e0608f"/>${[36, 108, 180, 252, 324].map((q) => `<path transform="rotate(${q})" d="M0-1V-4.600" stroke="#ffe9a8" stroke-width=".7"/>`).join('')}</g>`
    const bud = (x: number, y: number, s: number, a = 0) =>
      `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${a | 0}) scale(${s})"><path d="M0 0C-3-2-3-6.500 0-8.500 3-6.500 3-2 0 0z" fill="#c2477f"/><path d="M-1.800-1C-2-2.500 2-2.500 1.800-1L0 1z" fill="#6b3a36"/></g>`
    const spray = (x: number, y: number, n: number, rad: number, r: Rng, s = 0.8) =>
      rep(n, () => {
        const a = r() * 6.28,
          q = Math.sqrt(r()) * rad
        return bloom(
          x + Math.cos(a) * q * 1.5,
          y + Math.sin(a) * q * 0.75,
          s * (0.6 + r() * 0.6),
          r() * 72,
          (r() * 4) | 0,
        )
      })
    const bough = (d: string, w: number) =>
      path(d, 'none', `stroke="${BK}" stroke-width="${w}" stroke-linecap="round"`) +
      path(
        d,
        'none',
        `stroke="${BK2}" stroke-width="${f1(w * 0.35)}" stroke-linecap="round" transform="translate(0 ${f1(-w * 0.22)})" opacity=".8"`,
      )
    const heap = (x0: number, x1: number, y: number, hh: number, r: Rng, step = 4) => {
      let s = ''
      for (let x = x0; x < x1; x += step * (0.6 + r() * 0.8))
        s += `<g transform="translate(${f1(x)} ${f1(y - r() * hh)}) rotate(${(r() * 360) | 0})">${petal((0.2 + r() * 0.16) * Math.min(1.2, 0.6 + hh / 9), PK[(r() * 4) | 0])}</g>`
      return s
    }
    const falls = (x0: number, x1: number, hh: number, n: number, op: number, seed: number, sz = 0.5) => {
      const r = rng(seed)
      return rep(n, (i) => {
        const x = x0 + (x1 - x0) * ((i + 0.2 + r() * 0.6) / n),
          s = sz * (0.7 + r() * 0.6),
          T = 26 + r() * 22
        return `<i style="left:${f1(x - 10)}px;top:-22px;width:20px;height:20px;right:auto;bottom:auto;--d:${f1(hh + 44)}px;opacity:${op};animation:sk-fall ${f1(T)}s linear ${f1(-r() * T)}s infinite ${run};will-change:transform">${svg(20, 20, `<g transform="translate(10 10)">${petal(s, PK[(r() * 4) | 0])}</g>`)}</i>`
      })
    }
    o.back = ''
    const pt = (n: number, s0: number, s1: number, sd: number) =>
      tile(
        340,
        520,
        scatter(
          340,
          520,
          n,
          sd,
          (r) =>
            `<g transform="rotate(${(r() * 360) | 0}) scale(1 ${f1(0.45 + r() * 0.55)})" opacity="${f1(0.55 + r() * 0.45)}">${petal(f1((s0 + r() * (s1 - s0)) * 100) / 100, PK[(r() * 4) | 0])}</g>`,
        ),
      )
    const P1 = pt(26, 0.2, 0.36, 5),
      P2 = pt(13, 0.42, 0.72, 9)
    const fp = (r: Box, op: number) =>
      plate(r, P1, { T: 25, op: f1(op * 80) / 100, sway: 13, run }) + plate(r, P2, { T: 16, op, sway: 9, run })
    {
      const { w, h } = L.title,
        R = rng(3)
      let d = `M-6 ${h - 7}`
      for (let x = 40; x < w + 60; x += 90) d += `Q${x} ${f1(h - 11 + R() * 6)} ${x + 46} ${f1(h - 7 + R() * 3)}`
      let b = bough(d, 4.5)
      let bl = ''
      L.title.gaps.forEach(([a, c]) => {
        const n = Math.max(1, Math.floor((c - a) / 96))
        for (let i = 0; i < n; i++) {
          const x = a + ((i + 0.5) * (c - a)) / n,
            y = 13 + R() * 10
          b +=
            bough(
              `M${f1(x - 36)} ${h - 7}Q${f1(x - 18)} ${f1(h - 10)} ${f1(x + 6)} ${f1(y + 3)}T${f1(x + 26)} ${f1(y - 8)}`,
              2.6,
            ) + bough(`M${f1(x - 6)} ${f1(h - 15)}Q${f1(x + 14)} ${f1(h - 17)} ${f1(x + 26)} ${f1(h - 14)}`, 1.8)
          bl += spray(x + 4, y + 4, 9, 15, R, 0.85) + spray(x + 26, h - 14, 4, 7, R, 0.7) + bud(x + 28, y - 8, 0.9, 30)
        }
      })
      for (let x = 20; x < w; x += 34 + R() * 40)
        bl +=
          R() < 0.6
            ? bloom(x, h - 6 + R() * 2, 0.42 + R() * 0.22, R() * 72, (R() * 4) | 0)
            : bud(x, h - 7, 0.6, -30 + R() * 60)
      o.title =
        fp(L.title, 0.75) +
        `<i style="inset:0;transform-origin:50% 100%;animation:sk-nod 13s ease-in-out infinite ${run};will-change:transform">${svg(w, h, b + bl)}</i>` +
        falls(L.title.gaps[0][0], L.title.gaps[0][1], h, 3, 0.9, 91, 0.55) +
        falls(L.title.gaps[1][0], L.title.gaps[1][1], h, 2, 0.9, 93, 0.55)
    }
    if (L.side) {
      const { w, h, rows, icons, tail, inner } = L.side,
        R = rng(21)
      const tx = icons ? 3 : 4
      o.side =
        fp(L.side, 0.6) +
        falls(icons ? 8 : 14, w - 8, h, icons ? 3 : 7, 0.75, 73, 0.75) +
        svg(
          w,
          h,
          rect(0, 0, w, h, 'url(#sks)') +
            bough(`M${tx} ${h}C${tx - 1} ${h * 0.7} ${tx + 3} ${h * 0.4} ${tx - 1} 0`, icons ? 5 : 7) +
            rep(h / 30, (i) =>
              path(`M${tx - 2} ${i * 30 + R() * 18}l3 8`, 'none', `stroke="${BK2}" stroke-width=".9" opacity=".6"`),
            ),
          lg('sks', [
            [0, '#5e2150', 0.04],
            [1, '#22091c', 0.06],
          ]),
        )
      let b = '',
        e = ''
      rows.forEach((r) => {
        if (r.active) {
          const field = fieldOf(L, seam)
          if (field) b += path(outline(field.points), 'url(#ska)')
          e += box(
            w - 120,
            r.y,
            120,
            r.h - 6,
            'background:radial-gradient(ellipse at 90% 90%,rgb(255 158 194/.34),transparent 70%);animation:sk-glow 12s ease-in-out infinite ' +
              run +
              ';will-change:opacity',
          )
        }
        const at = (p: number[]) => `${f1(p[0])} ${f1(p[1])}`,
          way = branch(w, r.y + r.h, icons, r.live),
          y = r.y + r.h - 2.5,
          len = way[1][2][0]
        b += bough(way.map(([p, c, q], i) => `${i ? '' : `M${at(p)}`}Q${at(c)} ${at(q)}`).join(''), r.live ? 2.2 : 1.4)
        if (r.active) {
          b +=
            spray(w - 13, r.y + r.h - 9, 9, 9, R, 0.72) +
            (icons
              ? ''
              : spray(w * 0.62, y - 0.5, 3, 4, R, 0.46) +
                spray(w * 0.8, y - 1, 4, 5, R, 0.5) +
                bloom(w * 0.45, y - 0.5, 0.4, 10, 2))
        } else if (r.live) {
          b +=
            bloom(w - 9, y - 6, 0.66, R() * 72, 1) +
            bloom(w - 18, y - 1, 0.5, R() * 72, 2) +
            bloom(w - 7, y - 15, 0.45, R() * 72, 0) +
            (icons ? '' : bud(w * 0.6, y, 0.6, -20))
        } else {
          b += bud(len, y - 0.5, 0.72, 60) + (icons ? '' : bud(len * 0.72, y, 0.55, -25) + bud(len * 0.5, y, 0.45, 20))
        }
      })
      if (tail > 46) {
        const gy = inner - 4
        b +=
          path(`M0 ${gy - 12}Q${w * 0.25} ${gy - 20} ${w * 0.5} ${gy - 12}T${w} ${gy - 14}V${inner}H0z`, '#3a1730') +
          path(
            `M${tx - 4} ${gy - 64}C${tx + 3} ${gy - 34} ${tx + 5} ${gy - 20} ${tx + 20} ${gy - 9}L${tx - 6} ${gy}z`,
            BK,
          ) +
          path(
            `M${tx + 6} ${gy - 28}Q${tx + 14} ${gy - 14} ${tx + 46} ${gy - 6}`,
            'none',
            `stroke="${BK}" stroke-width="4" stroke-linecap="round"`,
          )
        // stone lantern
        const s = icons ? 0.52 : Math.min(1, tail / 112),
          lx = icons ? w * 0.62 : w * 0.63,
          ly = gy - 11
        const st = (d: string, c: string | undefined) => path(d, c)
        b += `<g transform="translate(${f1(lx)} ${f1(ly)}) scale(${f1(s * 100) / 100})">${st('M-22 2h44l-4-8h-36z', '#5b4b58') + st('M-7-6h14l-1-30h-12z', '#4a3d48') + st('M-17-36h34l-5-6h-24z', '#5b4b58') + st('M-12-42h24v-20h-24z', '#3a2f39') + rect(-7.5, -59, 15, 14, '#ffd9a0', 'rx="1"') + rect(-0.8, -59, 1.6, 14, '#3a2f39') + rect(-7.5, -53, 15, 1.4, '#3a2f39') + st('M-28-61C-14-64-10-70-6-76h12C10-70 14-64 28-61l-3 3h-50z', '#5b4b58') + st('M-4-76a4 5 0 0 1 8 0z', '#6d5a68') + st('M-28-61C-14-64-10-70-6-76h3C-6-68-12-63-26-60z', '#7b6675')}</g>`
        e += box(
          lx - 60 * s,
          ly - 52 * s - 60 * s,
          120 * s,
          120 * s,
          'background:radial-gradient(circle,rgb(255 208 140/.42),transparent 65%);animation:sk-glow 9s ease-in-out infinite ' +
            run +
            ';will-change:opacity',
        )
        b +=
          heap(6, w - 4, gy - 4, 9, R, icons ? 3.4 : 3) +
          (icons
            ? ''
            : spray(34, gy - 58, 5, 9, R, 0.6) +
              bough(`M${tx + 2} ${gy - 52}Q${tx + 16} ${gy - 64} ${tx + 34} ${gy - 60}`, 2.2))
      }
      o.rows =
        e +
        svg(
          w,
          inner,
          b,
          lg(
            'ska',
            [
              [0, '#ff9ec2', 0.12],
              [1, '#ff9ec2', 0.02],
            ],
            'x',
          ),
        )
    }
    if (L.chat) {
      const { w, h } = L.chat,
        R = rng(33)
      const hang = (x: number, y: number, len: number, dx: number) =>
        bough(`M${f1(x)} ${f1(y)}Q${f1(x + dx * 0.2)} ${f1(y + len * 0.5)} ${f1(x + dx)} ${f1(y + len)}`, 1.6) +
        rep(len / 15, (i) => {
          const t = (i + 0.6) / (len / 15)
          return bloom(x + dx * t * t + (R() - 0.5) * 7, y + len * t, 0.4 + R() * 0.32, R() * 72, (R() * 4) | 0)
        })
      const edge = bough(
        `M${w - 2} ${h}C${w - 6} ${h * 0.75} ${w + 1} ${h * 0.5} ${w - 4} ${h * 0.25}S${w - 2} 20 ${w - 30} -4`,
        3.4,
      )
      o.chat =
        svg(
          w,
          h,
          rect(0, 0, w, h, 'url(#skc)'),
          lg('skc', [
            [0, '#c2477f', 0.03],
            [1, '#22091c', 0.04],
          ]),
        ) +
        `<i style="inset:0;transform-origin:80% 0;animation:sk-sway 16s ease-in-out infinite ${run};will-change:transform;opacity:.3">${svg(w, h, hang(w * 0.22, -4, h * 0.12, -8) + hang(w * 0.45, -4, h * 0.2, 10) + hang(w * 0.68, -4, h * 0.15, -6) + hang(w * 0.86, -4, h * 0.3, 6))}</i>` +
        fp(L.chat, 0.5) +
        falls(14, w - 16, h, 7, 0.6, 12, 0.75) +
        svg(
          w,
          h,
          edge +
            rep(h / 64, (i) => {
              const y = i * 64 + 30 + R() * 20
              return (
                bough(`M${w - 4} ${f1(y + 12)}Q${w - 10} ${f1(y + 6)} ${w - 5} ${f1(y - 4)}`, 1.4) +
                (R() < 0.75
                  ? bloom(w - 5, y - 5, 0.44 + R() * 0.16, R() * 72, (R() * 4) | 0)
                  : bud(w - 6, y - 3, 0.6, -20))
              )
            }) +
            rep(5, (i) => bud(2 + R() * 3, 40 + (i * h) / 5, 0.5, 20)),
        )
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        R = rng(44)
      const x0 = free + 6,
        wy = low + 20
      let b = path(`M${x0 - 30} ${h}C${x0 + 10} ${h} ${x0} ${wy + 6} ${x0 + 60} ${wy + 3}H${w}V${h}z`, 'url(#skw)')
      for (let i = 0; i < 9; i++) {
        const y = wy + 8 + R() * (h - wy - 12),
          x = x0 + 40 + R() * (w - x0 - 80)
        b += path(`M${f1(x)} ${f1(y)}q10-2 20 0t20 0`, 'none', 'stroke="#ffd6e6" stroke-opacity=".22"')
      }
      const bx = x0 + (w - x0) * 0.6,
        bw = Math.min(150, (w - x0) * 0.42),
        by = h - 14,
        bh = 26,
        arc = (dy: number, k = 1) =>
          `M${f1(bx - bw / 2)} ${by + dy}Q${f1(bx)} ${by + dy - bh * 2 * k} ${f1(bx + bw / 2)} ${by + dy}`
      const arch = (t: number) => [bx - bw / 2 + bw * t, by - 4 * bh * t * (1 - t)]
      b +=
        `<g opacity=".22" transform="translate(0 ${2 * by + 12}) scale(1 -1)">${path(arc(0), 'none', 'stroke="#e0476b" stroke-width="6"')}</g>` +
        path(arc(4), 'none', 'stroke="#7d1f3a" stroke-width="7"') +
        path(arc(0), 'none', 'stroke="#e0476b" stroke-width="4"') +
        rep(9, (i) => {
          const [x, y] = arch(i / 8)
          return rect(x - 1.3, y - 14, 2.6, 15, '#c9345a') + rect(x - 2, y - 15.5, 4, 2, '#ffc1d8')
        }) +
        path(arc(-11), 'none', 'stroke="#e0476b" stroke-width="2.2"') +
        path(arc(-5), 'none', 'stroke="#c9345a" stroke-width="1.2"')
      const fl = rep(16, () => {
        const x = x0 + 30 + R() * (w - x0 - 40),
          y = wy + 9 + R() * (h - wy - 14)
        return `<g transform="translate(${f1(x)} ${f1(y)}) scale(1 .55) rotate(${(R() * 360) | 0})">${petal(0.3 + R() * 0.2, PK[(R() * 4) | 0])}</g>`
      })
      o.status =
        fp(L.status, 0.6) +
        falls(free, w - 10, h, 4, 0.9, 97, 0.6) +
        svg(
          w,
          h,
          rect(0, 0, w, h, 'url(#skb)') + b,
          lg('skw', [
            [0, '#8a3a6a', 0.5],
            [1, '#3a1430', 0.6],
          ]) +
            lg('skb', [
              [0, '#5e2150', 0.04],
              [1, '#22091c', 0.05],
            ]),
        ) +
        `<i style="inset:0;animation:sk-float 21s ease-in-out infinite ${run};will-change:transform">${svg(w, h, fl)}</i>` +
        svg(w, h, heap(4, w, 3, 2, R, 26))
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        R = rng(55)
      let b = '',
        e = ''
      if (S.l > 18) {
        e += `<i style="left:0;top:0;width:${S.l}px;height:${h}px;overflow:hidden">${falls(4, S.l - 4, h, 4, 0.95, 61, 0.6)}</i>`
        b +=
          bough(`M-4 ${h * 0.2}Q${S.l * 0.4} ${h * 0.17} ${S.l * 0.7} ${h * 0.23}`, 3) +
          spray(S.l * 0.5, h * 0.2, 9, 15, R, 0.8) +
          bough(`M-4 ${h * 0.62}Q${S.l * 0.3} ${h * 0.6} ${S.l * 0.5} ${h * 0.65}`, 2.2) +
          spray(S.l * 0.36, h * 0.63, 6, 10, R, 0.7) +
          heap(0, S.l, h - 1, 8, R, 3)
      }
      if (S.r > 18) {
        e += `<i style="left:${w - S.r}px;top:0;width:${S.r}px;height:${h}px;overflow:hidden">${falls(4, S.r - 4, h, 4, 0.95, 67, 0.6)}</i>`
        b +=
          bough(`M${w + 4} ${h * 0.36}Q${w - S.r * 0.4} ${h * 0.33} ${w - S.r * 0.7} ${h * 0.4}`, 3) +
          spray(w - S.r * 0.5, h * 0.37, 9, 15, R, 0.8) +
          bough(`M${w + 4} ${h * 0.8}Q${w - S.r * 0.3} ${h * 0.78} ${w - S.r * 0.5} ${h * 0.83}`, 2.2) +
          spray(w - S.r * 0.36, h * 0.81, 5, 10, R, 0.65) +
          heap(w - S.r, w, h - 1, 8, R, 3)
      }
      if (S.t > 4) b += heap(v.x + 4, v.x + v.w - 4, v.y - 1, Math.min(4, S.t - 3), R, 24)
      if (S.t > 9) {
        for (let x = 40; x < w - 30; x += 110 + R() * 90) {
          const l = Math.min(S.t + 2, 9 + R() * 10)
          b +=
            bough(`M${f1(x)} -2q3 ${f1(l * 0.5)} ${f1(-3 + R() * 6)} ${f1(l)}`, 1.4) +
            bloom(x + R() * 4, l * 0.75, 0.5, R() * 72, (R() * 4) | 0) +
            bud(x + 6, l * 0.3, 0.6, 150)
        }
      }
      if (S.b > 5) b += heap(0, w, h - 1, Math.min(4, S.b - 2), R, 22)
      o.stage =
        `<i style="inset:0;background:linear-gradient(rgb(94 33 80/.06),rgb(34 9 28/.08))"></i>` +
        fp(L.stage, 1) +
        svg(w, h, b) +
        e
    }
    return o
  },
}
