import type { ArtOut, ArtTheme, Rng } from './types'
import { rng, f1, svg, lg, rg, rect, path, strips } from './kit'
export const theme: ArtTheme = {
  rise: (q) => (q.live || q.act ? 3 : 0),
  keep: false,
  foot: true,
  css: `@keyframes ml-rise{0%{transform:translateY(0) scale(1,1)}20%{transform:translateY(calc(var(--d)*-.16)) scale(.94,1.1)}50%{transform:translateY(calc(var(--d)*-.5)) scale(1.06,.95)}80%{transform:translateY(calc(var(--d)*-.84)) scale(.95,1.08)}100%{transform:translateY(calc(var(--d)*-1)) scale(1,1)}}@keyframes ml-hang{0%,100%{transform:scaleY(.82)}50%{transform:scaleY(1.06)}}@keyframes ml-hang2{0%,100%{transform:scaleY(1.04)}50%{transform:scaleY(.84)}}@keyframes ml-glow{0%,100%{opacity:.7}50%{opacity:1}}@keyframes ml-pool{0%,100%{transform:translateX(-10px)}50%{transform:translateX(10px)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      lo = L.play === 'live' ? 1 : 0.6,
      A = '#ff6a3d',
      P = '#d0306a'
    const dz =
      lg('mlz', [
        [0, '#ffb07a'],
        [0.4, A],
        [1, '#b81f5c'],
      ]) +
      lg('mly', [
        [0, '#b81f5c'],
        [0.6, A],
        [1, '#ffb07a'],
      ]) +
      rg(
        'mlb',
        [
          [0, '#ffd0a8'],
          [0.35, '#ff8a55'],
          [0.75, '#e8405a'],
          [1, '#a81858'],
        ],
        'cx=".38" cy=".3" r=".8"',
      )
    const bl = (x: number, y: number, r: number, k = 1) => {
      const a = r * k
      return `<path d="M${f1(x)} ${f1(y - a)}C${f1(x + r * 0.62)} ${f1(y - a)} ${f1(x + r * 1.02)} ${f1(y - a * 0.5)} ${f1(x + r)} ${f1(y + a * 0.05)}C${f1(x + r * 0.98)} ${f1(y + a * 0.62)} ${f1(x + r * 0.5)} ${f1(y + a)} ${f1(x - r * 0.06)} ${f1(y + a)}C${f1(x - r * 0.62)} ${f1(y + a * 0.98)} ${f1(x - r * 1.02)} ${f1(y + a * 0.5)} ${f1(x - r)} ${f1(y - a * 0.04)}C${f1(x - r * 0.96)} ${f1(y - a * 0.6)} ${f1(x - r * 0.55)} ${f1(y - a)} ${f1(x)} ${f1(y - a)}z" fill="url(#mlb)"/>`
    }
    const blob = (x: number, r: number, hh: number, T: number, dl: number, k = 1.1) => {
      const s = r * 2.4
      return `<i style="left:${f1(x - s / 2)}px;top:${f1(hh + 4)}px;width:${f1(s)}px;height:${f1(s * k)}px;right:auto;bottom:auto;--d:${f1(hh + s * k + 8)}px;animation:ml-rise ${T}s linear ${dl}s infinite ${run};will-change:transform">${svg(s, s * k, bl(s / 2, (s * k) / 2, r, k), dz)}</i>`
    }
    const blobs = (x0: number, x1: number, hh: number, list: number[][], seed: number) => {
      const r = rng(seed)
      return list.map(([t, s, T]: number[]) => blob(x0 + (x1 - x0) * t, s, hh, T, -r() * T, 1 + r() * 0.35)).join('')
    }
    // a drop of wax hanging from y
    const hang = (x: number, y: number, r: number, l: number, up?: number) => {
      const q = up ? -1 : 1
      return `M${f1(x - r * 2.4)} ${f1(y)}C${f1(x - r * 0.9)} ${f1(y)} ${f1(x - r * 0.55)} ${f1(y + q * l * 0.22)} ${f1(x - r * 0.6)} ${f1(y + q * l * 0.45)}C${f1(x - r * 0.62)} ${f1(y + q * l * 0.6)} ${f1(x - r)} ${f1(y + q * (l - r * 1.4))} ${f1(x - r)} ${f1(y + q * (l - r))}A${f1(r)} ${f1(r)} 0 0 ${up ? 1 : 0} ${f1(x + r)} ${f1(y + q * (l - r))}C${f1(x + r)} ${f1(y + q * (l - r * 1.4))} ${f1(x + r * 0.62)} ${f1(y + q * l * 0.6)} ${f1(x + r * 0.6)} ${f1(y + q * l * 0.45)}C${f1(x + r * 0.55)} ${f1(y + q * l * 0.22)} ${f1(x + r * 0.9)} ${f1(y)} ${f1(x + r * 2.4)} ${f1(y)}z`
    }
    const film = (x0: number, x1: number, y: number, hh: number, q: number, r: Rng) => {
      let d = `M${f1(x0)} ${f1(y)}V${f1(y + q * hh * 0.6)}`,
        x = x0
      while (x < x1 - 1) {
        const s = Math.min(x1 - x, 26 + r() * 44),
          k = hh * (0.4 + r() * 0.8)
        d += `c${f1(s * 0.3)} ${f1(q * (k - hh * 0.3))} ${f1(s * 0.7)} ${f1(q * (k - hh * 0.3))} ${f1(s)} 0`
        x += s
      }
      return d + `V${f1(y)}z`
    }
    const drops = (
      list: number[][],
      y: number,
      w: number,
      h: number,
      fill: string | undefined,
      anim: string,
      up?: number,
    ) =>
      `<i style="inset:0;transform-origin:50% ${up ? 100 : 0}%;animation:${anim} infinite ${run};will-change:transform">${svg(w, h, list.map(([x, r, l]) => path(hang(x, y, r, l, up), fill) + `<ellipse cx="${f1(x - r * 0.3)}" cy="${f1(y + (up ? -1 : 1) * (l - r * 1.2))}" rx="${f1(r * 0.22)}" ry="${f1(r * 0.42)}" fill="#fff" opacity=".35"/>`).join(''), dz)}</i>`
    o.back = ``
    {
      const { w, h } = L.title,
        R = rng(6)
      const a: number[][] = [],
        c: number[][] = []
      L.title.gaps.forEach(([x0, x1]) => {
        let x = x0 + 14
        while (x < x1 - 12) {
          const r = 4 + R() * 4.5,
            l = 14 + R() * 17
          ;(R() < 0.5 ? a : c).push([x, r, l])
          x += 26 + R() * 30
        }
      })
      let sm = ''
      for (let x = 10; x < w; x += 30 + R() * 36)
        if (!L.title.gaps.some(([p, q]) => x > p - 10 && x < q + 10))
          sm += path(hang(x, 0, 1.8 + R() * 1.4, 5 + R() * 4), 'url(#mlz2)')
      o.title =
        svg(
          w,
          h,
          rect(0, 0, w, h, 'url(#mlt)'),
          lg('mlt', [
            [0, P, 0.06],
            [1, '#22051a', 0.06],
          ]),
        ) +
        drops(a, 2, w, h, 'url(#mlz2)'.replace('2', ''), 'ml-hang 23s ease-in-out') +
        drops(c, 2, w, h, 'url(#mlz)', 'ml-hang2 29s ease-in-out') +
        svg(
          w,
          h,
          path(film(0, w, 0, 3.4, 1, R), '#ff8f5a') + sm,
          lg('mlz2', [
            [0, '#ffb07a'],
            [1, A],
          ]),
        ) +
        svg(
          w,
          h,
          path(film(0, w, h, 2.4, -1, R), 'url(#mle)'),
          lg('mle', [
            [0, A],
            [1, P],
          ]),
        )
    }
    if (L.side) {
      const { w, h, rows, head, icons, tail, inner } = L.side,
        R = rng(12)
      o.side =
        `<i style="inset:0;background:linear-gradient(rgb(208 48 106/.02),rgb(255 106 61/.06))"></i><i style="inset:0;opacity:${icons ? 0.5 : 0.24}">${blobs(
          0,
          w,
          h,
          icons
            ? [
                [0.2, 10, 96],
                [0.8, 14, 118],
                [0.5, 8, 84],
              ]
            : [
                [0.14, 24, 128],
                [0.82, 30, 152],
                [0.5, 18, 108],
                [0.3, 13, 92],
                [0.68, 11, 84],
              ],
          4,
        )}</i>` + svg(w, h, rect(0, 0, w, head, '#1c0612', 'opacity=".3"'))
      let b = '',
        e = ''
      rows.forEach((r) => {
        const y = r.edge
        if (r.active) {
          b += rect(0, r.y, w, r.h, 'url(#mla)') + path(film(0, w, y - 1, 4.5, -1, R), 'url(#mlz)')
          const ds = icons
            ? [
                [12, 2.2, 7],
                [40, 3, 10],
              ]
            : [
                [30, 2.4, 8],
                [w * 0.46, 3, 11],
                [w * 0.8, 2.4, 9],
                [w - 10, 3.4, 13],
              ]
          b += ds.map(([x, q, l]) => path(hang(x, y - 2, q, l), 'url(#mlh)')).join('')
        } else if (r.live) {
          b +=
            path(film(icons ? 4 : 8, w - 4, y - 1, 3.2, -1, R), 'url(#mle2)') +
            bl(w - 9, y - 5, 4.2, 0.85) +
            (icons ? '' : bl(w - 20, y - 3, 2.2, 0.8))
        } else {
          b += path(
            `M${icons ? 10 : 52} ${y - 2}H${w - 12}`,
            'none',
            `stroke="${A}" stroke-width="1.6" stroke-linecap="round" opacity=".2"`,
          )
        }
      })
      if (tail > 46) {
        const ph = Math.min(tail * 0.36, 40)
        e = `<i style="left:0;top:${f1(inner - tail * 0.9)}px;width:${w}px;height:${f1(tail * 0.9)}px;right:auto;bottom:auto;background:radial-gradient(ellipse 90% 70% at 50% 100%,rgb(255 106 61/.5),transparent 75%);animation:ml-glow 12s ease-in-out infinite ${run};will-change:opacity"></i>`
        const wave = (k: number, q: number, f: string | undefined) =>
          `<i style="left:-14px;top:${f1(inner - ph * 1.7)}px;width:${w + 28}px;height:${f1(ph * 1.7)}px;right:auto;bottom:auto;animation:ml-pool ${k}s ease-in-out infinite ${run};will-change:transform">${svg(w + 28, ph * 1.7, path(film(0, w + 28, ph * 1.7, ph * q, -1, rng(k)), f), dz)}</i>`
        e +=
          wave(31, 1.1, '#a81858') +
          (icons
            ? ''
            : `<i style="left:0;top:0;width:${w}px;height:${inner}px;">${svg(w, inner, path(hang(w * 0.3, inner - ph * 0.6, 8, Math.min(tail * 0.62, 66), 1), 'url(#mly)') + path(hang(w * 0.74, inner - ph * 0.5, 11, Math.min(tail * 0.46, 50), 1), 'url(#mly)') + bl(w * 0.56, inner - tail * 0.6, 13, 1.1) + bl(w * 0.15, inner - tail * 0.5, 7, 1), dz)}</i>`) +
          (icons
            ? `<i style="left:0;top:0;width:${w}px;height:${inner}px">${svg(w, inner, bl(w * 0.36, inner - tail * 0.42, 9, 1.2) + bl(w * 0.68, inner - tail * 0.62, 6, 1.1) + path(hang(w * 0.55, inner - ph * 0.5, 7, Math.min(54, tail * 0.3), 1), 'url(#mly)'), dz)}</i>`
            : '') +
          wave(23, 0.8, 'url(#mly)')
      }
      o.rows =
        e +
        svg(
          w,
          inner,
          b,
          dz +
            lg(
              'mla',
              [
                [0, A, 0.16],
                [1, P, 0.06],
              ],
              'x',
            ) +
            lg('mle2', [
              [0, A],
              [1, P],
            ]) +
            `<linearGradient id="mlh" x2="0" y2="1"><stop offset="0" stop-color="#ffb07a"/><stop offset="1" stop-color="#e8405a"/></linearGradient>`,
        )
    }
    if (L.chat) {
      const { w, h } = L.chat,
        R = rng(19)
      o.chat =
        `<i style="inset:0;background:linear-gradient(rgb(208 48 106/.02),rgb(255 106 61/.05))"></i><i style="inset:0;opacity:.17">${blobs(
          0,
          w,
          h,
          [
            [0.24, 22, 150],
            [0.72, 30, 176],
            [0.5, 15, 118],
          ],
          9,
        )}</i><i style="left:${w - 9}px;top:0;width:9px;height:${h}px;overflow:hidden">${blobs(
          0,
          9,
          h,
          [
            [0.6, 4.4, 82],
            [0.5, 3.4, 70],
            [0.7, 5, 96],
            [0.4, 3, 64],
            [0.6, 4, 88],
          ],
          14,
        )}</i><i style="left:0;top:0;width:9px;height:${h}px;overflow:hidden">${blobs(
          0,
          9,
          h,
          [
            [0.4, 3.8, 90],
            [0.5, 3, 72],
            [0.4, 4.4, 104],
          ],
          17,
        )}</i>` +
        svg(
          w,
          h,
          path(film(0, w, h, 6, -1, R), 'url(#mly)') + path(film(0, w, 0, 2.5, 1, R), '#ffab78', 'opacity=".7"'),
          dz,
        )
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        R = rng(29)
      const x0 = free + 16,
        x1 = w - 22,
        cy = low + (h - low) * 0.42
      let d = `M${f1(x0)} ${f1(cy)}`
      const n = Math.max(4, Math.floor((x1 - x0) / 26)),
        q = (x1 - x0) / n
      for (let i = 0; i < n; i++)
        d += `c${f1(q * 0.1)} ${i % 2 ? 16 : -16} ${f1(q * 0.9)} ${i % 2 ? 16 : -16} ${f1(q)} 0`
      const coil =
        path(d, 'none', 'stroke="#ff6a3d" stroke-width="13" stroke-opacity=".13" stroke-linecap="round"') +
        path(d, 'none', 'stroke="#ff8a4d" stroke-width="5.500" stroke-linecap="round"') +
        path(d, 'none', 'stroke="#ffe0b8" stroke-width="1.800" stroke-linecap="round" opacity=".9"')
      o.status =
        `<i style="inset:0;background:linear-gradient(rgb(255 106 61/.02),rgb(255 106 61/.09))"></i>` +
        `<i style="inset:0;opacity:${lo}">${svg(w, h, path(d, 'none', 'stroke="#5a1228" stroke-width="5.500" stroke-linecap="round"') + rect(x0 - 9, cy - 6, 9, 12, '#4a1424', 'rx="2"') + rect(x1, cy - 6, 9, 12, '#4a1424', 'rx="2"'))}<i style="inset:0;animation:ml-glow 10s ease-in-out infinite ${run};will-change:opacity">${svg(w, h, coil)}</i></i>` +
        `<i style="left:-14px;top:0;width:${w + 28}px;height:${h}px;right:auto;bottom:auto;animation:ml-pool 27s ease-in-out infinite ${run};will-change:transform">${svg(w + 28, h, path(film(x0, w + 28, h, 11, -1, R), 'url(#mly)'), dz)}</i>` +
        svg(
          w,
          h,
          path(film(0, w, h, 4, -1, R), 'url(#mly)') +
            bl(x0 + (x1 - x0) * 0.22, h - 13, 4, 1) +
            bl(x0 + (x1 - x0) * 0.63, h - 15, 5.5, 1) +
            bl(x0 + (x1 - x0) * 0.86, h - 12, 3.4, 1),
          dz,
        )
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        R = rng(37)
      let b = '',
        e = ''
      const col = (x: number, q: number, sd: number) => {
        e += `<i style="left:${f1(x)}px;top:0;width:${f1(q)}px;height:${h}px;overflow:hidden">${blobs(
          0,
          q,
          h,
          [
            [0.4, q * 0.2, 92],
            [0.66, q * 0.14, 74],
            [0.28, q * 0.12, 84],
            [0.6, q * 0.24, 112],
            [0.5, q * 0.09, 62],
          ],
          sd,
        )}</i>`
        b +=
          path(film(x, x + q, h, Math.min(22, q * 0.4), -1, R), 'url(#mly)') +
          path(film(x, x + q, 0, Math.min(10, q * 0.2), 1, R), 'url(#mlz)') +
          path(hang(x + q * 0.35, 0, q * 0.08, q * 0.5), 'url(#mlz)') +
          path(hang(x + q * 0.7, h, q * 0.1, q * 0.62, 1), 'url(#mly)')
      }
      if (S.l > 18) col(0, S.l, 41)
      if (S.r > 18) col(w - S.r, S.r, 43)
      if (S.t > 3) {
        b += path(film(v.x - 2, v.x + v.w + 2, v.y + 0.5, Math.min(2.6, S.t * 0.3), -1, R), 'url(#mly)')
        if (S.t > 10)
          for (let x = 50; x < w - 30; x += 120 + R() * 120)
            b += path(hang(x, 0, 2.4 + R() * 1.4, Math.min(S.t - 4, 7 + R() * 6)), 'url(#mlz)')
      }
      if (S.b > 3) {
        b += path(film(0, w, h, Math.min(3.4, S.b * 0.3), -1, R), 'url(#mly)')
        if (S.b > 10)
          for (let x = 70; x < w - 30; x += 130 + R() * 130)
            b += path(hang(x, h - 1, 2.4 + R() * 1.6, Math.min(S.b - 3, 7 + R() * 6), 1), 'url(#mly)')
      }
      o.stage =
        `<i style="inset:0;background:linear-gradient(rgb(44 8 22/.14),rgb(90 18 40/.2))"></i>` + e + svg(w, h, b, dz)
    }
    return o
  },
}
