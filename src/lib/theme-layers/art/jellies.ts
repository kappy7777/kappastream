import type { ArtOut, ArtTheme, Rng } from './types'
import { rng, f1, svg, lg, rg, rep, rect, circ, path, line, strips, tile, scatter, plate } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
  rise: () => 1,
  keep: true,
  foot: true,
  css: `@keyframes uj-rise{0%{transform:translate(0,0)}25%{transform:translate(12px,calc(var(--d)*-.25))}50%{transform:translate(-8px,calc(var(--d)*-.5))}75%{transform:translate(10px,calc(var(--d)*-.75))}100%{transform:translate(0,calc(var(--d)*-1))}}@keyframes uj-bell{0%,100%{transform:scale(1,1)}40%{transform:scale(.86,1.1)}60%{transform:scale(1.06,.95)}}@keyframes uj-tail{0%,100%{transform:skewX(-5deg) scaleY(1)}50%{transform:skewX(5deg) scaleY(.92)}}@keyframes uj-sway{0%,100%{transform:skewX(-2deg)}50%{transform:skewX(2.2deg)}}@keyframes uj-g{0%,100%{opacity:.55}50%{opacity:1}}@keyframes uj-lt{0%,100%{transform:translateX(-26px);opacity:.6}50%{transform:translateX(26px);opacity:1}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      V = '#8f6bff',
      C = '#8ff8ff',
      P = '#d07bff'
    o.back = ''
    const defs = (id: number, c1: string, c2: string) =>
      rg(
        'ujb' + id,
        [
          [0, '#ffffff', 0.85],
          [0.35, c1, 0.75],
          [1, c2, 0.25],
        ],
        'cx=".5" cy=".25" r=".8"',
      )
    const DF = defs(0, C, '#3a50ff') + defs(1, '#c8a6ff', '#6a2ee6') + defs(2, '#ffb0f0', '#8a2ee6')
    const LC = [C, '#b79bff', '#f09bff']
    // a jelly in a 44 x 96 box
    const tails = (k: number) =>
      `${[8, 14, 22, 30, 36].map((q, i) => `<path d="M${q} 26C${q + (i % 2 ? 6 : -6)} 44 ${q - (i % 2 ? 7 : -7)} 58 ${q + (i % 2 ? 3 : -3)} ${72 + ((i * 7) % 20)}" fill="none" stroke="${LC[k]}" stroke-width="${i % 2 ? 1 : 1.6}" stroke-opacity="${i % 2 ? 0.6 : 0.8}" stroke-linecap="round"/>`).join('')}<path d="M17 26c-3 10 4 16 0 28M27 26c4 10-4 16 1 26" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2.400" stroke-linecap="round"/>`
    const bell = (k: number) =>
      `<path d="M3 26C3 10 12 3 22 3S41 10 41 26Q37 30 33 26.500 29 30 25 27 22 30 18 27 14 30 11 26.500 7 30 3 26z" fill="url(#ujb${k})" stroke="${LC[k]}" stroke-opacity=".8" stroke-width=".8"/><path d="M10 20C11 12 16 8 22 8M15 23c0-6 3-9 7-9M29 23c0-6-3-9-7-9" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.200"/>`
    const jelly = (x: number, y: number, s: number, k: number, T = 5, dl = 0, extra = '') =>
      `<i style="left:${f1(x - 22 * s)}px;top:${f1(y - 16 * s)}px;width:${f1(44 * s)}px;height:${f1(96 * s)}px;right:auto;bottom:auto;${extra}"><i style="left:-40%;top:-18%;width:180%;height:70%;right:auto;bottom:auto;background:radial-gradient(circle,rgb(143 107 255/.38),transparent 65%)"></i>${
        L.native
          ? ''
          : `<i style="inset:0;transform-origin:50% 30%;animation:uj-tail ${T * 1.3}s ease-in-out ${dl}s infinite ${run};will-change:transform"><svg width="100%" height="100%" viewBox="0 0 44 96">${tails(k)}</svg></i>`
      }<i style="inset:0;transform-origin:50% 28%;animation:uj-bell ${T}s ease-in-out ${dl}s infinite ${run};will-change:transform"><svg width="100%" height="100%" viewBox="0 0 44 96"><defs>${DF}</defs>${L.native ? tails(k) : ''}${bell(k)}</svg></i></i>`
    const up = (x: number, s: number, k: number, hh: number, T: number, dl: number, op: number) =>
      `<i style="left:${f1(x)}px;top:${f1(hh + 20 * s)}px;width:0;height:0;right:auto;bottom:auto;--d:${f1(hh + 130 * s)}px;opacity:${op};animation:uj-rise ${T}s linear ${dl}s infinite ${run};will-change:transform">${jelly(0, 0, s, k, 4.6 + k, dl % 3)}</i>`
    const many = (
      x0: number,
      x1: number,
      hh: number,
      n: number,
      s0: number,
      s1: number,
      op: number,
      seed: number,
      T0 = 64,
    ) => {
      const r = rng(seed)
      return rep(n, (i) => {
        const s = s0 + r() * (s1 - s0),
          T = T0 * (0.8 + r() * 0.5)
        return up(x0 + ((i + 0.2 + r() * 0.6) * (x1 - x0)) / n, s, (i + seed) % 3, hh, f1(T), f1(-r() * T), op)
      })
    }
    const bub = tile(
      160,
      300,
      scatter(160, 300, 16, 5, (r) => {
        const q = 0.8 + r() * 2.2
        return `<circle r="${f1(q)}" fill="none" stroke="${C}" stroke-opacity="${f1(0.4 + r() * 0.5)}" stroke-width=".8"/><circle cx="${f1(-q * 0.3)}" cy="${f1(-q * 0.3)}" r="${f1(q * 0.28)}" fill="#fff" opacity=".7"/>`
      }),
    )
    const bubbles = (r: Box, op: number, T = 26) => plate(r, bub, { T, op, sway: 9, run, anim: 'kk-rise' })
    const kelp = (x: number, y: number, l: number, r: Rng, c: string) => {
      let d = `M${f1(x)} ${f1(y)}`,
        lf = '',
        px = x
      const n = Math.ceil(l / 16)
      for (let i = 1; i <= n; i++) {
        const yy = y - (i * l) / n,
          xx = x + Math.sin(i * 0.9 + x) * 4
        d += `Q${f1(px + (i % 2 ? 5 : -5))} ${f1(yy + (l / n) * 0.5)} ${f1(xx)} ${f1(yy)}`
        lf += `<path d="M${f1(xx)} ${f1(yy)}q${i % 2 ? 9 : -9}-3 ${i % 2 ? 12 : -12}-12q${i % 2 ? -9 : 9} 1 ${i % 2 ? -12 : 12} 12z" fill="${c}" opacity=".55"/>`
        px = xx
      }
      return path(d, 'none', `stroke="${c}" stroke-width="1.8"`) + lf
    }
    const coral = (x: number, y: number, s: number, r: () => number, c: string, d = 4, a = -1.57, l = 14): string => {
      if (!d) return circ(x, y, 1.6 * s, '#fff', 'opacity=".85"')
      const x2 = x + Math.cos(a) * l * s,
        y2 = y + Math.sin(a) * l * s
      return (
        line(x, y, x2, y2, c, f1(d * 1.1 * s), 'stroke-linecap="round"') +
        coral(x2, y2, s, r, c, d - 1, a - 0.35 - r() * 0.3, l * 0.78) +
        coral(x2, y2, s, r, c, d - 1, a + 0.3 + r() * 0.35, l * 0.78)
      )
    }
    const anem = (x: number, y: number, s: number, r: () => number, c: string) =>
      rep(9, (i) => {
        const a = -1.57 + (i - 4) * 0.26,
          l = (13 + r() * 9) * s
        return `<path d="M${f1(x)} ${f1(y)}Q${f1(x + Math.cos(a) * l * 0.5)} ${f1(y - l * 0.7)} ${f1(x + Math.cos(a) * l * 1.1)} ${f1(y + Math.sin(a) * l)}" fill="none" stroke="${c}" stroke-width="${f1(2 * s)}" stroke-linecap="round"/><circle cx="${f1(x + Math.cos(a) * l * 1.1)}" cy="${f1(y + Math.sin(a) * l)}" r="${f1(1.5 * s)}" fill="#fff" opacity=".9"/>`
      })
    const reef = (x0: number, x1: number, y: number, r: Rng, k: number) => {
      let b = '',
        g = ''
      for (let x = x0; x < x1; x += 20 + r() * 18) {
        const u = r(),
          s = k * (0.7 + r() * 0.6)
        if (u < 0.38) g += coral(x, y, s, r, [P, V, '#5a7bff'][(r() * 3) | 0])
        else if (u < 0.72) g += anem(x, y, s, r, [C, '#b79bff', '#f09bff'][(r() * 3) | 0])
        else
          b += `<path d="M${f1(x - 12 * s)} ${y}Q${f1(x - 10 * s)} ${f1(y - 15 * s)} ${f1(x)} ${f1(y - 16 * s)}T${f1(x + 13 * s)} ${y}z" fill="#2c1670"/><path d="M${f1(x - 9 * s)} ${f1(y - 7 * s)}Q${f1(x - 6 * s)} ${f1(y - 14 * s)} ${f1(x)} ${f1(y - 15 * s)}" fill="none" stroke="${V}" stroke-opacity=".8"/>`
      }
      return [b, g]
    }
    {
      const { w, h } = L.title
      let lt = ''
      for (let x = -60; x < w + 60; x += 46)
        lt +=
          path(`M${x} 2q12 5 23 0t23 0`, 'none', `stroke="${C}" stroke-opacity=".5" stroke-width="1.300"`) +
          path(`M${x + 16} 8q10 4 18 0t18 0`, 'none', `stroke="${V}" stroke-opacity=".45"`)
      let ten = ''
      for (let x = 10; x < w; x += 17)
        ten += path(
          `M${x} ${h}q${x % 2 ? 2 : -2}-3 0-5`,
          'none',
          `stroke="${V}" stroke-opacity=".7" stroke-width="1.200"`,
        )
      o.title =
        bubbles(L.title, 0.6) +
        `<i style="inset:0;animation:uj-lt 19s ease-in-out infinite ${run};will-change:transform,opacity">${svg(w, h, lt)}</i>` +
        svg(w, h, ten + rect(0, h - 1, w, 1, C, 'opacity=".4"')) +
        L.title.gaps
          .map(([a, c], g) =>
            rep(Math.max(1, Math.floor((c - a) / 90)), (i) =>
              jelly(a + 45 + i * 90, 14, 0.36 + ((i + g) % 3) * 0.05, (i + g) % 3, 4.4 + (i % 3), -i * 1.3),
            ),
          )
          .join('')
    }
    if (L.side) {
      const { w, h, rows, icons, tail, inner } = L.side,
        R = rng(11)
      o.side =
        bubbles(L.side, 0.5, 30) +
        many(
          icons ? 10 : 24,
          w - 14,
          h,
          icons ? 2 : 4,
          icons ? 0.4 : 0.5,
          icons ? 0.5 : 0.8,
          icons ? 0.6 : 0.42,
          13,
          70,
        ) +
        `<i style="inset:0;transform-origin:50% 100%;animation:uj-sway 12s ease-in-out infinite ${run};will-change:transform">${svg(w, h, kelp(icons ? 4 : 5, h, h * 0.72, R, '#5a3fd0') + kelp(w - 5, h, h * 0.5, R, '#7a3fd0'))}</i>`
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.edge
        b += line(icons ? 10 : 12, y - 1, w - 12, y - 1, r.live ? C : V, 0.9, `opacity="${r.live ? 0.5 : 0.22}"`)
        if (r.live) e += jelly(w - 10, r.y + (icons ? 14 : 12), icons ? 0.26 : 0.3, i % 3, 4.2, -i)
        else b += circ(w - 10, r.y + r.h / 2, 2, V, 'opacity=".5"')
        if (r.active) {
          const n = icons ? 5 : 15
          const g = (k: number) =>
            rep(n, (j) =>
              j % 2 === k
                ? circ(10 + (j * (w - 20)) / (n - 1), y - 1, 4.5, C, 'opacity=".22"') +
                  circ(10 + (j * (w - 20)) / (n - 1), y - 1, 1.6, '#e8fdff')
                : '',
            )
          e += [0, 1]
            .map(
              (k) =>
                `<i style="left:0;top:0;width:${w}px;height:${inner}px;animation:uj-g ${7 + k * 2}s ease-in-out ${-k * 3.5}s infinite ${run};will-change:opacity">${svg(w, inner, g(k))}</i>`,
            )
            .join('')
        }
      })
      if (tail > 46) {
        const gy = inner - 6,
          [q, g] = reef(6, w - 4, gy, R, icons ? 0.6 : Math.min(1.25, tail / 95))
        b +=
          rect(0, inner - tail * 0.7, w, tail * 0.7, 'url(#ujf)') +
          q +
          path(`M0 ${gy - 2}Q${w * 0.3} ${gy - 7} ${w * 0.6} ${gy - 2}T${w} ${gy - 4}V${inner}H0z`, '#1c0f52')
        e +=
          `<i style="left:0;top:0;width:${w}px;height:${inner}px;transform-origin:50% ${gy}px;animation:uj-sway 9s ease-in-out infinite ${run};will-change:transform">${svg(w, inner, g)}</i>` +
          (icons
            ? ''
            : jelly(w * 0.7, inner - tail * 0.8, 0.62, 0, 5.4, -2) +
              jelly(w * 0.26, inner - tail * 0.66, 0.46, 2, 4.8, -3))
      }
      o.rows =
        svg(
          w,
          inner,
          b,
          lg('ujf', [
            [0, V, 0],
            [1, V, 0.28],
          ]),
        ) + e
    }
    if (L.chat) {
      const { w, h } = L.chat,
        R = rng(17)
      o.chat =
        bubbles(L.chat, 0.5, 28) +
        many(20, w - 20, h, 5, 0.45, 0.75, 0.4, 19, 68) +
        `<i style="inset:0;transform-origin:50% 100%;animation:uj-sway 13s ease-in-out -5s infinite ${run};will-change:transform">${svg(w, h, kelp(w - 5, h, h * 0.86, R, '#5a3fd0') + kelp(3, h, h * 0.4, R, '#7a3fd0'))}</i>`
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        R = rng(23),
        x0 = free + 10,
        gy = h - 5,
        [q, g] = reef(x0, w - 12, gy, R, Math.min(1.05, (h - low) / 46))
      const star = `<path transform="translate(${w - 150} ${gy - 4}) rotate(12)" d="M0-9L2.600-2.800 9-2.800 4 1.600 6 8 0 4.200-6 8-4 1.600-9-2.800-2.600-2.800z" fill="#ff8fd0" stroke="#ffd0f0" stroke-width=".8"/>`
      o.status =
        bubbles(L.status, 0.55, 24) +
        svg(
          w,
          h,
          path(`M${x0 - 30} ${h}C${x0} ${h} ${x0} ${low + 4} ${x0 + 90} ${low}H${w}V${h}z`, 'url(#ujs)') +
            q +
            path(`M0 ${h - 2}H${x0 - 20}Q${x0} ${gy - 2} ${x0 + 50} ${gy - 3}T${w} ${gy - 4}V${h}H0z`, '#1c0f52') +
            star,
          lg('ujs', [
            [0, V, 0],
            [1, V, 0.2],
          ]),
        ) +
        `<i style="inset:0;transform-origin:50% 100%;animation:uj-sway 9s ease-in-out -2s infinite ${run};will-change:transform">${svg(w, h, g)}</i>` +
        `<i style="inset:0;animation:uj-g 8s ease-in-out infinite ${run};will-change:opacity">${svg(
          w,
          h,
          rep(24, () => circ(x0 + R() * (w - x0 - 10), low + 6 + R() * (h - low - 12), 0.8 + R() * 0.9, C)),
        )}</i>`
    }
    {
      const { w, h } = L.stage,
        S = strips(L),
        R = rng(29)
      let b = '',
        e = '',
        t = ''
      if (S.t > 4)
        for (let x = 6; x < w; x += 10 + R() * 9) {
          const l = Math.min(S.t, 6 + R() * 14)
          t += path(
            `M${f1(x)} -1q${f1(-4 + R() * 8)} ${f1(l * 0.5)} ${f1(-2 + R() * 4)} ${f1(l)}`,
            'none',
            `stroke="${R() < 0.5 ? V : C}" stroke-opacity="${f1(0.4 + R() * 0.5)}" stroke-width="${f1(0.9 + R())}" stroke-linecap="round"`,
          )
        }
      ;[
        [0, S.l, 1],
        [w - S.r, S.r, -1],
      ].forEach(([x, q, d], i) => {
        if (q < 26) return
        e += `<i style="left:${f1(x)}px;top:0;width:${f1(q)}px;height:${h}px;right:auto;bottom:auto;overflow:hidden">${many(q * 0.25, q * 0.8, h, 3, 0.6, 1, 0.95, 31 + i * 7, 58)}</i>`
        const [a, g] = reef(x + 6, x + q, h - 2, R, 0.8)
        b += a + g + kelp(d > 0 ? x + 5 : x + q - 5, h, h * 0.6, R, '#5a3fd0')
        t += rep(6, (k) =>
          path(
            `M${f1(x + 8 + (k * (q - 12)) / 6)} -1q${k % 2 ? 8 : -8} 24 0 ${30 + R() * 40}`,
            'none',
            `stroke="${k % 2 ? V : C}" stroke-opacity=".7" stroke-width="1.400" stroke-linecap="round"`,
          ),
        )
      })
      if (S.b > 7) {
        const [a, g] = reef(S.l + 8, w - S.r - 8, h + 1, R, Math.min(0.5, S.b / 28))
        b += `<g opacity=".6">${a + g}</g>`
      }
      o.stage =
        bubbles(L.stage, 0.8, 22) +
        svg(w, h, b) +
        `<i style="inset:0;transform-origin:50% 0;animation:uj-sway 10s ease-in-out infinite ${run};will-change:transform">${svg(w, h, t)}</i>` +
        e
    }
    return o
  },
}
