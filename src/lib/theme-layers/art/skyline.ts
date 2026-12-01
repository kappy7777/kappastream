import type { ArtOut, ArtTheme } from './types'
import { rng, f1, svg, lg, rep, rect, circ, path, strips } from './kit'
export const theme: ArtTheme = {
  keep: false,
  css: `@keyframes ns-a{0%,100%{opacity:1}50%{opacity:.25}}@keyframes ns-b{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes ns-hum{0%,100%{opacity:.82}50%{opacity:1}}
@keyframes ns-beam{0%,100%{transform:rotate(-16deg)}50%{transform:rotate(20deg)}}
@keyframes ns-win{0%,30%{opacity:0}38%,80%{opacity:1}88%,100%{opacity:0}}
@keyframes ns-tw{0%,44%{opacity:1}50%,86%{opacity:.08}92%,100%{opacity:1}}
@keyframes ns-rip{0%,100%{transform:translateX(-5px) scaleX(1)}50%{transform:translateX(5px) scaleX(1.02)}}`,
  draw(L) {
    const o: ArtOut = {},
      R = rng(9),
      lo = L.play === 'live' ? 1 : 0.35,
      P = '#d65cff',
      C = '#5ad8ff',
      K = '#ff5ca8',
      Y = '#ffd98a'
    const tube = (d: string, c: string, w = 1.8) =>
      `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w * 5.5}" stroke-opacity=".10" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w * 2.6}" stroke-opacity=".32" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="${f1(w * 0.4)}" stroke-linecap="round" stroke-linejoin="round"/>`
    const skyline = (w: number, base: number, hh: number, seed: number, op: number, into?: string[]) => {
      const r = rng(seed)
      let d = `M0 ${base}`,
        x = 0,
        win = ''
      while (x < w) {
        const bw = 18 + r() * 40,
          bh = hh * (0.3 + r() * 0.7)
        d += `V${f1(base - bh)}h${f1(bw * 0.4)}${r() < 0.3 ? `v${f1(-hh * 0.1)}h2v${f1(hh * 0.1)}` : ''}H${f1(x + bw)}`
        for (let yy = base - bh + 4; yy < base - 4; yy += 6)
          for (let xx = x + 3; xx < x + bw - 4; xx += 5.5)
            if (r() < (into ? 0.4 : 0.26)) {
              const q = rect(xx, yy, 2.3, 2.8, [Y, P, C][(r() * 3) | 0], `opacity="${f1(0.45 + r() * 0.5)}"`)
              if (into) into[(r() * 4) | 0] += q
              else win += q
            }
        x += bw
      }
      return path(d + `V${base}z`, '#120419', `opacity="${op}"`) + win
    }
    o.back = ``
    {
      const { w, h } = L.title
      let b =
        rect(0, 0, w, h, 'url(#nst)') +
        rep(50, () => circ(R() * w, R() * (h - 10), 0.4 + R() * 0.5, '#f4e7f8', `opacity="${f1(0.15 + R() * 0.45)}"`))
      const tw = ['', '', '', '']
      b += skyline(w, h - 3, 24, 4, 0.95, tw)
      o.title =
        svg(
          w,
          h,
          b,
          lg('nst', [
            [0, '#14051c', 0.15],
            [1, '#4e1678', 0.3],
          ]),
        ) +
        tw
          .map(
            (t, i) =>
              `<i style="inset:0;animation:ns-tw ${23 + i * 8}s linear ${-i * 11}s infinite ${L.play === 'live' ? 'running' : 'paused'};will-change:opacity">${svg(w, h, t)}</i>`,
          )
          .join('') +
        `<i style="inset:0;opacity:${lo}">${svg(w, h, tube(`M0 ${h - 2}H${w}`, P, 1.6))}</i>`
    }
    // the city along the bottom of a bar: three depths, small windows in sets that switch, roof tubes, lamps on masts
    const city = (w: number, h: number, hh: number, seed: number, dim: number) => {
      const layer = (
        sd: number,
        top: number,
        c: string | undefined,
        op: number,
        win: { s: string }[] | null,
        sp: number,
      ) => {
        const r = rng(sd)
        let d = `M-2 ${h}`,
          x = -4,
          mast = ''
        const tb = ['', '']
        while (x < w + 4) {
          const bw = 12 + r() * 22,
            bh = hh * top * (0.35 + r() * 0.65),
            y = h - bh,
            st = r()
          d += `V${f1(y)}`
          if (st < 0.3) d += `h${f1(bw * 0.28)}v${f1(-hh * 0.06)}h${f1(bw * 0.44)}v${f1(hh * 0.06)}H${f1(x + bw)}`
          else if (st < 0.42) {
            d += `h${f1(bw * 0.46)}v${f1(-hh * 0.13)}h1.600v${f1(hh * 0.13)}H${f1(x + bw)}`
            mast +=
              circ(x + bw * 0.46 + 0.8, y - hh * 0.13, 1.3, K) +
              circ(x + bw * 0.46 + 0.8, y - hh * 0.13, 5, K, 'opacity=".22"')
          } else d += `H${f1(x + bw)}`
          if (win) {
            for (let yy = y + 5; yy < h - 3; yy += 6)
              for (let xx = x + 3; xx < x + bw - 4; xx += 5)
                if (r() < sp)
                  win[(r() * win.length) | 0].s += rect(
                    xx,
                    yy,
                    2.1,
                    3,
                    [Y, '#ffe9c0', P, C, K][(r() * r() * 5) | 0],
                    `opacity="${f1(0.5 + r() * 0.5)}"`,
                  )
            if (r() < 0.3)
              tb[r() < 0.5 ? 0 : 1] += tube(`M${f1(x + 2)} ${f1(y - 1)}H${f1(x + bw - 2)}`, [C, K, P][(r() * 3) | 0], 1)
          }
          x += bw + (r() < 0.3 ? 2 : 0)
        }
        return { g: path(d + `V${h}z`, c, `opacity="${op}"`), tb, mast }
      }
      const far = layer(seed, 1, '#4a1a68', 0.55, null, 0),
        W2 = Array.from({ length: 3 }, () => ({ s: '' })),
        mid = layer(seed + 3, 0.74, '#26093a', 0.9, W2, 0.2),
        W1 = Array.from({ length: 4 }, () => ({ s: '' })),
        near = layer(seed + 7, 0.46, '#0f0417', 1, W1, 0.34)
      const sw = (g: { s: string }[], T0: number) =>
        g
          .map(
            (q: { s: string }, i: number) =>
              `<i style="inset:0;animation:ns-tw ${T0 + i * 9}s linear ${-i * 13}s infinite ${L.play === 'live' ? 'running' : 'paused'};will-change:opacity">${svg(w, h, q.s)}</i>`,
          )
          .join('')
      return `<i style="inset:0;opacity:${f1(dim * lo * 100) / 100}"><i style="left:0;top:${f1(h - hh * 1.35)}px;width:${w}px;height:${f1(hh * 1.35)}px;right:auto;bottom:auto;background:linear-gradient(transparent,rgb(214 92 255/.18) 55%,rgb(255 92 168/.30))"></i>${svg(w, h, far.g + mid.g)}${sw(W2, 27)}${svg(w, h, near.g)}${sw(W1, 31)}<i style="inset:0;animation:ns-hum 13s ease-in-out infinite;will-change:opacity">${svg(w, h, mid.tb[0] + near.tb[0] + mid.mast + near.mast)}</i><i style="inset:0;animation:ns-hum 13s ease-in-out -6.5s infinite;will-change:opacity">${svg(w, h, mid.tb[1] + near.tb[1])}</i></i>`
    }
    const beams = (w: number, h: number, y: number, list: number[][], op: number) =>
      `<i style="inset:0;opacity:${f1(op * lo * 100) / 100}">${list.map(([x, T, dl]) => `<i style="left:${f1(x - w * 0.45)}px;top:${f1(y - h * 0.9)}px;width:${f1(w * 0.9)}px;height:${f1(h * 0.9)}px;right:auto;bottom:auto;transform-origin:50% 100%;animation:ns-beam ${T}s ease-in-out ${dl}s infinite;will-change:transform;background:conic-gradient(from -9deg at 50% 100%,transparent 0deg,rgb(240 179 255/.5) 7deg 11deg,transparent 18deg);-webkit-mask:linear-gradient(transparent 5%,#000 100%);mask:linear-gradient(transparent 5%,#000 100%)"></i>`).join('')}</i>`
    const starsN = (w: number, h: number, n: number, sd: number) => {
      const r = rng(sd)
      return svg(
        w,
        h,
        rep(n, () => circ(r() * w, r() * r() * h, 0.4 + r() * 0.5, '#f4e7f8', `opacity="${f1(0.15 + r() * 0.5)}"`)),
      )
    }
    if (L.side) {
      const { w, h, rows, head, icons, inner } = L.side,
        hh = icons ? Math.min(230, h * 0.36) : Math.min(250, h * 0.4)
      o.side =
        starsN(w, h * 0.62, icons ? 26 : 80, 19) +
        beams(
          w,
          h,
          h - hh * 0.5,
          icons
            ? [[w * 0.5, 31, -4]]
            : [
                [w * 0.3, 29, -3],
                [w * 0.72, 37, -17],
              ],
          0.5,
        ) +
        city(w, h, hh, 41, 1) +
        svg(w, h, rect(0, head - 1, w, 1, P, 'opacity=".35"'))
      // names stand in front of the roofs: a soft shade behind the list keeps them readable
      let b = '',
        e = ''
      rows.forEach((r) => {
        const y = r.y + r.h
        b += rect(icons ? 8 : 10, y - 1, w - (icons ? 16 : 20), 0.8, P, `opacity="${r.live ? 0.35 : 0.16}"`)
        const yy = r.y + 6,
          q = r.h - 13
        if (r.live && !r.active) b += tube(`M${w - 3.5} ${f1(yy)}V${f1(yy + q)}`, C, 1.6)
        if (r.active) {
          const d = `M4 ${f1(r.y + 2)}H${w - 5}q2.500 0 2.500 2.500V${f1(y - 4)}q0 2.500-2.500 2.500H4`
          e = `<i style="left:0;top:0;width:${w}px;height:${inner}px;opacity:${lo}"><i style="inset:0;animation:ns-a 16s ease-in-out infinite;will-change:opacity">${svg(w, inner, tube(d, P, 1.5))}</i><i style="inset:0;animation:ns-b 16s ease-in-out infinite;will-change:opacity">${svg(w, inner, tube(d, C, 1.5))}</i></i>`
        }
      })
      o.rows =
        `<i style="left:0;top:${f1(Math.max(0, L.side.end - hh * 0.75))}px;width:${w}px;height:${f1(Math.min(L.side.end, hh * 0.75) + 6)}px;background:linear-gradient(transparent,rgb(11 3 13/.5) 30% 60%,transparent)"></i>` +
        svg(w, inner, b) +
        e
    }
    if (L.chat) {
      const { w, h } = L.chat,
        hh = Math.min(170, h * 0.28)
      o.chat =
        starsN(w, h * 0.6, 70, 29) +
        beams(w, h, h - hh * 0.5, [[w * 0.5, 33, -9]], 0.34) +
        city(w, h, hh, 57, 0.5) +
        `<i style="inset:0;opacity:${lo}">${svg(
          w,
          h,
          rep(h / 74, (i) => tube(`M3.500 ${i * 74 + 10}v54`, i % 2 ? C : P, 1.7)),
        )}</i>`
    }
    if (L.status) {
      const { w, h, free, low } = L.status
      let m = ''
      ;(
        [
          [0.05, P, 26],
          [0.2, K, 14],
          [0.34, C, 20],
          [0.52, Y, 10],
          [0.66, P, 30],
          [0.84, C, 16],
          [0.95, K, 12],
        ] as [number, string, number][]
      ).forEach(([t, c, wd]) => {
        const x = free - 20 + (w - free + 20) * t
        m += [1.8, 1.2, 0.7]
          .map((k) =>
            rect(
              x + (wd * (1 - k)) / 2,
              low + 1,
              wd * k,
              h - low - 5,
              `url(#nsm${c.slice(1)})`,
              `rx="${f1((wd * k) / 2)}" opacity=".4"`,
            ),
          )
          .join('')
        for (let y = low + 5; y < h - 4; y += 7 + R() * 5)
          m += rect(
            x - 4 + R() * 6,
            y,
            wd * (0.6 + R() * 0.8),
            2 + R() * 2,
            c,
            `opacity="${f1(0.1 + R() * 0.3)}" rx="1.5"`,
          )
      })
      o.status =
        svg(
          w,
          h,
          rect(0, 0, w, h, 'url(#nsw)'),
          lg('nsw', [
            [0, P, 0.1],
            [0.4, P, 0],
          ]),
        ) +
        `<i style="inset:0;opacity:${f1(lo * 0.7)};animation:ns-rip 13s ease-in-out infinite;will-change:transform">${svg(
          w,
          h,
          m,
          [P, K, C, Y]
            .map((c) =>
              lg('nsm' + c.slice(1), [
                [0, c, 0.34],
                [0.5, c, 0.12],
                [1, c, 0],
              ]),
            )
            .join(''),
        )}</i>` +
        `<i style="inset:0;opacity:${lo}">${svg(w, h, tube(`M0 2H${w}`, P, 1.6))}</i>`
    }
    {
      const { w, h, v } = L.stage,
        top = v.y,
        bot = h - v.y - v.h
      let e = ''
      if (top > 16)
        e += `<i style="left:0;top:0;width:${w}px;height:${top}px;overflow:hidden">${[
          [0.22, 0, 19],
          [0.74, -7, 23],
        ]
          .map(
            ([t, dl, d]) =>
              `<i style="left:${f1(w * t - 110)}px;top:${f1(-top * 0.9)}px;width:220px;height:${f1(top * 2.7)}px;right:auto;bottom:auto;transform-origin:50% 100%;animation:ns-beam ${d}s ease-in-out ${dl}s infinite;will-change:transform;background:conic-gradient(from -14deg at 50% 100%,transparent 0deg,rgb(240 179 255/.20) 10deg 18deg,transparent 28deg)"></i>`,
          )
          .join('')}</i>`
      let b =
        rect(0, 0, w, top, 'url(#nsk)') +
        rep(50, () => circ(R() * w, R() * top, 0.4 + R() * 0.6, '#f4e7f8', `opacity="${f1(0.2 + R() * 0.5)}"`))
      const y = v.y + v.h
      if (bot > 0) b += rect(0, y, w, bot, 'url(#nsk2)')
      if (bot > 14)
        b +=
          skyline(w, h, bot * 0.92, 12, 0.55).replace(/opacity="[^"]*"/g, 'opacity=".35"') +
          skyline(w, h, bot * 0.7, 21, 1)
      const S = strips(L),
        twr = (x: number, q: number, sd: number) => {
          const r = rng(sd)
          let t = ''
          const ws = [0.46, 0.34, 0.42]
          let xx = 0
          ws.forEach((f, i) => {
            const bw = q * f,
              hh = h * (0.34 + r() * 0.5)
            t +=
              rect(x + xx, h - hh, bw, hh, ['#1b0926', '#12051a', '#180722'][i]) +
              rect(x + xx, h - hh, bw, 1, P, 'opacity=".5"')
            for (let yy = h - hh + 8; yy < h - 8; yy += 9)
              for (let k = x + xx + 3; k < x + xx + bw - 4; k += 6.5)
                if (r() < 0.3) t += rect(k, yy, 3, 4, [Y, P, C][(r() * 3) | 0], `opacity="${f1(0.3 + r() * 0.5)}"`)
            xx += bw * 0.84
          })
          const sx = x + q * 0.5,
            sy = h * (0.2 + r() * 0.06)
          b += t
          const nn =
            tube(`M${f1(sx - 9)} ${f1(sy)}h18v${f1(h * 0.17)}h-18z`, K, 1.5) +
            tube(`M${f1(sx)} ${f1(sy + 10)}v${f1(h * 0.17 - 20)}`, C, 1.6) +
            rep(3, (i) => tube(`M${f1(sx - 5)} ${f1(sy + 18 + (i * (h * 0.17 - 30)) / 2)}h10`, Y, 1.4))
          e += `<i style="inset:0;opacity:${lo}"><i style="inset:0;animation:ns-hum 12s ease-in-out infinite;will-change:opacity">${svg(w, h, nn)}</i></i>`
        }
      if (S.l > 26) twr(0, S.l, 31)
      if (S.r > 26) twr(w - S.r, S.r, 37)
      o.stage =
        svg(
          w,
          h,
          b,
          lg('nsk', [
            [0, '#1a0828'],
            [1, '#33104a'],
          ]) +
            lg('nsk2', [
              [0, '#2a0c3a'],
              [1, '#8a2ab8'],
            ]),
        ) + e
    }
    return o
  },
}
