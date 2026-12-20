import type { ArtOut, ArtTheme } from './types'
import { rng, f1, svg, part, box, lg, rep, rect, line, strips } from './kit'
export const theme: ArtTheme = {
  keep: false,
  css: `@keyframes pe-a{0%,100%{transform:scaleY(.42)}17%{transform:scaleY(.8)}36%{transform:scaleY(.5)}58%{transform:scaleY(.96)}79%{transform:scaleY(.6)}}
@keyframes pe-b{0%,100%{transform:scaleY(.66)}22%{transform:scaleY(.4)}44%{transform:scaleY(.88)}63%{transform:scaleY(.52)}84%{transform:scaleY(.78)}}
@keyframes pe-c{0%,100%{transform:scaleY(.5)}28%{transform:scaleY(.92)}51%{transform:scaleY(.44)}72%{transform:scaleY(.74)}}
@keyframes pe-ha{0%,100%{transform:scaleX(.42)}17%{transform:scaleX(.8)}36%{transform:scaleX(.5)}58%{transform:scaleX(.96)}79%{transform:scaleX(.6)}}@keyframes pe-hb{0%,100%{transform:scaleX(.66)}22%{transform:scaleX(.4)}44%{transform:scaleX(.88)}63%{transform:scaleX(.52)}84%{transform:scaleX(.78)}}@keyframes pe-hc{0%,100%{transform:scaleX(.5)}28%{transform:scaleX(.92)}51%{transform:scaleX(.44)}72%{transform:scaleX(.74)}}
@keyframes pe-flow{to{transform:translateX(-240px)}}@keyframes pe-x{0%,100%{transform:scaleX(.82)}30%{transform:scaleX(1)}55%{transform:scaleX(.74)}80%{transform:scaleX(.95)}}
@keyframes pe-nd0{0%,100%{transform:rotate(-30deg)}24%{transform:rotate(-6deg)}46%{transform:rotate(-20deg)}70%{transform:rotate(14deg)}86%{transform:rotate(-12deg)}}@keyframes pe-nd1{0%,100%{transform:rotate(-14deg)}30%{transform:rotate(12deg)}52%{transform:rotate(-24deg)}76%{transform:rotate(4deg)}}
@keyframes pe-fade{0%,100%{transform:translateY(-9px)}50%{transform:translateY(11px)}}@keyframes pe-knob{0%,100%{transform:rotate(-60deg)}50%{transform:rotate(50deg)}}`,
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      M = '#ff3d9a',
      V = '#b06bff',
      C = '#18d8f0'
    o.back = ``
    const wave = (w: number, h: number, mid: number, amp: number, k: number) => {
      let d = `M0 ${mid}`
      for (let x = 0; x <= w; x += 4) {
        const a =
          Math.sin((x / 240) * Math.PI * 2) * 0.5 +
          Math.sin((x / 240) * Math.PI * 6 + k) * 0.32 +
          Math.sin((x / 240) * Math.PI * 14 + k * 2) * 0.18
        d += `L${x} ${f1(mid + a * amp)}`
      }
      return d
    }
    {
      const { w, h } = L.title
      o.title =
        svg(
          w,
          h,
          rep(w / 40, (i) => line(i * 40, 0, i * 40, h, '#a7a1c4', 0.5, 'opacity=".07"')),
        ) +
        L.title.gaps
          .map(
            ([ga, gc]) =>
              `<i style="left:${f1(ga)}px;top:0;width:${f1(gc - ga)}px;height:${h}px;right:auto;bottom:auto;overflow:hidden;opacity:${live ? 1 : 0.3}">${(
                [
                  [M, 10, 0, 14],
                  [C, 8, 2, 20],
                ] as [string, number, number, number][]
              )
                .map(
                  ([c, a, k, d]) =>
                    `<i style="inset:auto;left:0;top:0;width:${f1(gc - ga + 260)}px;height:${h}px;animation:pe-flow ${d * 2}s linear infinite ${run};will-change:transform">${svg(gc - ga + 260, h, `<path d="${wave(gc - ga + 260, h, h / 2, a, k)}" fill="none" stroke="${c}" stroke-width="4" stroke-opacity=".14"/><path d="${wave(gc - ga + 260, h, h / 2, a, k)}" fill="none" stroke="${c}" stroke-width="1.3" stroke-opacity=".85"/>`)}</i>`,
                )
                .join('')}</i>`,
          )
          .join('') +
        svg(
          w,
          h,
          rect(0, h - 2, w, 2, 'url(#pel)'),
          lg(
            'pem',
            [
              [0, '#0c0918', 0.7],
              [0.9, '#0c0918', 0.7],
              [1, '#0c0918', 0],
            ],
            'x',
          ) +
            lg(
              'pem2',
              [
                [0, '#0c0918', 0],
                [0.08, '#0c0918', 0.7],
                [1, '#0c0918', 0.7],
              ],
              'x',
            ) +
            lg(
              'pel',
              [
                [0, M],
                [0.25, V],
                [0.5, C],
                [0.75, V],
                [1, M],
              ],
              'x',
            ),
        )
    }
    if (L.side) {
      const { w, h, rows } = L.side
      const ic = L.side.icons,
        trace = (op: number, list: [string, number, number, number][]) =>
          `<i style="inset:auto;left:0;top:0;width:${h}px;height:${w}px;transform-origin:0 0;transform:rotate(90deg) translateY(${-w}px);opacity:${op};overflow:visible">${list.map(([c, a, k, d]) => `<i style="inset:auto;left:0;top:0;width:${h + 240}px;height:${w}px;animation:pe-flow ${d}s linear infinite ${run};will-change:transform">${svg(h + 240, w, `<path d="${wave(h + 240, w, w / 2, a, k)}" fill="none" stroke="${c}" stroke-width="6" stroke-opacity=".18"/><path d="${wave(h + 240, w, w / 2, a, k)}" fill="none" stroke="${c}" stroke-width="2"/>`)}</i>`).join('')}</i>`
      let gg = ''
      for (let y = L.side.head; y < h; y += 48) gg += line(0, y, w, y, '#a7a1c4', 0.5, 'opacity=".06"')
      for (let x = 0; x < w; x += 48) gg += line(x, 0, x, h, '#a7a1c4', 0.5, 'opacity=".06"')
      o.side =
        svg(w, h, gg) +
        `<i style="inset:0;opacity:${live ? 1 : 0.3}">${trace(
          0.3,
          ic
            ? [
                [M, w * 0.2, 0, 34],
                [C, w * 0.16, 2.2, 46],
              ]
            : [
                [V, w * 0.2, 1.1, 56],
                [M, w * 0.24, 0, 38],
                [C, w * 0.17, 2.2, 48],
              ],
        )}</i>` +
        svg(
          w,
          h,
          rect(w - 2, 0, 2, h, 'url(#pev)'),
          lg('pev', [
            [0, M],
            [0.5, V],
            [1, C],
          ]),
        )
      let b = '',
        e = '',
        rank = 0
      const n = rows.filter((r) => r.live).length
      rows.forEach((r) => {
        const y = r.y + r.h - 4.5
        b += rect(8, y, w - 18, 2.4, '#a7a1c4', 'opacity=".07" rx="1.2"')
        if (r.active) b += rect(0, r.y, w - 2, r.h, 'url(#pea)')
        if (r.live) {
          // Counted among the live ones, which need not come first in the list.
          const q = Math.max(0.08, Math.pow(1 - rank++ / n, 1.5))
          const st = `background:repeating-linear-gradient(90deg,transparent 0 4px,#0c0918 4px 5.5px),linear-gradient(90deg,${M},${V} 55%,${C});background-size:auto,${w - 18}px 100%;border-radius:1.2px`
          e += box(
            8,
            y,
            (w - 18) * q,
            2.6,
            st +
              (r.active
                ? `;transform-origin:0 50%;animation:pe-x 7s ease-in-out infinite ${run};will-change:transform`
                : ';opacity:.75'),
          )
        }
      })
      o.rows =
        svg(
          w,
          L.side.inner,
          b,
          lg(
            'pea',
            [
              [0, M, 0.1],
              [1, M, 0.01],
            ],
            'x',
          ),
        ) + e
    }
    if (L.chat) {
      const { w, h } = L.chat
      const hh = h + 240
      let g = ''
      for (let y = 0; y < h; y += 48) g += line(0, y, w, y, '#a7a1c4', 0.5, 'opacity=".06"')
      for (let x = 0; x < w; x += 48) g += line(x, 0, x, h, '#a7a1c4', 0.5, 'opacity=".06"')
      o.chat =
        svg(w, h, g) +
        `<i style="inset:auto;left:0;top:0;width:${h}px;height:${w}px;transform-origin:0 0;transform:rotate(90deg) translateY(${-w}px);opacity:.2;overflow:visible">${(
          [
            [M, w * 0.2, 0, 38],
            [C, w * 0.16, 2.2, 52],
          ] as [string, number, number, number][]
        )
          .map(
            ([c, a, k, d]) =>
              `<i style="inset:auto;left:0;top:0;width:${hh}px;height:${w}px;animation:pe-flow ${d}s linear infinite ${run};will-change:transform">${svg(hh, w, `<path d="${wave(hh, w, w / 2, a, k)}" fill="none" stroke="${c}" stroke-width="2"/>`)}</i>`,
          )
          .join('')}</i>` +
        `<i style="left:auto;right:2px;top:10px;width:5px;height:${h - 20}px;background:repeating-linear-gradient(rgb(167 161 196/.12) 0 5px,transparent 5px 8px)"><i style="inset:0;transform-origin:50% 100%;transform:scaleY(${live ? 0.5 : 0.02});animation:${live ? 'pe-c 11s ease-in-out infinite' : 'none'};will-change:transform;background:linear-gradient(${M},${V} 50%,${C})"></i><i style="inset:0;background:repeating-linear-gradient(transparent 0 5px,#0c0a1a 5px 8px)"></i></i>` +
        svg(
          w,
          h,
          rect(0, 0, 2, h, 'url(#pev2)'),
          lg('pev2', [
            [0, M],
            [0.5, V],
            [1, C],
          ]),
        )
    }
    if (L.status) {
      const { w, h, free, low } = L.status
      let b = rect(0, 0, w, 2, 'url(#pel2)'),
        e = ''
      const y0 = low + 4,
        yh = h - low - 12
      const n = Math.floor((w - free - 10) / 30)
      for (let i = 0; i < n; i++) {
        const x = free + 12 + i * 30,
          c = [M, V, C][i % 3]
        b +=
          rect(x + 6.6, y0, 2.8, yh, '#030206', 'rx="1.4"') +
          rect(x + 6.6, y0, 2.8, yh, c, 'rx="1.4" opacity=".16"') +
          rep(5, (k) =>
            line(x, y0 + 3 + (k * (yh - 6)) / 4, x + 4, y0 + 3 + (k * (yh - 6)) / 4, '#a7a1c4', 0.6, 'opacity=".35"'),
          )
        e += part(
          x + 1,
          y0 + yh / 2 - 5 + ((i % 3) - 1) * 5,
          14,
          10,
          `<rect width="14" height="10" rx="2" fill="#3b3260"/><rect y="4.200" width="14" height="1.600" fill="${c}"/>`,
          `animation:pe-fade ${13 + i * 3}s ease-in-out ${-i * 4}s infinite ${run};will-change:transform`,
        )
      }
      o.status =
        svg(
          w,
          h,
          b,
          lg(
            'pel2',
            [
              [0, M],
              [0.25, V],
              [0.5, C],
              [0.75, V],
              [1, M],
            ],
            'x',
          ),
        ) + e
    }
    {
      const { w, h, v } = L.stage,
        top = v.y,
        bot = h - v.y - v.h
      let e = ''
      const n = Math.max(8, Math.round(w / 54)),
        q = w / n
      const col = (t: number) => {
        const s = Math.abs(t - 0.5) * 2
        return s > 0.5 ? [M, V] : [V, C]
      }
      const band = (y: number, hh: number, up: number) => {
        if (hh < 5) return
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n,
            [c1, c2] = col(t),
            r = rng(50 + i)
          let s = ''
          const m = 6,
            bw = q / m
          for (let k = 0; k < m; k++) {
            const ph = hh * (0.34 + 0.6 * r()) * (0.62 + 0.38 * Math.sin(t * Math.PI))
            const x = k * bw + 1.2
            s += up
              ? rect(x, hh - ph, bw - 2.4, ph, `url(#peg${i}${up})`, 'rx="1"')
              : rect(x, 0, bw - 2.4, ph, `url(#peg${i}${up})`, 'rx="1"')
          }
          e += `<i style="left:${f1(i * q)}px;top:${f1(y)}px;width:${f1(q)}px;height:${f1(hh)}px;transform-origin:50% ${up ? 100 : 0}%;transform:scaleY(${live ? 0.5 : 0.06});animation:${live ? `pe-${'abc'[(i * 2) % 3]} ${6.5 + ((i * 5) % 4)}s ease-in-out ${-i * 0.9}s infinite` : 'none'};will-change:transform">${svg(
            q,
            hh,
            s,
            lg(
              `peg${i}${up}`,
              up
                ? [
                    [0, c2, 0.25],
                    [1, c1],
                  ]
                : [
                    [0, c1],
                    [1, c2, 0.25],
                  ],
            ),
          )}</i>`
        }
      }
      const S = strips(L),
        wall = (x: number, wd: number, rt: number) => {
          const n3 = Math.round(h / 46),
            hh = h / n3
          for (let i = 0; i < n3; i++) {
            const t = (i + 0.5) / n3,
              [c1, c2] = col(t),
              r = rng(90 + i + (rt ? 40 : 0))
            let s = ''
            const m = 6,
              bh = hh / m
            for (let k = 0; k < m; k++) {
              const pw = wd * (0.3 + 0.62 * r()) * (0.6 + 0.4 * Math.sin(t * Math.PI))
              s += rect(rt ? 0 : wd - pw, k * bh + 1.2, pw, bh - 2.4, `url(#pew${i}${rt})`, 'rx="1"')
            }
            e += `<i style="left:${f1(x)}px;top:${f1(i * hh)}px;width:${f1(wd)}px;height:${f1(hh)}px;right:auto;bottom:auto;transform-origin:${rt ? 0 : 100}% 50%;transform:scaleX(${live ? 0.5 : 0.05});animation:${live ? `pe-h${'abc'[(i * 2) % 3]} ${7 + ((i * 5) % 4)}s ease-in-out ${-i * 0.9}s infinite` : 'none'};will-change:transform">${svg(
              wd,
              hh,
              s,
              lg(
                `pew${i}${rt}`,
                rt
                  ? [
                      [0, c1],
                      [1, c2, 0.2],
                    ]
                  : [
                      [0, c2, 0.2],
                      [1, c1],
                    ],
                'x',
              ),
            )}</i>`
          }
        }
      if (S.l > 18) wall(0, S.l - 2, 0)
      if (S.r > 18) wall(w - S.r + 2, S.r - 2, 1)
      band(0, top - 1, 1)
      band(v.y + v.h + 1, bot - 1, 0)
      o.stage =
        svg(
          w,
          h,
          rect(0, 0, w, top, 'url(#pes)') + rect(0, v.y + v.h, w, bot, 'url(#pes2)'),
          lg('pes', [
            [0, '#0c0918', 0],
            [1, '#1a1240', 0.6],
          ]) +
            lg('pes2', [
              [0, '#1a1240', 0.6],
              [1, '#0c0918', 0],
            ]),
        ) + e
    }
    return o
  },
}
