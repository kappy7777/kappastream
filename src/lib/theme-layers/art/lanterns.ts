import type { ArtOut, ArtTheme } from './types'
import { rng, f1, breathe, svg, lg, rep, circ, path, line, strips, raised, fieldOf, outline } from './kit'
const seam = raised((t) => 6 - 4 * (1 - t * t))

export const theme: ArtTheme = {
  seam,
  rise: (q) => (q.live ? 4 : 0),
  keep: true,
  css: `@keyframes il-rise{0%{transform:translate(0,0)}25%{transform:translate(10px,calc(var(--d)*-.25))}50%{transform:translate(-6px,calc(var(--d)*-.5))}75%{transform:translate(9px,calc(var(--d)*-.75))}100%{transform:translate(0,calc(var(--d)*-1))}}@keyframes il-glow{0%,100%{opacity:.7}50%{opacity:1}}@keyframes il-fl{0%,100%{transform:translateX(-14px)}50%{transform:translateX(16px)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused'
    o.back = ''
    const defs =
      lg('ilp', [
        [0, '#ff9a4a'],
        [0.5, '#ffc477'],
        [1, '#fff0cc'],
      ]) +
      lg('ilo', [
        [0, '#3a3a6a'],
        [1, '#24244c'],
      ])
    // sky lantern, 24 x 30, open at the bottom
    const sky = (x: number, y: number, s: number, op = 1) =>
      `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(s * 100) / 100})" opacity="${op}"><path d="M-9-15Q0-19 9-15L11 4Q10 12 7 14H-7Q-10 12-11 4z" fill="url(#ilp)"/><path d="M-9-15Q0-12 9-15M-4-16.500Q-6 0-4 14M4-16.500Q6 0 4 14" fill="none" stroke="#c8662a" stroke-opacity=".45" stroke-width=".8"/><ellipse cy="13" rx="7" ry="2" fill="#fff8e0"/></g>`
    const rise = (x: number, s: number, hh: number, T: number, dl: number, op: number) =>
      `<i style="left:${f1(x - 34 * s)}px;top:${f1(hh + 6)}px;width:${f1(68 * s)}px;height:${f1(68 * s)}px;right:auto;bottom:auto;--d:${f1(hh + 76 * s)}px;opacity:${op};animation:il-rise ${T}s linear ${dl}s infinite ${run};will-change:transform"><i style="inset:0;background:radial-gradient(circle,rgb(255 170 90/.5),transparent 62%)"></i>${svg(68 * s, 68 * s, sky(34 * s, 34 * s, s), defs)}</i>`
    const many = (
      x0: number,
      x1: number,
      hh: number,
      n: number,
      s0: number,
      s1: number,
      op: number,
      seed: number,
      T0 = 52,
    ) => {
      const r = rng(seed)
      return rep(n, (i) => {
        const s = s0 + r() * (s1 - s0),
          T = (T0 * (0.75 + r() * 0.6)) / (0.7 + s * 0.4)
        return rise(x0 + ((i + 0.2 + r() * 0.6) * (x1 - x0)) / n, s, hh, f1(T), f1(-r() * T), op)
      })
    }
    // round hanging lantern
    const paper = (x: number, y: number, r: number, lit: number, c = '#ff6a4a') =>
      `<g transform="translate(${f1(x)} ${f1(y)})">${lit ? `<circle r="${f1(r * 2.1)}" fill="#ff9a4a" opacity=".16"/>` : ''}<ellipse rx="${f1(r)}" ry="${f1(r * 0.86)}" fill="${lit ? c : 'url(#ilo)'}"/>${[-0.6, -0.2, 0.2, 0.6].map((k) => `<ellipse rx="${f1(Math.abs(r * k))}" ry="${f1(r * 0.86)}" fill="none" stroke="${lit ? '#ffe0a8' : '#5a5a90'}" stroke-opacity=".5" stroke-width=".7"/>`).join('')}${lit ? `<ellipse rx="${f1(r * 0.5)}" ry="${f1(r * 0.5)}" fill="#ffe9c4" opacity=".55"/>` : ''}<rect x="${f1(-r * 0.42)}" y="${f1(-r * 1.02)}" width="${f1(r * 0.84)}" height="${f1(r * 0.24)}" rx="1" fill="${lit ? '#ffd98a' : '#4a4a7a'}"/><rect x="${f1(-r * 0.42)}" y="${f1(r * 0.78)}" width="${f1(r * 0.84)}" height="${f1(r * 0.24)}" rx="1" fill="${lit ? '#ffd98a' : '#4a4a7a'}"/><path d="M0 ${f1(r)}v${f1(r * 0.7)}" stroke="${lit ? '#ffb060' : '#4a4a7a'}" stroke-width="1.500"/></g>`
    const CS = ['#ff6a4a', '#ff8f3a', '#e8506a', '#ffb04a']
    {
      const { w, h } = L.title,
        R = rng(3)
      o.title =
        svg(
          w,
          h,
          rep(60, () => circ(R() * w, R() * (h - 4), 0.4 + R() * 0.6, '#dfe2ff', `opacity="${f1(0.2 + R() * 0.6)}"`)),
        ) +
        L.title.gaps
          .map(
            ([p, c], i) =>
              `<i style="left:${f1(p)}px;top:0;width:${f1(c - p)}px;height:${h}px;right:auto;bottom:auto;overflow:hidden">${many(8, c - p - 8, h, i ? 2 : 4, 0.3, 0.5, 0.8, 7 + i * 5, 38)}</i>`,
          )
          .join('')
    }
    if (L.side) {
      const { w, h, rows, icons, inner } = L.side
      o.side = many(icons ? 8 : 16, w - 14, h, icons ? 3 : 8, 0.4, icons ? 0.55 : 0.8, icons ? 0.55 : 0.42, 17, 60)
      let b = '',
        e = ''
      const lamps = ['', '']
      rows.forEach((r, _i) => {
        const y = r.edge
        if (!r.live) b += line(icons ? 8 : 10, y - 1, w - 10, y - 1, '#6a70e0', 0.8, 'opacity=".16"')
        if (r.live) {
          // a string of tiny lanterns, hung from edge to edge
          const x0 = icons ? 5 : 10,
            m = w / 2 - x0,
            n = icons ? 3 : 7,
            sag = (t: number) => y - 7 + (1 - t * t) * 4,
            o2 = (q: number) => f1(Math.min(1, q * (r.active ? 1.2 : 0.85)) * 100) / 100
          b += path(
            `M${x0} ${f1(y - 7)}Q${f1(w / 2)} ${f1(y + 1)} ${f1(w - x0)} ${f1(y - 7)}`,
            'none',
            `stroke="#ffc477" stroke-width=".8" stroke-opacity="${o2(0.55)}"`,
          )
          for (let k = 0; k < n; k++) {
            const t = ((k + 0.5) / n) * 2 - 1,
              x = w / 2 + t * m,
              ly = sag(t) + 1,
              lamp =
                circ(x, ly + 2.4, 5, '#ffaa5a', `opacity="${o2(0.2)}"`) +
                `<rect x="${f1(x - 1.7)}" y="${f1(ly)}" width="3.4" height="4.4" rx="1.3" fill="#ffd9a0" opacity="${o2(0.95)}"/>`
            lamps[k % 2] += lamp
          }
        }
      })
      const field = fieldOf(L, seam)
      if (field)
        e = `<i style="inset:0;animation:il-glow 10s ease-in-out infinite ${run};will-change:opacity">${svg(
          w,
          inner,
          path(outline(field.points), 'url(#ilw)'),
          '<linearGradient id="ilw"><stop offset=".4" stop-color="#ffb464" stop-opacity="0"/><stop offset="1" stop-color="#ffb464" stop-opacity=".16"/></linearGradient>',
        )}</i>`
      o.rows =
        svg(w, inner, b, defs) +
        lamps.map((t, i) => (t ? breathe(svg(w, inner, t), 9 + i * 4, -i * 5, run) : '')).join('') +
        e
    }
    if (L.chat) {
      const { w, h } = L.chat
      o.chat =
        many(16, w - 16, h, 7, 0.4, 0.8, 0.42, 27, 60) +
        svg(w, h, line(w - 4.5, 0, w - 4.5, h, '#8a7a5a', 0.8, 'opacity=".6"')) +
        [0, 1]
          .map(
            (k) =>
              `<i style="inset:0;animation:il-glow ${9 + k * 3}s ease-in-out ${-k * 5}s infinite ${run};will-change:opacity">${svg(
                w,
                h,
                rep(h / 44, (i) => (i % 2 === k ? paper(w - 4.8, 22 + i * 44, 3.8, 1, CS[i % 4]) : '')),
                defs,
              )}</i>`,
          )
          .join('')
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        R = rng(33)
      let g = ''
      for (let i = 0; i < 26; i++) {
        const x = R() * w,
          y = h - 2 - R() * R() * 18
        g += path(`M${f1(x)} ${f1(y)}q8-1.600 16 0t16 0`, 'none', 'stroke="#ffc477" stroke-opacity=".2"')
      }
      o.status =
        many(20, w - 20, h, 8, 0.34, 0.6, 0.4, 43, 34) +
        `<i style="left:${f1(free)}px;top:${f1(low)}px;width:${f1(w - free)}px;height:${f1(h - low)}px;right:auto;bottom:auto;overflow:hidden">${many(10, w - free - 10, h - low, 4, 0.3, 0.46, 0.75, 49, 24)}</i><i style="inset:0;animation:il-fl 23s ease-in-out infinite ${run};will-change:transform">${svg(w, h, g)}</i>`
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L)
      let e = ''
      if (S.l > 26) e += many(4, S.l - 4, h, 4, 0.55, 0.95, 0.95, 51, 46)
      if (S.r > 26) e += many(w - S.r + 4, w - 4, h, 4, 0.55, 0.95, 0.95, 57, 46)
      if (S.b > 9)
        e += `<i style="left:0;top:${f1(v.y + v.h)}px;width:${w}px;height:${f1(S.b)}px;right:auto;bottom:auto;overflow:hidden">${many(10, w - 10, S.b, 9, 0.2, 0.3, 0.8, 61, 16)}</i>`
      if (S.t > 9)
        e += `<i style="left:0;top:0;width:${w}px;height:${f1(S.t)}px;right:auto;bottom:auto;overflow:hidden">${many(10, w - 10, S.t, 9, 0.2, 0.3, 0.8, 67, 16)}</i>`
      o.stage = e
    }
    return o
  },
}
