import type { ArtOut, ArtTheme } from './types'
import { rng, f1, svg, path, vid, liveAt, breathe } from './kit'
export const theme: ArtTheme = {
  keep: false,
  css: `@keyframes ki-f{0%{opacity:0}16.67%{opacity:1}42%{opacity:0}100%{opacity:0}}@keyframes ki-p{0%,100%{opacity:.55}50%{opacity:.95}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      v = vid(L),
      W = L.W,
      H = L.H
    // A seam: its points with their widths, and how far from the frame it begins.
    const seams: { p: number[][]; s0: number }[] = []
    const walk = (x: number, y: number, a: number, w: number, len: number, seed: number, depth: number, s0 = 0) => {
      const r = rng(seed),
        p = [[x, y, w]]
      let h = a
      const n = Math.ceil(len / 9)
      for (let i = 1; i <= n; i++) {
        h += (r() - 0.5) * 0.62 + (r() < 0.1 ? (r() - 0.5) * 1.1 : 0)
        h += (a - h) * 0.16
        x += Math.cos(h) * 9
        y += Math.sin(h) * 9
        const t = i / n,
          ww = w * (1 - t * 0.55) * (0.72 + r() * 0.5)
        p.push([x, y, ww])
        if (depth && i > 3 && r() < (depth > 1 ? 0.125 : 0.1)) {
          const s = r() < 0.5 ? -1 : 1
          walk(
            x,
            y,
            h + s * (0.6 + r() * 0.6),
            ww * 0.5,
            len * (0.18 + r() * 0.28),
            seed * 7 + i,
            depth - 1,
            s0 + i * 9,
          )
        }
        if (x < -20 || y < -20 || x > W + 20 || y > H + 20) break
      }
      seams.push({ p, s0 })
    }
    // towards a point, for the seams that go to a row
    const to = (x: number, y: number, X: number, Y: number, w: number, seed: number) => {
      const r = rng(seed),
        p = [[x, y, w]],
        n = Math.max(4, Math.ceil(Math.hypot(X - x, Y - y) / 9))
      for (let i = 1; i <= n; i++) {
        const t = i / n,
          k = Math.sin(t * Math.PI)
        p.push([
          x + (X - x) * t + (r() - 0.5) * 5 * k,
          y + (Y - y) * t + (r() - 0.5) * 7 * k + Math.sin(t * 9 + seed) * 3 * k,
          w * (0.75 + r() * 0.45),
        ])
      }
      return p
    }
    ;[
      [v.x, v.y, -2.3],
      [v.x + v.w, v.y, -0.85],
      [v.x + v.w, v.y + v.h, 0.8],
      [v.x, v.y + v.h, 2.35],
    ].forEach(([x, y, a], i) => {
      walk(x, y, a, i === 2 ? 2.8 : 3.6, i === 2 ? 330 : 900, 31 + i * 13, i === 2 ? 1 : 2)
    })
    ;[
      [0.22, 0, -1.75],
      [0.52, 0, -1.4],
      [0.83, 0, -1.3],
      [0.5, 1, 1.75],
      [0.86, 1, 1.45],
    ].forEach(([t, s, a], i) => walk(v.x + v.w * t, s ? v.y + v.h : v.y, a, 2.3, 420, 101 + i * 17, 1))
    ;[
      [0.36, 1],
      [0.8, 1],
    ].forEach(([t], i) => walk(v.x + v.w, v.y + v.h * t, (i - 0.5) * 0.5, 2, 520, 211 + i * 19, 0))
    ;[[0.66], [0.9]].forEach(([t], i) => walk(v.x, v.y + v.h * t, Math.PI + (i - 0.5) * 0.3, 2, 460, 307 + i * 23, 1))
    // splinters: short cracks off the frame
    const R4 = rng(91)
    const spl = (x: number, y: number, a: number) => {
      walk(x, y, a + (R4() - 0.5) * 0.9, 0.9 + R4() * 1.1, 20 + R4() * R4() * 70, (R4() * 9999) | 0, R4() < 0.4 ? 1 : 0)
    }
    for (let i = 0; i < 36; i++) {
      const t = R4()
      if (R4() < 0.64) {
        const top = R4() < 0.5
        spl(v.x + v.w * t, top ? v.y : v.y + v.h, top ? -1.57 : 1.57)
      } else {
        const lf = R4() < 0.55
        spl(lf ? v.x : v.x + v.w, v.y + v.h * t, lf ? 3.14 : 0)
      }
    }
    const lv = liveAt(L)
    lv.forEach((q, i) => {
      const y = q.y - 1.5
      const a = to(v.x, Math.min(v.y + v.h - 20, Math.max(v.y + 14, y + 8)), q.x - 2, y, q.active ? 3.4 : 1.7, 5 + i)
      const n = Math.ceil(((L.side?.w ?? 0) - 10) / 9),
        r = rng(77 + i)
      for (let k = 1; k <= n; k++)
        a.push([
          q.x - 2 - k * 9,
          y + (r() - 0.5) * 1.6,
          (q.active ? 3 : 1.4) * (1 - (k / n) * 0.7) * (0.75 + r() * 0.45),
        ])
      seams.push({ p: a, s0: 0 })
    })
    const poly = (p: number[][]) => {
      let a = '',
        b = ''
      for (let i = 0; i < p.length; i++) {
        const q = p[Math.max(0, i - 1)],
          s = p[Math.min(p.length - 1, i + 1)],
          h = Math.atan2(s[1] - q[1], s[0] - q[0]),
          w = p[i][2] / 2,
          nx = -Math.sin(h) * w,
          ny = Math.cos(h) * w
        a += (i ? 'L' : 'M') + f1(p[i][0] + nx) + ' ' + f1(p[i][1] + ny)
        b = 'L' + f1(p[i][0] - nx) + ' ' + f1(p[i][1] - ny) + b
      }
      return a + b + 'z'
    }
    const ctr = (p: number[][]) => 'M' + p.map((q) => f1(q[0]) + ' ' + f1(q[1])).join('L')
    let body = '',
      hi = ''
    seams.forEach(({ p }) => {
      const d = poly(p)
      body +=
        path(
          d,
          '#000',
          'opacity=".55" stroke="#000" stroke-width="2.400" stroke-linejoin="round" stroke-opacity=".45" transform="translate(0 1.2)"',
        ) + path(d, 'url(#kig)')
      hi += path(
        ctr(p),
        'none',
        `stroke="#fff0c4" stroke-width="${f1(Math.min(1, p[0][2] * 0.26))}" stroke-opacity=".55" transform="translate(-.4 -.6)"`,
      )
    })
    // light: the seams cut into short lengths by their way from the frame; six sets light up one after the other, so a glow runs outwards along every line
    const N = 6,
      BAND = 27,
      g = Array.from({ length: N }, () => ['', ''])
    seams.forEach(({ p, s0 }) => {
      let i = 0
      while (i < p.length - 1) {
        const b = Math.floor((s0 + i * 9) / BAND)
        let k = i
        while (k < p.length - 1 && Math.floor((s0 + k * 9) / BAND) === b) k++
        const q = p.slice(Math.max(0, i - 1), Math.min(p.length, k + 2))
        if (q.length > 1) {
          g[b % N][0] += poly(q)
          g[b % N][1] += ctr(q)
        }
        i = Math.max(k, i + 1)
      }
    })
    o.back =
      `<i style="inset:0;background:radial-gradient(60% 70% at 24% 20%,rgb(60 140 120/.20),transparent),radial-gradient(60% 70% at 82% 84%,rgb(40 110 96/.22),transparent)"></i>` +
      svg(
        W,
        H,
        body,
        `<linearGradient id="kig" gradientUnits="userSpaceOnUse" x2="90" y2="120" spreadMethod="reflect"><stop offset="0" stop-color="#8a5f1c"/><stop offset=".35" stop-color="#e6b95a"/><stop offset=".55" stop-color="#fff0c4"/><stop offset=".75" stop-color="#d09a3a"/><stop offset="1" stop-color="#7a5216"/></linearGradient>`,
      ) +
      breathe(svg(W, H, hi), 9, 0, run) +
      `${g.map(([d, c], k) => `<i style="inset:0;opacity:0;animation:ki-f 7.2s linear ${f1(-7.2 + (k * 7.2) / N)}s infinite ${run};will-change:opacity">${svg(W, H, path(c, 'none', 'stroke="#ffd98a" stroke-width="9" stroke-opacity=".20" stroke-linejoin="round" stroke-linecap="round"') + path(c, 'none', 'stroke="#ffe7b0" stroke-width="4" stroke-opacity=".34" stroke-linejoin="round" stroke-linecap="round"') + path(d, '#fff6da'))}</i>`).join('')}`
    if (L.side) {
      const { w, rows } = L.side,
        ac = rows.find((r) => r.active)
      o.rows = ac
        ? `<i style="left:0;top:${f1(ac.y)}px;width:${w}px;height:${f1(ac.h)}px;background:linear-gradient(0deg,rgb(230 185 90/.18),transparent 72%);animation:kk-bre 12s ease-in-out infinite ${run};will-change:opacity"></i>`
        : ''
    }
    return o
  },
}
