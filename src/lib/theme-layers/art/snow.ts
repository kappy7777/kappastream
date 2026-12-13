import type { ArtOut, ArtTheme, Rng } from './types'
import { rng, f1, svg, box, lg, rep, rect, circ, path, line, strips, tile, scatter, plate } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
  keep: true,
  foot: true,
  plates: 3,
  css: `@keyframes xm-fall{0%{transform:translate(0,0)}25%{transform:translate(7px,calc(var(--d)*.25))}50%{transform:translate(-5px,calc(var(--d)*.5))}75%{transform:translate(6px,calc(var(--d)*.75))}100%{transform:translate(0,var(--d))}}@keyframes xm-a{0%,100%{opacity:1}50%{opacity:.35}}@keyframes xm-b{0%,100%{opacity:.35}50%{opacity:1}}@keyframes xm-c{0%,100%{opacity:.7}50%{opacity:1}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      SN = '#f4f8ff',
      GR = ['#16412f', '#1f5a40', '#2d7553'],
      RD = '#e8364a',
      GD = '#ffd27a'
    const flake = (x: number, y: number, r: number, a: number) => circ(x, y, r, SN, `opacity="${a}"`)
    // a bumpy layer of snow whose flat side is at y
    const cap = (x0: number, x1: number, y: number, hh: number, r: Rng, dir = -1) => {
      let x = x0
      let t = `L${f1(x0)} ${f1(y + dir * hh * 0.4)}`
      while (x < x1 - 1) {
        const q = Math.min(x1 - x, 14 + r() * 30),
          k = hh * (0.35 + r() * 0.5)
        t += `c${f1(q * 0.25)} ${f1(dir * k)} ${f1(q * 0.75)} ${f1(dir * k)} ${f1(q)} ${f1(0)}`
        x += q
      }
      return path(`M${f1(x0)} ${f1(y)}${t}L${f1(x1)} ${f1(y)}z`, 'url(#xms)')
    }
    const defs = lg('xms', [
      [0, '#ffffff'],
      [1, '#b9c9e6'],
    ])
    const icicles = (x0: number, x1: number, y: number, hh: number, r: Rng) => {
      let s = '',
        x = x0
      while (x < x1) {
        const q = 3 + r() * 5,
          k = hh * (0.3 + r() * 0.7)
        s += path(
          `M${f1(x)} ${y}h${f1(q)}L${f1(x + q * 0.5)} ${f1(y + k)}z`,
          '#dfeaff',
          `opacity="${f1(0.55 + r() * 0.35)}"`,
        )
        x += q + r() * 9
      }
      return s
    }
    const fir = (x: number, y: number, s: number, snow = 1) =>
      `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(s * 100) / 100})"><path d="M-2 0h4v-5h-4z" fill="#4a2a20"/>${[0, 1, 2].map((i) => `<path d="M${-13 + i * 3} ${-4 - i * 9}L0 ${-21 - i * 9}L${13 - i * 3} ${-4 - i * 9}q-6 2-13 0t-13 0z" fill="${GR[i]}"/>${snow ? `<path d="M${-5 + i} ${-15 - i * 9}L0 ${-21 - i * 9}L${5 - i} ${-15 - i * 9}q-2.500 2-5 0t-5 0z" fill="${SN}"/>` : ''}`).join('')}</g>`
    const ball = (x: number, y: number, r: number, c: string) =>
      circ(x, y, r, c) +
      circ(x - r * 0.35, y - r * 0.35, r * 0.32, '#fff', 'opacity=".65"') +
      rect(x - 1.2, y - r - 2.2, 2.4, 2.4, '#d9b25a')
    const garland = (x0: number, x1: number, y: number, r: Rng, dens = 1) => {
      let s = ''
      for (let x = x0; x < x1; x += 2.2 / dens) {
        const a = -1.57 + (r() - 0.5) * 2.6,
          l = 4 + r() * 4.5,
          dn = r() < 0.5 ? 1 : -1
        s += line(x, y, x + Math.cos(a) * l * 0.7, y + dn * Math.abs(Math.sin(a)) * l * 0.62, GR[(r() * 3) | 0], 1.3)
      }
      return s
    }
    const lamps = (x0: number, x1: number, y: number, step: number, cs: string[], off: number) => {
      let s = ''
      let i = 0
      for (let x = x0; x < x1; x += step, i++)
        if (i % cs.length === off) {
          const c = cs[off]
          s +=
            circ(x, y + (i % 2 ? 1.5 : -1), 6, c, 'opacity=".2"') +
            `<ellipse cx="${f1(x)}" cy="${f1(y + (i % 2 ? 1.5 : -1))}" rx="1.8" ry="2.600" fill="${c}"/>` +
            circ(x - 0.5, y + (i % 2 ? 0.6 : -1.8), 0.8, '#fff', 'opacity=".9"')
        }
      return s
    }
    const CS = ['#ff5a66', '#ffd27a', '#7fd8ff', '#8be08f']
    o.back = ''
    const st1 = tile(
        280,
        320,
        scatter(280, 320, 52, 3, (r) => flake(0, 0, 0.7 + r() * 0.7, f1(0.55 + r() * 0.4))),
      ),
      st2 = tile(
        340,
        420,
        scatter(340, 420, 38, 7, (r) => flake(0, 0, 1.3 + r() * 1, f1(0.7 + r() * 0.3))),
      ),
      xt = (r: Rng) => {
        const s = 3.2 + r() * 3
        return `<g transform="rotate(${(r() * 60) | 0}) scale(${f1(s * 10) / 100})" stroke="#fff" stroke-width="1.5" stroke-linecap="round">${[0, 60, 120].map((q) => `<path transform="rotate(${q})" d="M0-10V10M0-6l-3-3M0-6l3-3M0 6l-3 3M0 6l3 3"/>`).join('')}</g>`
      },
      st3 = tile(
        400,
        520,
        scatter(400, 520, 15, 13, (r, i) => (i % 3 ? flake(0, 0, 2.2 + r() * 1.3, 0.95) : xt(r))),
      )
    const sn = (r: Box, op: number) =>
      plate(r, st1, { T: 24, op: f1(op * 75) / 100, run }) +
      plate(r, st2, { T: 17, op: f1(op * 90) / 100, sway: 11, run }) +
      plate(r, st3, { T: 13, op, sway: 8, run })
    {
      const { w, h } = L.title,
        R = rng(5)
      let b = rect(0, 0, w, h, 'url(#xmt)') + garland(0, w, h - 5, R, 1.1)
      let orn = ''
      L.title.gaps.forEach(([a, c], g) => {
        const n = Math.max(1, Math.floor((c - a) / 44))
        for (let i = 0; i < n; i++) {
          const x = a + ((i + 0.5) * (c - a)) / n,
            ty = 11 + ((i * 7 + g * 3) % 3) * 6
          orn += line(x, 0, x, ty, '#d9b25a', 0.7, 'opacity=".7"')
          const k = (i + g) % 4
          if (k === 0) orn += ball(x, ty + 5.5, 5.5, RD)
          else if (k === 1)
            orn += `<g transform="translate(${f1(x)} ${ty + 6})" stroke="${SN}" stroke-width="1" stroke-linecap="round">${[0, 60, 120].map((q) => `<path transform="rotate(${q})" d="M0-7V7M0-4.500l-2.200-2M0-4.500l2.200-2M0 4.500l-2.200 2M0 4.500l2.200 2"/>`).join('')}</g>`
          else if (k === 2)
            orn += path(
              `M${f1(x)} ${ty - 1}l1.900 4.300 4.700.500-3.500 3.100 1 4.600-4.100-2.400-4.100 2.400 1-4.600-3.500-3.100 4.700-.500z`,
              GD,
            )
          else orn += ball(x, ty + 4.5, 4.5, '#2d7553') + rect(x - 4.5, ty + 3.6, 9, 1.8, GD)
        }
      })
      b += orn + cap(0, w, 0, 4.5, R, 1)
      o.title =
        sn(L.title, 0.85) +
        svg(
          w,
          h,
          b,
          lg('xmt', [
            [0, '#7d0b1c', 0.06],
            [1, '#2e0610', 0.1],
          ]) + defs,
        ) +
        [0, 1]
          .map(
            (k) =>
              `<i style="inset:0;animation:${k ? 'xm-b' : 'xm-a'} 9s ease-in-out infinite ${run};will-change:opacity">${svg(w, h, lamps(12, w, h - 5, 21, CS, k) + lamps(12, w, h - 5, 21, CS, k + 2))}</i>`,
          )
          .join('')
    }
    if (L.side) {
      const { w, h, rows, head, icons, tail, inner } = L.side,
        R = rng(9)
      o.side =
        sn(L.side, 0.75) +
        svg(
          w,
          h,
          rect(0, 0, w, h, 'url(#xmd)') + cap(0, w, head, 3.5, R),
          lg('xmd', [
            [0, '#7d0b1c', 0.04],
            [1, '#2e0610', 0.06],
          ]) + defs,
        )
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.y + r.h
        if (r.active) b += rect(0, r.y, w, r.h, 'url(#xma)')
        b +=
          rect(0, y - 1.2, w, 1.2, '#1a0308', 'opacity=".7"') +
          cap(icons ? 3 : r.live ? 0 : 44, w, y - 1, r.live ? 5.5 : 3.6, R) +
          (r.live ? '' : rect(0, 0, 0, 0, 'none'))
        if (r.live) {
          const lx = w - 9,
            ly = y - 5
          e += box(
            lx - 24,
            ly - 30,
            48,
            44,
            `background:radial-gradient(circle,rgb(255 200 110/.5),transparent 65%);animation:xm-c ${8 + i}s ease-in-out infinite ${run};will-change:opacity`,
          )
          b += `<g transform="translate(${lx} ${f1(ly)}) scale(.8)"><path d="M-5 1h10v-2h-10z" fill="#2a1116"/><path d="M-4-1h8v-10h-8z" fill="#5a2a20"/><path d="M-3-2h6v-8h-6z" fill="#ffd98a"/><path d="M0-2.500c-1.800-1.500-1.200-3.500 0-5 1.200 1.500 1.800 3.500 0 5z" fill="#ff9a3a"/><path d="M-5.500-11h11l-3-4h-5z" fill="#2a1116"/><path d="M-1.500-15q1.500-3 3 0" fill="none" stroke="#2a1116"/></g>`
        }
        if (r.active && !icons) {
          b += path(
            `M4 ${r.y + 2}Q${w * 0.25} ${r.y + 7} ${w * 0.5} ${r.y + 2}T${w - 4} ${r.y + 2}`,
            'none',
            'stroke="#16412f" stroke-width="1"',
          )
          e += [0, 1]
            .map(
              (k) =>
                `<i style="left:0;top:0;width:${w}px;height:${inner}px;animation:${k ? 'xm-b' : 'xm-a'} 9s ease-in-out infinite ${run};will-change:opacity">${svg(
                  w,
                  inner,
                  rep(13, (j) =>
                    j % 2 === k
                      ? circ(
                          10 + (j * (w - 20)) / 12,
                          r.y + 3 + Math.abs(Math.sin((j / 6) * 3.14)) * 2.5,
                          1.9,
                          CS[j % 4],
                        ) +
                        circ(
                          10 + (j * (w - 20)) / 12,
                          r.y + 3 + Math.abs(Math.sin((j / 6) * 3.14)) * 2.5,
                          4.5,
                          CS[j % 4],
                          'opacity=".2"',
                        )
                      : '',
                  ),
                )}</i>`,
            )
            .join('')
        }
      })
      if (tail > 46) {
        const gy = inner - 2,
          th = Math.min(tail * 0.78, icons ? 92 : 112),
          s = th / 100,
          cx = icons ? w / 2 : w * 0.5
        b += rect(0, gy - tail * 0.6, w, tail * 0.6 + 4, 'url(#xmg)')
        let t = ''
        const tw = icons ? 0.46 : 0.66
        for (let i = 0; i < 5; i++) {
          const y = -8 - i * 17,
            ww = ((38 - i * 6.6) * tw) / 0.66
          t +=
            path(
              `M${-ww} ${y}Q${-ww * 0.5} ${y + 5} 0 ${y + 2}T${ww} ${y}L${ww * 0.35} ${y - 26}H${-ww * 0.35}z`,
              GR[i % 3],
            ) +
            path(
              `M${-ww * 0.96} ${y - 1}Q${-ww * 0.5} ${y + 3} 0 ${y}T${ww * 0.96} ${y - 1}`,
              'none',
              'stroke="#f4f8ff" stroke-width="2" opacity=".8"',
            )
        }
        t += rect(-4, -9, 8, 10, '#4a2a20')
        let bl = ''
        const r2 = rng(4)
        for (let i = 0; i < 15; i++) {
          const q = r2(),
            y = -12 - q * 72,
            ww = ((34 - q * 28) * tw) / 0.66
          bl += ball((r2() - 0.5) * 1.5 * ww, y, 2.6 + r2() * 1.2, [RD, GD, '#7fd8ff', '#ffc4cb'][i % 4])
        }
        const gift = (x: number, y: number, a: number, c: string, d: string) =>
          rect(x, y - a, a * 1.15, a, c) +
          rect(x + a * 0.46, y - a, a * 0.2, a, d) +
          rect(x - 1, y - a, a * 1.15 + 2, a * 0.24, c) +
          path(
            `M${f1(x + a * 0.56)} ${f1(y - a)}q-6-6-7-1t7 1q6-6 7-1t-7 1`,
            'none',
            `stroke="${d}" stroke-width="1.600"`,
          )
        b +=
          `<g transform="translate(${f1(cx)} ${gy - 7}) scale(${f1(s * 100) / 100})">${t}${bl}<path transform="translate(0 -103)" d="M0-9l2.600 5.800 6.300.700-4.700 4.200 1.300 6.200L0 4.700l-5.500 3.200 1.300-6.200-4.700-4.200 6.300-.700z" fill="${GD}"/></g>` +
          (icons
            ? ''
            : gift(cx + 30, gy - 5, 15, '#b5263a', GD) +
              gift(cx + 52, gy - 5, 11, '#2d7553', SN) +
              gift(cx - 56, gy - 5, 13, '#7f5ad0', GD) +
              gift(cx - 38, gy - 5, 9, '#c9463a', SN))
        e +=
          box(
            cx - 40,
            gy - 7 - th * 1.08 - 34,
            80,
            70,
            `background:radial-gradient(circle,rgb(255 210 122/.45),transparent 62%);animation:xm-c 10s ease-in-out infinite ${run};will-change:opacity`,
          ) +
          [0, 1]
            .map(
              (k) =>
                `<i style="left:0;top:0;width:${w}px;height:${inner}px;animation:${k ? 'xm-b' : 'xm-a'} 9s ease-in-out infinite ${run};will-change:opacity">${svg(
                  w,
                  inner,
                  `<g transform="translate(${f1(cx)} ${gy - 7}) scale(${f1(s * 100) / 100})">${rep(14, (i) => {
                    if (i % 2 !== k) return ''
                    const q = (i + 0.5) / 14,
                      ww = ((32 - q * 27) * tw) / 0.66,
                      x = Math.sin(i * 2.4) * ww * 0.85,
                      y = -12 - q * 74
                    return circ(x, y, 5, CS[i % 4], 'opacity=".22"') + circ(x, y, 1.7, CS[i % 4])
                  })}</g>`,
                )}</i>`,
            )
            .join('')
        b += cap(0, w, inner, 9, R)
      }
      o.rows =
        e.slice(0, 0) +
        svg(
          w,
          inner,
          b,
          lg(
            'xma',
            [
              [0, RD, 0.14],
              [1, RD, 0.02],
            ],
            'x',
          ) +
            lg('xmg', [
              [0, '#ff4d5e', 0],
              [1, '#ff4d5e', 0.18],
            ]) +
            defs,
        ) +
        e +
        (tail > 46 ? '' : '')
    }
    if (L.chat) {
      const { w, h } = L.chat,
        R = rng(15)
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
      const ice = (x: number, y: number, as: number[], l: number) =>
        as.map((a) => fern(x, y, a, l * (0.7 + R() * 0.45), 2)).join('')
      o.chat =
        svg(
          w,
          h,
          rect(0, 0, w, h, 'url(#xmc)'),
          lg('xmc', [
            [0, '#7d0b1c', 0.04],
            [1, '#2e0610', 0.06],
          ]),
        ) +
        sn(L.chat, 0.6) +
        svg(
          w,
          h,
          path(ice(w, 0, [2.2, 2.7, 3.05, 1.75], 92), 'none', 'stroke="#dfeaff" stroke-width=".9" opacity=".22"') +
            path(
              ice(0, h, [-0.9, -0.45, -1.3, -0.12], 100),
              'none',
              'stroke="#dfeaff" stroke-width=".9" opacity=".2"',
            ) +
            path(ice(w, h, [-2.2, -2.7, -1.75], 84), 'none', 'stroke="#dfeaff" stroke-width=".9" opacity=".2"') +
            cap(0, w, h, 5, R),
          defs,
        ) +
        `<i style="left:${w - 6.5}px;top:0;width:5px;height:${h}px;background:repeating-linear-gradient(-45deg,#f4f8ff 0 6px,#d6182f 6px 12px);border-radius:3px;opacity:.85"></i>`
    }
    if (L.status) {
      const { w, h, free } = L.status,
        R = rng(27)
      const x0 = free + 4,
        gy = h - 8
      let b = rect(0, 0, w, h, 'url(#xmb)'),
        win = ''
      const house = (x: number, bw: number, bh: number, c: string, rf: number) => {
        const y = gy
        let s =
          rect(x, y - bh, bw, bh + 6, c) +
          path(
            `M${f1(x - 4)} ${f1(y - bh)}L${f1(x + bw / 2)} ${f1(y - bh - rf)}L${f1(x + bw + 4)} ${f1(y - bh)}z`,
            '#5a1620',
          ) +
          path(
            `M${f1(x - 5)} ${f1(y - bh + 2)}L${f1(x + bw / 2)} ${f1(y - bh - rf - 3)}L${f1(x + bw + 5)} ${f1(y - bh + 2)}Q${f1(x + bw * 0.85)} ${f1(y - bh - 2)} ${f1(x + bw * 0.7)} ${f1(y - bh - rf * 0.45)}T${f1(x + bw * 0.3)} ${f1(y - bh - rf * 0.4)}T${f1(x - 5)} ${f1(y - bh + 2)}z`,
            'url(#xms)',
          ) +
          rect(x + bw * 0.72, y - bh - rf - 3, 4, 9, '#6a2a2a') +
          rect(x + bw * 0.72 - 1, y - bh - rf - 5, 6, 3, SN)
        const n = Math.max(1, Math.round(bw / 14))
        for (let i = 0; i < n; i++) {
          const wx = x + ((i + 0.5) * bw) / n - 3
          win += rect(wx, y - bh * 0.68, 6, 7, '#ffd98a', 'rx="1"')
          s += rect(wx - 1, y - bh * 0.68 - 1, 8, 9, '#2e0610')
        }
        return s
      }
      let x = x0 + 10
      const q = [
        [30, 18, 14, '#8a2d38'],
        [0, 0, 0, ''],
        [40, 22, 16, '#74333c'],
        [0, 0, 0, ''],
        [24, 16, 16, '#96434a'],
        [0, 0, 0, ''],
        [0, 0, 0, ''],
        [44, 20, 14, '#7d2a3a'],
        [0, 0, 0, ''],
        [28, 24, 15, '#8a3a3a'],
        [0, 0, 0, ''],
        [36, 18, 14, '#6d2c3a'],
      ] as [number, number, number, string][] as [number, number, number, string][]
      let i = 0
      while (x < w - 78 && i < 40) {
        const k = q[i % q.length]
        if (!k[0]) {
          b += fir(x + 8, gy + 2, 0.75 + R() * 0.4)
          x += 20 + R() * 8
        } else {
          b += house(x, k[0], k[1], k[3], k[2])
          x += k[0] + 12 + R() * 8
        }
        i++
      }
      b += cap(Math.max(0, x0 - 40), w, h, 12, R) + path(`M0 ${h}V${h - 2}H${x0}V${h}z`, SN, 'opacity=".5"')
      const sx = w - 26
      b +=
        circ(sx, gy - 2, 8, SN) +
        circ(sx, gy - 13, 5.6, SN) +
        circ(sx - 2, gy - 14.5, 0.8, '#222') +
        circ(sx + 2, gy - 14.5, 0.8, '#222') +
        path(`M${sx} ${gy - 13}l6 1-6 1z`, '#ff9a3a') +
        rect(sx - 5, gy - 10, 10, 2.4, RD) +
        rect(sx + 1.5, gy - 9, 2.4, 6, RD) +
        rect(sx - 5, gy - 19, 10, 1.6, '#222') +
        rect(sx - 3.2, gy - 25, 6.4, 6.5, '#222')
      o.status =
        sn(L.status, 0.75) +
        svg(
          w,
          h,
          b,
          lg('xmb', [
            [0, '#7d0b1c', 0.04],
            [1, '#2e0610', 0.06],
          ]) + defs,
        ) +
        `<i style="inset:0;animation:xm-c 11s ease-in-out infinite ${run};will-change:opacity">${svg(w, h, win)}</i>` +
        svg(w, h, cap(0, w, 0, 3.5, R, 1), defs)
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        R = rng(39)
      let b = ''
      const side = (x: number, ww: number) => {
        b += fir(x + ww * 0.35, h - 5, Math.min(2.1, ww / 30)) + fir(x + ww * 0.78, h - 3, Math.min(1.4, ww / 42))
      }
      if (S.l > 18) side(0, S.l)
      if (S.r > 18) side(w - S.r, S.r)
      if (S.b > 3) b += cap(0, w, h, Math.min(7, Math.max(3, S.b - 1)), R)
      else b += cap(0, w, h, 2, R)
      if (S.b > 24) b += icicles(v.x + 6, v.x + v.w - 8, v.y + v.h, Math.min(14, S.b - 2), R)
      if (S.t > 3) b += cap(v.x - 1, v.x + v.w + 1, v.y + 0.5, Math.min(12, S.t - 1), R)

      o.stage =
        `<i style="inset:0;background:linear-gradient(rgb(125 11 28/.05),rgb(46 6 16/.08))"></i>` +
        sn(L.stage, 1) +
        svg(w, h, b, defs)
    }
    return o
  },
}
