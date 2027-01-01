import type { ArtOut, ArtTheme, Rng } from './types'
import { rng, f1, svg, lg, rect, path, line, strips, tile, plate } from './kit'
import type { Box } from '../layout'
export const theme: ArtTheme = {
  rise: (q) => (q.live ? 3 : 0),
  keep: true,
  foot: true,
  css: `@keyframes tc-fall{from{transform:translateY(0)}to{transform:translateY(var(--d))}}@keyframes tc-a{0%,100%{opacity:1}50%{opacity:.18}}@keyframes tc-b{0%,100%{opacity:.18}50%{opacity:1}}@keyframes tc-cur{0%,100%{opacity:.95}50%{opacity:.3}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      G = '#3dff7f',
      H = '#b0ffcb',
      H2 = '#e4ffee'
    // one character: four by five cells, as in today's scene
    const cell = (x: number, y: number, s: number, r: Rng) => {
      let d = ''
      for (let j = 0; j < 5; j++)
        for (let i = 0; i < 4; i++)
          if (r() < 0.46) d += `M${f1(x + i * s)} ${f1(y + j * s)}h${f1(s * 0.8)}v${f1(s * 0.8)}h${f1(-s * 0.8)}z`
      return d
    }
    const word = (x: number, y: number, n: number, s: number, r: Rng) => {
      let d = ''
      for (let k = 0; k < n; k++) d += cell(x + k * s * 5.2, y, s, r)
      return d
    }
    // one stream: bright head at the bottom, tail fading upwards
    const strm = (n: number, s: number, seed: number) => {
      const r = rng(seed)
      let b = ''
      for (let k = 0; k < n; k++) {
        const q = k / (n - 1)
        b += path(
          cell(0, k * s * 6.2, s, r),
          k === n - 1 ? H : G,
          `opacity="${f1(k === n - 1 ? 1 : 0.12 + q * q * 0.75)}"`,
        )
      }
      return svg(s * 4, n * s * 6.2, b)
    }
    const rain = (
      x0: number,
      x1: number,
      top: number,
      hh: number,
      step: number,
      op: number,
      s: number,
      seed: number,
      n0 = 8,
    ) => {
      let e = ''
      const r = rng(seed)
      for (let x = x0; x < x1 - s * 3; x += step) {
        const n = n0 + ((r() * 7) | 0),
          len = n * s * 6.2,
          d = hh + len * 1.0,
          T = d / (17 + r() * 13)
        e += `<i style="left:${f1(x)}px;top:${f1(top - len)}px;width:${f1(s * 4)}px;height:${f1(len)}px;right:auto;bottom:auto;--d:${f1(d)}px;opacity:${f1(op * (0.7 + r() * 0.3) * 100) / 100};animation:tc-fall ${f1(T)}s linear ${f1(-r() * T)}s infinite ${run};will-change:transform">${strm(n, s, seed * 31 + (x | 0))}</i>`
      }
      return e
    }
    o.back = ''
    const gt = (() => {
      let s = ''
      const W = 264,
        HH = 560,
        r = rng(77)
      for (let i = 0; i < 8; i++) {
        const x = 6 + i * 33 + r() * 12,
          n = 6 + ((r() * 8) | 0),
          y0 = r() * HH
        for (let k = 0; k < n; k++) {
          const q = k / (n - 1),
            y = (y0 + k * 14.9) % HH
          s += path(cell(x, y, 2.4, r), k === n - 1 ? H2 : G, `opacity="${f1(k === n - 1 ? 1 : 0.1 + q * q * 0.7)}"`)
        }
      }
      return tile(W, HH, s)
    })()
    const fr = (r: Box, op: number, T = 11) => plate(r, gt, { T, op, run })
    {
      const { w, h } = L.title
      let b = ''
      const g = ['', '', '']
      L.title.gaps.forEach(([a, c]) => {
        const r = rng(5 + (a | 0))
        let x = a + 4
        while (x < c - 30) {
          const n = 2 + ((r() * 4) | 0)
          for (let l = 0; l < 3; l++) {
            const d = word(x, 7 + l * 11, n, 1.7, r)
            if (r() < 0.72) g[(r() * 3) | 0] += d
            else b += path(d, G, 'opacity=".13"')
          }
          x += n * 8.84 + 12
        }
      })
      for (let x = 10; x < w; x += 22)
        b += rect(x, h - 5, 5, 3, G, 'opacity=".55"') + rect(x + 1.5, h - 2, 2, 2, H, 'opacity=".9"')
      b += rect(0, h - 1, w, 1, G, 'opacity=".5"')
      o.title =
        fr(L.title, 0.5) +
        svg(w, h, b) +
        g
          .map(
            (d, i) =>
              `<i style="inset:0;opacity:.18;animation:${['tc-a', 'tc-b', 'tc-a'][i]} ${18 + i * 7}s ease-in-out ${-i * 6}s infinite ${run};will-change:opacity">${svg(w, h, path(d, G, 'opacity=".42"'))}</i>`,
          )
          .join('')
    }
    if (L.side) {
      const { w, h, rows, head, icons, tail, inner } = L.side
      o.side =
        rect(0, 0, 0, 0, 'none') +
        `<i style="left:0;top:${head}px;width:${w}px;height:${h - head}px;overflow:hidden">${icons ? rain(5, w - 4, 0, h - head, 13, 0.7, 1.5, 7) : rain(8, w - 6, 0, h - head, 24, 0.34, 1.8, 7)}</i>` +
        fr(L.side, icons ? 0.4 : 0.42) +
        svg(w, h, rect(0, head - 1, w, 1, G, 'opacity=".4"') + '')
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.y + r.h,
          q = rng(90 + i)
        if (r.active) {
          b += rect(0, r.y, w, r.h, 'url(#tca)')
          for (let yy = r.y + 2; yy < y; yy += 4) b += rect(0, yy, w, 1, G, 'opacity=".05"')
          b += path(
            `M${w - 14} ${r.y + 4}h9v9M${w - 14} ${y - 4}h9v-9`,
            'none',
            `stroke="${H}" stroke-width="1.6" opacity=".9"`,
          )
          if (!icons) b += path(word(52, r.edge - 6.2, ((w - 70) / 6.2) | 0, 1.15, q), G, 'opacity=".75"')
        } else if (r.live) {
          if (!icons) b += path(word(52, r.edge - 6.2, ((w - 70) / 6.2) | 0, 1.15, q), G, 'opacity=".42"')
          b += rect(w - 5, r.y + 8, 2, r.h - 16, G, 'opacity=".7"')
        } else {
          for (let x = icons ? 8 : 52; x < w - 12; x += 7) b += rect(x, y - 3, 2.4, 1.4, G, 'opacity=".22"')
        }
      })
      // the heap under the list
      if (tail > 40) {
        const s = icons ? 1.5 : 1.9,
          cw = s * 5.2,
          ch = s * 6.2,
          n = Math.floor((w - 8) / cw),
          by = inner - 5
        let hp = '',
          hp2 = ''
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n,
            r = rng(300 + i)
          const k = Math.max(
            1,
            Math.round(
              (Math.min(tail * 0.62, 74) / ch) *
                (0.3 + 0.7 * Math.pow(Math.sin(t * Math.PI * 0.86 + 0.35), 2)) *
                (0.8 + 0.35 * r()),
            ),
          )
          for (let j = 0; j < k; j++) {
            const d = cell(4 + i * cw, by - (j + 1) * ch, s, r)
            const a = 0.16 + 0.62 * Math.pow(j / k, 1.3)
            if (j === k - 1 && r() < 0.5) hp2 += path(d, H, 'opacity=".9"')
            else hp += path(d, G, `opacity="${f1(a * 10) / 10}"`)
          }
        }
        b +=
          rect(0, by - tail * 0.5, w, tail * 0.5 + 5, 'url(#tch)') + hp + rect(0, inner - 3, w, 3, G, 'opacity=".35"')
        e += `<i style="left:0;top:0;width:${w}px;height:${inner}px;animation:tc-a 16s ease-in-out infinite ${run};will-change:opacity">${svg(w, inner, hp2)}</i>`
      }
      o.rows =
        svg(
          w,
          inner,
          b,
          lg(
            'tca',
            [
              [0, G, 0.14],
              [0.7, G, 0.04],
              [1, G, 0.1],
            ],
            'x',
          ) +
            lg('tch', [
              [0, G, 0],
              [1, G, 0.2],
            ]),
        ) + e
    }
    if (L.chat) {
      const { w, h } = L.chat
      o.chat =
        fr(L.chat, 0.36) +
        `<i style="left:1.5px;top:0;width:7px;height:${h}px;overflow:hidden">${[0, 1].map((k) => rain(0, 6, 0, h, 7, 0.95, 1.5, 51 + k * 9, 14)).join('')}</i><i style="left:${w - 8.5}px;top:0;width:7px;height:${h}px;overflow:hidden">${[0, 1].map((k) => rain(0, 6, 0, h, 7, 0.95, 1.5, 77 + k * 9, 14)).join('')}</i>`
    }
    if (L.status) {
      const { w, h, free, low } = L.status
      let b = rect(0, 0, w, 1, G, 'opacity=".5"')
      const g = ['', '', '']
      const x0 = free + 14,
        x1 = w - 14,
        y0 = low + 3
      const r = rng(8),
        s = 1.55,
        wd = 4 * s * 5.2 + 12,
        rowsN = Math.max(1, Math.floor((h - y0 - 6) / (s * 7.3)))
      for (let l = 0; l < rowsN; l++) {
        const y = y0 + l * s * 7.3
        let x = x0
        b += path(word(x, y, 3, s, r), H, 'opacity=".5"')
        x += 3 * s * 5.2 + 14
        while (x + wd < x1) {
          const d = word(x, y, 4, s, r)
          if (r() < 0.5) g[(r() * 3) | 0] += d
          else b += path(d, G, 'opacity=".2"')
          x += wd
        }
      }
      b += line(x0 - 9, y0, x0 - 9, h - 8, G, 1, 'opacity=".45"')
      o.status =
        fr(L.status, 0.4) +
        svg(w, h, b) +
        g
          .map(
            (d, i) =>
              `<i style="inset:0;opacity:.18;animation:${['tc-b', 'tc-a', 'tc-b'][i]} ${17 + i * 6}s ease-in-out ${-i * 5}s infinite ${run};will-change:opacity">${svg(w, h, path(d, G, 'opacity=".7"'))}</i>`,
          )
          .join('') +
        `<i style="left:${f1(x1 - 9)}px;top:${f1(y0 + (rowsN - 1) * s * 7.3)}px;width:6px;height:${f1(s * 5)}px;background:${H};animation:tc-cur 6s ease-in-out infinite ${run};will-change:opacity"></i>`
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L)
      let e = '',
        b = ''
      if (S.l > 18)
        e += `<i style="left:0;top:0;width:${S.l}px;height:${h}px;overflow:hidden">${rain(5, S.l - 4, 0, h, 9.4, 0.8, 1.7, 11, 11)}</i>`
      if (S.r > 18)
        e += `<i style="left:${w - S.r}px;top:0;width:${S.r}px;height:${h}px;overflow:hidden">${rain(5, S.r - 4, 0, h, 9.4, 0.8, 1.7, 13, 11)}</i>`
      // what has landed on the frame
      if (S.t > 5) {
        const s = Math.min(1.7, S.t / 6.6),
          cw = s * 5.2,
          n = Math.floor(v.w / cw)
        let d1 = '',
          d2 = '',
          d3 = ''
        const r = rng(4)
        for (let i = 0; i < n; i++) {
          const k = Math.max(1, Math.min(Math.floor((S.t - 2) / (s * 6.2)), 1 + ((r() * 2.2) | 0)))
          for (let j = 0; j < k; j++) {
            if (r() < 0.14) continue
            const d = cell(v.x + i * cw, v.y - 1 - (j + 1) * s * 6.2, s, r)
            const u = r()
            if (u < 0.42) d1 += d
            else if (u < 0.72) d2 += d
            else d3 += d
          }
        }
        b += path(d1, G, 'opacity=".3"')
        e += [d2, d3]
          .map(
            (d, i) =>
              `<i style="inset:0;animation:${i ? 'tc-b' : 'tc-a'} ${14 + i * 5}s ease-in-out infinite ${run};will-change:opacity">${svg(w, h, path(d, i ? H : G, 'opacity=".75"'))}</i>`,
          )
          .join('')
      }
      if (S.b > 5) {
        const s = Math.min(1.7, S.b / 6.6),
          cw = s * 5.2,
          n = Math.floor(w / cw)
        let d1 = '',
          d2 = ''
        const r = rng(6)
        for (let i = 0; i < n; i++) {
          if (r() < 0.3) continue
          const d = cell(i * cw + 3, v.y + v.h + (S.b - s * 5) / 2, s, r)
          if (r() < 0.6) d1 += d
          else d2 += d
        }
        b += path(d1, G, 'opacity=".26"')
        e += `<i style="inset:0;animation:tc-b 19s ease-in-out infinite ${run};will-change:opacity">${svg(w, h, path(d2, G, 'opacity=".6"'))}</i>`
      }
      o.stage = fr(L.stage, 0.85) + `` + svg(w, h, b) + e
    }
    return o
  },
}
