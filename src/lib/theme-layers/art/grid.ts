import type { ArtOut, ArtTheme } from './types'
import { rng, f1, halo, svg, lg, rep, rect, path, line } from './kit'
export const theme: ArtTheme = {
  keep: false,
  foot: true,
  css: `@keyframes sg-zoom{to{transform:scale(1.16)}}@keyframes sg-a{0%,100%{opacity:.72}50%{opacity:1}}@keyframes sg-sun{0%,100%{transform:translateY(0)}50%{transform:translateY(5px)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      lo = L.play === 'live' ? 1 : 0.45,
      P = '#ff4fd8',
      C = '#5ab8ff'
    const W = L.W,
      H = L.H,
      v = { x: L.stage.x + L.stage.v.x, y: L.stage.y + L.stage.v.y, w: L.stage.v.w, h: L.stage.v.h },
      cx = v.x + v.w / 2,
      cy = v.y + v.h / 2
    // lines to the vanishing point, cut off at the frame by what lies on top of them
    const rays = (() => {
      let d = ''
      const add = (x: number, y: number) => {
        d += `M${f1(x)} ${f1(y)}L${f1(cx + (x - cx) * 0.12)} ${f1(cy + (y - cy) * 0.12)}`
      }
      const R = 1.9,
        n = 22
      for (let i = 0; i <= n; i++) {
        const X = cx + (i / n - 0.5) * v.w * R * 2.2
        add(X, cy - v.h * R * 1.1)
        add(X, cy + v.h * R * 1.1)
      }
      for (let i = 1; i < 14; i++) {
        const Y0 = cy + (i / 14 - 0.5) * v.h * R * 2.2
        add(cx - v.w * R * 1.1, Y0)
        add(cx + v.w * R * 1.1, Y0)
      }
      return d
    })()
    const rings = (() => {
      let d = ''
      for (let k = -1; k < 9; k++) {
        const s = Math.pow(1.16, k),
          a = (v.w / 2) * s,
          b = (v.h / 2) * s
        d += `M${f1(cx - a)} ${f1(cy - b)}h${f1(2 * a)}v${f1(2 * b)}h${f1(-2 * a)}z`
      }
      return d
    })()
    const room = (x: number, y: number, op: number, id: string) =>
      `<i style="left:${f1(-x)}px;top:${f1(-y)}px;width:${W}px;height:${H}px;right:auto;bottom:auto;opacity:${f1(op * 100) / 100}">${svg(W, H, path(rays, 'none', `stroke="url(#sgr${id})" stroke-width="1.1"`), `<linearGradient id="sgr${id}" gradientUnits="userSpaceOnUse" x2="0" y2="${H}"><stop offset="0" stop-color="${C}"/><stop offset=".5" stop-color="#a05cff"/><stop offset="1" stop-color="${P}"/></linearGradient>`)}<i style="left:0;top:0;width:${W}px;height:${H}px;right:auto;bottom:auto;transform-origin:${f1(cx)}px ${f1(cy)}px;animation:sg-zoom 19s linear infinite ${run};will-change:transform">${svg(W, H, path(rings, 'none', `stroke="url(#sgq${id})" stroke-width="1.2" vector-effect="non-scaling-stroke"`), `<linearGradient id="sgq${id}" gradientUnits="userSpaceOnUse" x2="0" y2="${H}"><stop offset="0" stop-color="${C}"/><stop offset=".5" stop-color="#a05cff"/><stop offset="1" stop-color="${P}"/></linearGradient>`)}</i></i>`
    const tube = (d: string, c: string, w = 1.8) =>
      `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w * 6}" stroke-opacity=".10" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w * 2.8}" stroke-opacity=".3" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="${f1(w * 0.4)}" stroke-linecap="round"/>`
    const breathe = (body: string, T = 14, dl = 0) =>
      `<i style="inset:0;opacity:${lo}"><i style="inset:0;animation:sg-a ${T}s ease-in-out ${dl}s infinite ${run};will-change:opacity">${body}</i></i>`
    const hills = (x0: number, x1: number, y: number, hh: number, seed: number) => {
      const r = rng(seed)
      let x = x0
      const p = [[x0, y]]
      while (x < x1) {
        x += 14 + r() * 18
        p.push([Math.min(x, x1), y - hh * (0.25 + 0.75 * r()) * (p.length % 2 ? 1 : 0.45)])
      }
      p.push([x1, y])
      const d = 'M' + p.map((q) => f1(q[0]) + ' ' + f1(q[1])).join('L') + 'z'
      let wr = ''
      for (let i = 1; i < p.length - 1; i++)
        wr += `M${f1(p[i][0])} ${f1(p[i][1])}L${f1(p[i][0] - 5)} ${y}M${f1(p[i][0])} ${f1(p[i][1])}L${f1(p[i][0] + 8)} ${y}`
      return (
        path(d, '#0d0520') +
        path(wr, 'none', `stroke="${C}" stroke-opacity=".45" stroke-width=".8"`) +
        path(
          'M' +
            p
              .slice(1, -1)
              .map((q) => f1(q[0]) + ' ' + f1(q[1]))
              .join('L'),
          'none',
          `stroke="${C}" stroke-width="1.3"`,
        )
      )
    }
    const sun = (x: number, y: number, r: number, id: string) =>
      `<defs><clipPath id="sgc${id}"><rect x="${f1(x - r)}" y="${f1(y - r)}" width="${f1(2 * r)}" height="${f1(r * 1.02)}"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="${f1(x - r)}" y="${f1(y + r * (0.07 + i * 0.19))}" width="${f1(2 * r)}" height="${f1(r * (0.13 - i * 0.018))}"/>`).join('')}</clipPath></defs><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="url(#sgs${id})" clip-path="url(#sgc${id})"/>`
    const sd = (id: string) =>
      lg('sgs' + id, [
        [0, '#ffe08a'],
        [0.45, '#ff8a5c'],
        [1, P],
      ])
    o.back = ``
    {
      const { w, h } = L.title
      let t = ''
      L.title.gaps.forEach(([a, c], g) => {
        const m = (a + c) / 2,
          q = (c - a) * 0.42
        t +=
          tube(`M${f1(m - q)} 13H${f1(m + q)}`, g ? P : C, 1.7) +
          tube(`M${f1(m - q * 0.72)} 24H${f1(m + q * 0.72)}`, g ? C : P, 1.7)
      })
      o.title =
        `<i style="inset:0;background:linear-gradient(rgb(60 70 210/.05),rgb(26 10 51/.07))"></i>` +
        room(L.title.x, L.title.y, 0.5, 't') +
        breathe(svg(w, h, t)) +
        svg(w, h, tube(`M0 ${h - 1.5}H${w}`, P, 1.3)).replace('<svg', `<svg style="opacity:${lo}"`)
    }
    if (L.side) {
      const { w, rows, icons, tail, inner } = L.side
      o.side =
        `<i style="inset:0;background:linear-gradient(90deg,rgb(60 70 210/.04),rgb(230 60 200/.04))"></i>` +
        room(L.side.x, L.side.y, 0.26, 's')
      let b = '',
        e = ''
      rows.forEach((r, _i) => {
        const y = r.y + r.h
        if (r.active)
          b +=
            rect(0, r.y, w, r.h, 'url(#sga)') +
            rep(r.h / 5, (k) => rect(0, r.y + k * 5, w, 1, '#0a0418', 'opacity=".16"'))
        else if (r.live) b += rect(w - 70, r.y + 2, 70, r.h - 4, 'url(#sgl)')
        b += rect(
          icons ? 6 : 8,
          y - 1,
          w - (icons ? 12 : 16),
          1,
          r.live ? P : '#5a3cc8',
          `opacity="${r.live ? 0.55 : 0.3}"`,
        )
        if (r.live) e += tube(`M${w - 5} ${r.y + 9}V${y - 9}`, r.active ? P : C, 1.8)
      })
      if (tail > 46) {
        const gy = inner - Math.min(30, tail * 0.26),
          r = icons ? 22 : Math.min(48, tail * 0.4),
          x = w / 2
        b += rect(0, inner - tail + 2, w, tail, 'url(#sgk)')
        const fl =
          rep(6, (i) => rect(0, gy + Math.pow(i / 5, 1.7) * (inner - gy), w, 1, P, `opacity="${f1(0.25 + i * 0.1)}"`)) +
          rep(icons ? 6 : 13, (i) => {
            const n = icons ? 5 : 12,
              q = i / n - 0.5
            return line(x + q * w * 0.6, gy, x + q * w * 2.6, inner, P, 1, 'opacity=".5"')
          })
        e += `</svg>`
        const sunL = `<i style="left:0;top:0;width:${w}px;height:${inner}px;opacity:${lo}"><i style="inset:0;animation:sg-sun 40s ease-in-out infinite ${run};will-change:transform">${svg(w, inner, sun(x, gy - r * 0.55, r, 'a'), sd('a'))}</i></i>`
        o.rows =
          svg(
            w,
            inner,
            b,
            lg(
              'sga',
              [
                [0, P, 0.16],
                [1, C, 0.06],
              ],
              'x',
            ) +
              lg(
                'sgl',
                [
                  [0, C, 0],
                  [1, C, 0.16],
                ],
                'x',
              ) +
              lg('sgk', [
                [0, P, 0],
                [1, P, 0.16],
              ]),
          ) +
          `<i style="left:0;top:0;width:${w}px;height:${inner}px;opacity:${lo}"><svg width="${w}" height="${inner}">` +
          e +
          `</i>` +
          sunL +
          svg(
            w,
            inner,
            rect(0, gy, w, inner - gy, '#0d0520') +
              fl +
              hills(-6, w * 0.36, gy + 0.5, r * 0.62, 5) +
              hills(w * 0.64, w + 6, gy + 0.5, r * 0.72, 8) +
              rect(0, gy, w, 1.4, C),
          )
      } else
        o.rows =
          svg(
            w,
            inner,
            b,
            lg(
              'sga',
              [
                [0, P, 0.16],
                [1, C, 0.06],
              ],
              'x',
            ) +
              lg(
                'sgl',
                [
                  [0, C, 0],
                  [1, C, 0.16],
                ],
                'x',
              ),
          ) + `<i style="left:0;top:0;width:${w}px;height:${inner}px;opacity:${lo}">${svg(w, inner, e)}</i>`
    }
    if (L.chat) {
      const { w, h } = L.chat
      o.chat =
        `<i style="inset:0;background:linear-gradient(270deg,rgb(60 70 210/.04),rgb(230 60 200/.04))"></i>` +
        room(L.chat.x, L.chat.y, 0.2, 'c') +
        breathe(svg(w, h, tube(`M3.500 8V${h - 8}`, P, 1.6) + tube(`M${w - 3.5} 8V${h - 8}`, C, 1.6)), 17)
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        x0 = free + 6,
        gy = h - 12
      o.status =
        `<i style="inset:0;background:linear-gradient(rgb(230 60 200/.1),rgb(26 10 51/.06))"></i>` +
        room(L.status.x, L.status.y, 0.42, 'b') +
        `<i style="left:0;top:0;width:${w}px;height:${low + 2}px;right:auto;bottom:auto;background:linear-gradient(rgb(20 8 40/.25),rgb(20 8 40/.25))"></i>` +
        `<i style="inset:0;opacity:${lo}">${svg(w, h, sun(x0 + (w - x0) * 0.5, gy - 8, Math.min(34, gy - low - 2), 'b') + rect(x0, gy, w - x0, h - gy, '#12051f', 'opacity=".8"') + hills(x0, x0 + (w - x0) * 0.44, gy, h * 0.34, 15) + hills(x0 + (w - x0) * 0.56, w, gy, h * 0.36, 19) + tube(`M${x0} ${gy}H${w}`, P, 1.2), sd('b'))}</i>` +
        svg(w, h, tube(`M0 1.500H${w}`, P, 1.2)).replace('<svg', `<svg style="opacity:${lo}"`)
    }
    {
      const { v: q } = L.stage
      const g = Math.min(70, Math.max(14, Math.max(q.x, q.y) * 1.4))
      o.stage =
        `<i style="inset:0;background:linear-gradient(rgb(40 20 90/.15),rgb(60 14 70/.18))"></i>` +
        room(L.stage.x, L.stage.y, 0.85, 'g') +
        halo(q, f1(g), '255 79 216', 0.42, { T: 16, run })
    }
    return o
  },
}
