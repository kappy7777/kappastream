import type { ArtOut, ArtTheme, Rng } from './types'
import { rng, f1, svg, lg, rect, path, strips } from './kit'
export const theme: ArtTheme = {
  keep: false,
  css: `@keyframes hh-a{0%,100%{opacity:.12}50%{opacity:1}}@keyframes hh-drip{0%,100%{transform:scaleY(.72)}50%{transform:scaleY(1.08)}}@keyframes hh-drip2{0%,100%{transform:scaleY(1.05)}50%{transform:scaleY(.7)}}@keyframes hh-wing{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.55)}}@keyframes hh-bee{0%{transform:translate(0,0) rotate(0)}25%{transform:translate(var(--x),-14px) rotate(8deg)}50%{transform:translate(calc(var(--x)*1.7),8px) rotate(-6deg)}51%{transform:translate(calc(var(--x)*1.7),8px) rotate(-6deg)}75%{transform:translate(calc(var(--x)*.8),18px) rotate(6deg)}100%{transform:translate(0,0) rotate(0)}}@keyframes hh-drop{0%{transform:translateY(0) scaleY(.4);opacity:0}25%{transform:translateY(0) scaleY(1);opacity:1}100%{transform:translateY(var(--d)) scaleY(1.2);opacity:1}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#ffc21a',
      B = '#ffe680'
    o.back = ``
    const hex = (x: number, y: number, r: number) => {
      let d = ''
      for (let i = 0; i < 6; i++) {
        const a = ((60 * i - 30) * Math.PI) / 180
        d += (i ? 'L' : 'M') + f1(x + Math.cos(a) * r) + ' ' + f1(y + Math.sin(a) * r)
      }
      return d + 'z'
    }
    const cells = (x0: number, y0: number, x1: number, y1: number, r: number) => {
      const out = [],
        dx = r * 1.732,
        dy = r * 1.5
      let j = 0
      for (let y = y0; y < y1 + r; y += dy, j++)
        for (let x = x0 + (j % 2 ? dx / 2 : 0); x < x1 + r; x += dx) out.push([x, y])
      return out
    }
    const honey = lg('hhg', [
      [0, '#ffe9a0'],
      [0.35, A],
      [1, '#c8780a'],
    ])
    // comb with three groups of cells that fill and empty
    const comb = (w: number, h: number, cs: number[][], r: number, op: number, fill: number, seed: number) => {
      const R = rng(seed),
        g = ['', '', '', '', '']
      let wall = ''
      cs.forEach(([x, y]) => {
        wall += hex(x, y, r * 0.94)
        const u = R()
        if (u < fill)
          g[((u / fill) * 5) | 0] +=
            path(hex(x, y, r * 0.82), A) + path(hex(x - r * 0.1, y - r * 0.14, r * 0.5), B, 'opacity=".5"')
      })
      return (
        svg(w, h, path(wall, 'none', `stroke="${A}" stroke-width="1" opacity="${op}"`)) +
        `<i style="inset:0;opacity:${f1(op * 125) / 100}">` +
        g
          .map(
            (q, i) =>
              `<i style="inset:0;opacity:.12;animation:hh-a ${11 + i * 3.5}s ease-in-out ${-i * 7.3}s infinite ${run};will-change:opacity">${svg(w, h, q)}</i>`,
          )
          .join('') +
        '</i>'
      )
    }
    const hang = (x: number, y: number, r: number, l: number) =>
      `M${f1(x - r * 2.6)} ${f1(y)}C${f1(x - r)} ${f1(y)} ${f1(x - r * 0.62)} ${f1(y + l * 0.2)} ${f1(x - r * 0.55)} ${f1(y + l * 0.5)}C${f1(x - r * 0.6)} ${f1(y + l * 0.68)} ${f1(x - r)} ${f1(y + l - r * 1.5)} ${f1(x - r)} ${f1(y + l - r)}A${f1(r)} ${f1(r)} 0 0 0 ${f1(x + r)} ${f1(y + l - r)}C${f1(x + r)} ${f1(y + l - r * 1.5)} ${f1(x + r * 0.6)} ${f1(y + l * 0.68)} ${f1(x + r * 0.55)} ${f1(y + l * 0.5)}C${f1(x + r * 0.62)} ${f1(y + l * 0.2)} ${f1(x + r)} ${f1(y)} ${f1(x + r * 2.6)} ${f1(y)}z`
    const drips = (list: number[][], w: number, h: number, an: string) =>
      `<i style="inset:0;transform-origin:50% 0;animation:${an} infinite ${run};will-change:transform">${svg(w, h, list.map(([x, y, r, l]) => path(hang(x, y, r, l), 'url(#hhg)') + `<ellipse cx="${f1(x - r * 0.3)}" cy="${f1(y + l - r * 1.3)}" rx="${f1(r * 0.2)}" ry="${f1(r * 0.5)}" fill="#fff" opacity=".6"/>`).join(''), honey)}</i>`
    const film = (x0: number, x1: number, y: number, hh: number, q: number, r: Rng) => {
      let d = `M${f1(x0)} ${f1(y)}V${f1(y + q * hh * 0.6)}`,
        x = x0
      while (x < x1 - 1) {
        const s = Math.min(x1 - x, 24 + r() * 40),
          k = hh * (0.4 + r() * 0.7)
        d += `c${f1(s * 0.3)} ${f1(q * (k - hh * 0.3))} ${f1(s * 0.7)} ${f1(q * (k - hh * 0.3))} ${f1(s)} 0`
        x += s
      }
      return d + `V${f1(y)}z`
    }
    {
      const { w, h } = L.title,
        R = rng(5)
      const a: number[][] = [],
        c: number[][] = []
      L.title.gaps.forEach(([x0, x1]) => {
        for (let x = x0 + 14; x < x1 - 12; x += 38 + R() * 44)
          (R() < 0.5 ? a : c).push([x, 0, 2.2 + R() * 2, 8 + R() * 13])
      })
      o.title =
        comb(w, h, cells(0, h - 5, w, h, 7), 7, 0.6, 0.6, 9) +
        svg(w, h, path(film(0, w, 0, 4, 1, R), 'url(#hhg)'), honey) +
        drips(a, w, h, 'hh-drip 19s ease-in-out') +
        drips(c, w, h, 'hh-drip2 25s ease-in-out')
    }
    if (L.side) {
      const { w, h, rows, head, icons, inner } = L.side,
        R = rng(7)
      o.side = comb(w, h, cells(0, head + 14, w, h, icons ? 12 : 15), icons ? 12 : 15, icons ? 0.34 : 0.26, 0.5, 15)
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.y + r.h
        b += rect(0, y - 3, w - 2, 2.6, '#5a340a') + rect(0, y - 3, w - 2, 0.8, A, `opacity="${r.live ? 0.8 : 0.35}"`)
        if (r.live) {
          b += path(film(icons ? 2 : 6, w - 3, y - 3, r.active ? 3.2 : 2.2, -1, R), 'url(#hhg)')
          const ds = r.active
            ? icons
              ? [
                  [10, 1.6, 7],
                  [42, 2, 9],
                ]
              : [
                  [w * 0.3, 1.6, 7],
                  [w * 0.62, 2, 9],
                  [w - 16, 1.8, 8],
                ]
            : []
          if (ds.length)
            e += drips(
              ds.map(([x, q, l]) => [x, y - 2, q, l]),
              w,
              inner,
              `hh-drip ${17 + i * 5}s ease-in-out`,
            ).replace(
              'inset:0;transform-origin:50% 0',
              `left:0;top:0;width:${w}px;height:${inner}px;transform-origin:50% ${f1(y)}px`,
            )
        }
      })
      b += path(film(0, w, inner, 4, -1, R), 'url(#hhg)')
      o.rows = svg(w, inner, b, honey) + e
    }
    if (L.chat) {
      const { w, h } = L.chat
      const edge = [...cells(w - 2, 0, w, h, 8), ...cells(1, 0, 2, h, 6)]
      o.chat = comb(w, h, cells(0, 10, w, h, 15), 15, 0.17, 0.46, 23) + comb(w, h, edge, 7, 0.75, 0.7, 27)
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        R = rng(31),
        x0 = free + 6
      o.status =
        comb(w, h, cells(x0 + 10, low + 10, w, h, 11), 11, 0.42, 0.5, 33) +
        comb(w, h, cells(0, h - 3, x0, h, 11), 11, 0.14, 0.3, 35) +
        svg(
          w,
          h,
          path(film(x0 - 30, w, h, 5, -1, R), 'url(#hhg)') + path(film(0, x0, h, 2.2, -1, R), 'url(#hhg)'),
          honey,
        )
    }
    {
      const { w, h } = L.stage,
        S = strips(L),
        R = rng(41)
      const e = ''
      const cs: number[][] = []
      ;[
        [0, S.l, 1],
        [w - S.r, S.r, -1],
      ].forEach(([x, q, d], i) => {
        if (q < 26) return
        cells(x, 0, x + q, h, 15).forEach(([cx, cy]) => {
          const t = d > 0 ? (cx - x) / q : (x + q - cx) / q
          if (t < 0.35 + 0.5 * Math.abs(Math.sin((cy / h) * 7 + i)) && cx > x - 8 && cx < x + q + 8) cs.push([cx, cy])
        })
      })
      const a: number[][] = [],
        c: number[][] = []
      if (S.t > 8 || S.l > 26)
        for (let x = 20; x < w - 10; x += 50 + R() * 70) {
          const big = false
          if ((x < S.l || x > w - S.r) && S.l > 26) continue
          ;(R() < 0.5 ? a : c).push([x, 0, big ? 4 : 2.2 + R(), big ? 26 + R() * 40 : Math.min(S.t - 2, 6 + R() * 9)])
        }
      const ok = (q: number[][]) => q.filter((k: number[]) => k[3] > 4)
      o.stage =
        (cs.length ? comb(w, h, cs, 15, 0.5, 0.6, 43) : '') +
        svg(
          w,
          h,
          path(film(0, w, 0, 2.2, 1, R), 'url(#hhg)') +
            (S.b > 4 ? path(film(0, w, h, Math.min(5, S.b * 0.4), -1, R), 'url(#hhg)') : ''),
          honey,
        ) +
        drips(ok(a), w, h, 'hh-drip 21s ease-in-out') +
        drips(ok(c), w, h, 'hh-drip2 27s ease-in-out') +
        e
    }
    return o
  },
}
