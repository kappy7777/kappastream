import type { ArtOut, ArtTheme } from './types'
import { rng, f1, svg, box, lg, rep, rect, circ, path, line, strips, tile, scatter, plate } from './kit'
export const theme: ArtTheme = {
  rise: () => 1,
  keep: true,
  foot: true,
  css: `@keyframes ac-a{0%,100%{transform:translateX(-22px) scaleY(.82);opacity:.55}50%{transform:translateX(24px) scaleY(1.08);opacity:1}}@keyframes ac-b{0%,100%{transform:translateX(20px) scaleY(1.06);opacity:1}50%{transform:translateX(-24px) scaleY(.8);opacity:.5}}@keyframes ac-c{0%,100%{transform:translateX(-12px) scaleY(1);opacity:.8}50%{transform:translateX(14px) scaleY(.88);opacity:.45}}@keyframes ac-g{0%,100%{opacity:.6}50%{opacity:1}}@keyframes ac-st{0%,100%{opacity:.35}50%{opacity:1}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      CS = ['#34d399', '#5eead4', '#7dd3fc', '#a78bfa', '#6ee7b7']
    o.back = ''
    // a fold of light: many thin rays with a common wavy foot
    const fold = (w: number, h: number, n: number, seed: number, c1: string, c2: string, foot = 0.75) => {
      const r = rng(seed)
      let s = ''
      const id = 'ac' + seed,
        q = w / n
      for (let i = 0; i < n; i++) {
        const x = i * q,
          t = (i / n) * 6.283,
          y1 = h * (foot + 0.2 * Math.sin(t * 1.5 + seed)) * (0.8 + r() * 0.25),
          y0 = -2
        s += `<rect x="${f1(x)}" y="${f1(y0)}" width="${f1(q * 1.15)}" height="${f1(Math.max(2, y1 - y0))}" fill="url(#${id})" opacity="${f1(0.35 + 0.65 * Math.abs(Math.sin(t * 2.3 + r() * 1.2)))}"/>`
      }
      return svg(
        w,
        h,
        s,
        lg(id, [
          [0, c2, 0.0],
          [0.25, c2, 0.35],
          [0.78, c1, 0.8],
          [1, c1, 0],
        ]),
      )
    }
    let uid = 100
    const cur = (
      x: number,
      y: number,
      w: number,
      h: number,
      k: number,
      an: string,
      T: number,
      dl: number,
      op = 1,
      foot = 0.75,
      n = 0,
    ) => {
      uid++
      return `<i style="left:${f1(x)}px;top:${f1(y)}px;width:${f1(w)}px;height:${f1(h)}px;right:auto;bottom:auto;opacity:${op}"><i style="inset:0;transform-origin:50% 0;animation:${an} ${T}s ease-in-out ${dl}s infinite ${run};will-change:transform,opacity">${fold(w, h, n || Math.max(6, Math.round(w / 7)), uid, CS[k % 5], CS[(k + 3) % 5], foot)}</i></i>`
    }
    const stars = (w: number, h: number, n: number, seed: number) => {
      const R = rng(seed)
      const g = ['', '']
      for (let i = 0; i < n; i++)
        g[i % 2] += circ(R() * w, R() * h, 0.4 + R() * 0.8, '#e6fff6', `opacity="${f1(0.3 + R() * 0.7)}"`)
      return g
        .map(
          (s, i) =>
            `<i style="inset:0;animation:ac-st ${9 + i * 4}s ease-in-out ${-i * 5}s infinite ${run};will-change:opacity">${svg(w, h, s)}</i>`,
        )
        .join('')
    }
    const fir = (x: number, y: number, s: number, c = '#062a22') =>
      `<path d="M${f1(x)} ${f1(y - 30 * s)}L${f1(x - 5 * s)} ${f1(y - 20 * s)}H${f1(x - 2.5 * s)}L${f1(x - 8 * s)} ${f1(y - 11 * s)}H${f1(x - 4 * s)}L${f1(x - 11 * s)} ${f1(y)}H${f1(x + 11 * s)}L${f1(x + 4 * s)} ${f1(y - 11 * s)}H${f1(x + 8 * s)}L${f1(x + 2.5 * s)} ${f1(y - 20 * s)}H${f1(x + 5 * s)}z" fill="${c}"/><path d="M${f1(x)} ${f1(y - 30 * s)}L${f1(x + 5 * s)} ${f1(y - 20 * s)}M${f1(x + 2.5 * s)} ${f1(y - 20 * s)}L${f1(x + 8 * s)} ${f1(y - 11 * s)}M${f1(x + 4 * s)} ${f1(y - 11 * s)}L${f1(x + 11 * s)} ${f1(y)}" stroke="#5eead4" stroke-opacity=".45" stroke-width=".8" fill="none"/>`
    const firs = (x0: number, x1: number, y: number, s0: number, s1: number, seed: number, step = 13) => {
      const r = rng(seed)
      let s = ''
      for (let x = x0; x < x1; x += step * (0.5 + r()))
        s += fir(x, y + 1, s0 + r() * (s1 - s0), r() < 0.5 ? '#062a22' : '#0a3a2e')
      return s
    }
    const flk = tile(
      260,
      320,
      scatter(260, 320, 20, 3, (r) => circ(0, 0, 0.5 + r() * 0.9, '#eafff8', `opacity="${f1(0.3 + r() * 0.6)}"`)),
    )
    {
      const { w, h } = L.title
      o.title =
        stars(w, h, 80, 3) +
        L.title.gaps
          .map(([a, c], g) => {
            const n = Math.max(1, Math.round((c - a) / 120)),
              q = (c - a) / n
            return rep(n, (i) =>
              cur(
                a + i * q - 10,
                0,
                q + 20,
                h,
                i + g,
                ['ac-a', 'ac-b', 'ac-c'][(i + g) % 3],
                14 + i * 3,
                -i * 4 - g * 3,
                0.85,
                0.78,
              ),
            )
          })
          .join('') +
        cur(0, 0, L.title.gaps[0][0], h, 4, 'ac-c', 21, -4, 0.3, 0.7) +
        cur(L.title.gaps[1][1], 0, w - L.title.gaps[1][1], h, 2, 'ac-a', 23, -9, 0.3, 0.7) +
        svg(w, h, firs(0, w, h, 0.12, 0.26, 5, 9))
    }
    if (L.side) {
      const { w, h, rows, head, icons, tail, inner } = L.side
      o.side =
        plate(L.side, flk, { T: 34, op: 0.7, sway: 8, run }) +
        (icons
          ? cur(-6, head, w + 12, h * 0.6, 0, 'ac-a', 19, 0, 0.5, 0.8)
          : cur(-10, head, w * 0.7, h * 0.6, 0, 'ac-a', 19, 0, 0.5, 0.8) +
            cur(w * 0.36, head, w * 0.7, h * 0.52, 2, 'ac-b', 23, -7, 0.45, 0.8) +
            cur(w * 0.1, head + h * 0.3, w * 0.8, h * 0.45, 3, 'ac-c', 27, -13, 0.34, 0.8))
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.edge
        b += line(
          icons ? 8 : 10,
          y - 1,
          w - 10,
          y - 1,
          r.live ? '#5eead4' : '#2a7a68',
          0.9,
          `opacity="${r.live ? 0.55 : 0.4}"`,
        )
        if (r.live) e += cur(w - 24, r.y + 2, 22, r.h - 6, i, 'ac-c', 11 + i * 3, -i * 4, 0.95, 0.85, 7)
        if (r.active) e += cur(icons ? 0 : w * 0.36, r.y, icons ? w : w * 0.64, r.h, 1, 'ac-a', 13, -2, 0.5, 0.8)
      })
      if (tail > 46) {
        const gy = inner,
          s = icons ? 0.5 : Math.min(1, tail / 112),
          cx = icons ? w / 2 : w * 0.64
        b +=
          firs(icons ? 4 : 0, icons ? w : w * 0.46, gy - 12, 0.5 * s + 0.2, 1.35 * s, 9, icons ? 14 : 15) +
          firs(w * 0.86, w + 6, gy - 12, 0.5 * s + 0.2, 1.1 * s, 12, 13) +
          path(`M0 ${gy}V${gy - 10}Q${w * 0.3} ${gy - 18} ${w * 0.62} ${gy - 13}T${w} ${gy - 15}V${gy}z`, '#d6f5ea') +
          path(`M0 ${gy}V${gy - 3}Q${w * 0.4} ${gy - 11} ${w} ${gy - 5}V${gy}z`, '#9fd8c6')
        b += `<g transform="translate(${f1(cx)} ${gy - 12}) scale(${f1(s * 100) / 100})"><path d="M-36 0L-4-46 30 0z" fill="#e8a24a"/><path d="M-4-46L30 0H6z" fill="#b8742a"/><path d="M-20 0L-4-30 8 0z" fill="#ffe9b0"/><path d="M-4-46L-7-54M-4-46L0-53" stroke="#6a4a2a" stroke-width="2"/></g>`
        e += box(
          cx - 62 * s,
          gy - 12 - 22 * s - 62 * s,
          124 * s,
          124 * s,
          `background:radial-gradient(circle,rgb(255 214 140/.45),transparent 62%);animation:ac-g 9s ease-in-out infinite ${run};will-change:opacity`,
        )
      }
      o.rows = e + svg(w, inner, b)
    }
    if (L.chat) {
      const { w, h } = L.chat
      o.chat =
        plate(L.chat, flk, { T: 30, op: 0.6, sway: 8, run }) +
        cur(-10, 0, w * 0.6, h * 0.62, 1, 'ac-b', 22, -3, 0.34, 0.82) +
        cur(w * 0.34, 0, w * 0.7, h * 0.8, 3, 'ac-a', 26, -11, 0.32, 0.82) +
        cur(w * 0.05, h * 0.4, w * 0.7, h * 0.5, 0, 'ac-c', 29, -17, 0.26, 0.8) +
        cur(w - 16, 0, 18, h, 2, 'ac-c', 17, -5, 0.95, 0.9, 6) +
        svg(w, h, firs(0, w, h, 0.2, 0.45, 21, 11))
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        x0 = free + 6,
        by = low + 26
      const ww = w - x0
      o.status =
        stars(w, low, 20, 31) +
        cur(x0 - 20, low - 6, ww * 0.5, by - low + 6, 0, 'ac-a', 17, 0, 0.8, 0.85) +
        cur(x0 + ww * 0.42, low - 6, ww * 0.6, by - low + 6, 2, 'ac-b', 21, -6, 0.8, 0.85) +
        svg(
          w,
          h,
          path(`M${x0 - 40} ${h}Q${x0} ${by + 2} ${x0 + 60} ${by}H${w}V${h}z`, '#04221c', 'opacity=".9"') +
            firs(x0 + 20, x0 + ww * 0.34, by + 1, 0.3, 0.72, 33, 9) +
            firs(x0 + ww * 0.5, w, by + 1, 0.25, 0.6, 37, 9),
        ) +
        `<i style="left:${f1(x0 + 30)}px;top:${by}px;width:${f1(ww - 30)}px;height:${h - by}px;right:auto;bottom:auto;transform:scaleY(-1);opacity:.6">${cur(0, 0, ww * 0.5, h - by, 0, 'ac-a', 17, 0, 0.8, 0.95) + cur(ww * 0.42, 0, ww * 0.55, h - by, 2, 'ac-b', 21, -6, 0.8, 0.95)}</i>` +
        (() => {
          const cx = x0 + ww * 0.43
          return (
            svg(
              w,
              h,
              rect(cx - 13, by - 13, 26, 14, '#3a2a1c') +
                path(`M${cx - 17} ${by - 12}L${cx} ${by - 24}L${cx + 17} ${by - 12}z`, '#d6f5ea') +
                rect(cx + 6, by - 24, 4, 8, '#4a382a') +
                rect(cx - 8, by - 9, 6, 6, '#ffd98a') +
                rect(cx + 3, by - 9, 5, 10, '#6a4a2a') +
                rep(6, (i) =>
                  rect(
                    cx - 9 + (i % 2) * 2,
                    by + 4 + i * 3,
                    5 - i * 0.4,
                    1.2,
                    '#ffd98a',
                    `opacity="${f1(0.7 - i * 0.1)}"`,
                  ),
                ),
            ) +
            box(
              cx - 32,
              by - 34,
              60,
              56,
              `background:radial-gradient(circle,rgb(255 214 140/.35),transparent 65%);animation:ac-g 8s ease-in-out infinite ${run};will-change:opacity`,
            )
          )
        })()
    }
    {
      const { w, h } = L.stage,
        S = strips(L)
      let e = '',
        b = ''
      if (S.t > 5) {
        const n = Math.max(3, Math.round(w / 180)),
          q = w / n
        e += rep(n, (i) =>
          cur(i * q - 12, 0, q + 24, Math.max(S.t, 10), i, ['ac-a', 'ac-b', 'ac-c'][i % 3], 13 + i * 2, -i * 3, 1, 0.9),
        )
      }
      ;[
        [0, S.l],
        [w - S.r, S.r],
      ].forEach(([x, q], i) => {
        if (q < 26) return
        e += `<i style="left:${f1(x)}px;top:0;width:${f1(q)}px;height:${h}px;right:auto;bottom:auto;overflow:hidden">${cur(-10, 0, q + 20, h * 0.78, i * 2, 'ac-a', 18 + i * 4, -i * 5, 0.9, 0.85) + cur(-10, 0, q + 20, h * 0.5, i * 2 + 1, 'ac-b', 23, -8, 0.7, 0.85)}</i>`
        b += firs(x, x + q, h, 0.7, 1.7, 51 + i, 16)
      })
      if (S.b > 5)
        b += firs(
          S.l > 26 ? S.l + 4 : 0,
          S.l > 26 ? w - S.r - 4 : w,
          h + 1,
          Math.min(0.2, S.b / 60),
          Math.min(0.5, S.b / 32),
          57,
          9,
        )
      o.stage = plate(L.stage, flk, { T: 30, op: 0.9, sway: 8, run }) + e + svg(w, h, b)
    }
    return o
  },
}
