import type { ArtOut, ArtTheme, Edge } from './types'
import { f1, svg, rep, path, strips, tile, scatter, plate, curveAt } from './kit'
/** The way of a row's plane: straight, and climbing to its end on the active
 *  row, where it is a curve towards `c`. */
const flight = (w: number, edge: number, icons: boolean, live: boolean): { a: number[]; c: number[]; b: number[] } => {
  const y = edge - 3
  return { a: [icons ? 6 : 12, y], c: [w * 0.6, y + 1], b: [w - (live ? 20 : 10), y - 9] }
}
const seam = (q: Edge): ((x: number) => number) => {
  const { a, c, b } = flight(q.cx * 2, q.y + 1, q.k < 1, q.live)
  return q.act ? curveAt([[a, c, b]]) : () => a[1]
}

export const theme: ArtTheme = {
  seam,
  rise: (q) => (q.act && q.live ? 4 : 3),
  keep: true,
  foot: true,
  css: `@keyframes dg-x{from{transform:translateX(0)}to{transform:translateX(var(--x))}}@keyframes dg-bob{0%,100%{transform:translateY(-3px) rotate(-3deg)}50%{transform:translateY(4px) rotate(3deg)}}@keyframes dg-up{0%{transform:translate(0,0) rotate(-74deg)}30%{transform:translate(16px,calc(var(--d)*-.3)) rotate(-92deg)}55%{transform:translate(-10px,calc(var(--d)*-.55)) rotate(-80deg)}80%{transform:translate(12px,calc(var(--d)*-.8)) rotate(-98deg)}100%{transform:translate(0,calc(var(--d)*-1)) rotate(-80deg)}}@keyframes dg-down{0%{transform:translate(0,calc(var(--d)*-1)) rotate(76deg)}30%{transform:translate(-14px,calc(var(--d)*-.7)) rotate(96deg)}60%{transform:translate(12px,calc(var(--d)*-.4)) rotate(78deg)}100%{transform:translate(0,0) rotate(92deg)}}@keyframes dg-turn{to{transform:rotate(360deg)}}@keyframes dg-cl{0%,100%{transform:translateX(-14px)}50%{transform:translateX(16px)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#ff9a76',
      W = '#fff3ec'
    o.back = ''
    // plane pointing right, about 34 long at s=1
    const pl = (s: number, t = 0) =>
      svg(
        40 * s,
        28 * s,
        `<g transform="translate(${20 * s} ${14 * s}) scale(${s})"><path d="M17 0L-15-11-8 0z" fill="#fffaf6"/><path d="M17 0L-15 9-8 0z" fill="${t ? '#ffc9b0' : '#f0c4cc'}"/><path d="M17 0L-8 0-11 6z" fill="${t ? '#d0768a' : '#b7799a'}"/></g>`,
      )
    const trail = (s: number, l = 46) =>
      `<i style="left:${f1(-l * s - 12 * s)}px;top:-.6px;width:${f1(l * s)}px;height:1.2px;right:auto;bottom:auto;background:repeating-linear-gradient(90deg,transparent 0 ${f1(5 * s)}px,rgb(255 210 189/.75) ${f1(5 * s)}px ${f1(10 * s)}px)"></i>`
    const body = (s: number, t: number | undefined, bob = 7) =>
      `<i style="left:0;top:0;width:0;height:0;right:auto;bottom:auto;animation:dg-bob ${bob}s ease-in-out infinite ${run};will-change:transform">${trail(s)}<i style="left:${f1(-20 * s)}px;top:${f1(-14 * s)}px;width:${f1(40 * s)}px;height:${f1(28 * s)}px;right:auto;bottom:auto">${pl(s, t)}</i></i>`
    const cross = (x0: number, x1: number, y: number, s: number, T: number, dl: number, t = 0, op = 1) =>
      `<i style="left:${f1(x0)}px;top:${f1(y)}px;width:0;height:0;right:auto;bottom:auto;--x:${f1(x1 - x0)}px;opacity:${op};animation:dg-x ${T}s linear ${dl}s infinite ${run};will-change:transform">${body(s, t, 6 + s * 3)}</i>`
    const vert = (x: number, hh: number, s: number, T: number, dl: number, dn: number, op = 1, t = 0) =>
      `<i style="left:${f1(x)}px;top:${f1(hh + 30 * s)}px;width:0;height:0;right:auto;bottom:auto;--d:${f1(hh + 70 * s)}px;opacity:${op};animation:${dn ? 'dg-down' : 'dg-up'} ${T}s linear ${dl}s infinite ${run};will-change:transform">${trail(s)}<i style="left:${f1(-20 * s)}px;top:${f1(-14 * s)}px;width:${f1(40 * s)}px;height:${f1(28 * s)}px;right:auto;bottom:auto">${pl(s, t)}</i></i>`
    const cloud = (x: number, y: number, s: number, op = 0.9) =>
      `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(s * 100) / 100})" opacity="${op}"><path d="M-34 8L-24-6-10-2 2-14 16-4 24-7 36 8z" fill="#8a5a98"/><path d="M-34 8L-24-6-18 8zM-10-2L2-14 6 8zM16-4L24-7 22 8z" fill="#b5729c"/><path d="M-24-6L-10-2-18 8zM2-14L16-4 6 8z" fill="#6a4a94"/></g>`
    const peak = (x: number, y: number, ww: number, hh: number, c: string[]) => {
      const [a, b2, d] = c
      return (
        path(`M${f1(x - ww)} ${f1(y)}L${f1(x)} ${f1(y - hh)}L${f1(x + ww)} ${f1(y)}z`, a) +
        path(`M${f1(x)} ${f1(y - hh)}L${f1(x + ww)} ${f1(y)}L${f1(x + ww * 0.12)} ${f1(y)}z`, b2) +
        path(
          `M${f1(x)} ${f1(y - hh)}L${f1(x - ww * 0.3)} ${f1(y - hh * 0.66)}L${f1(x - ww * 0.06)} ${f1(y - hh * 0.58)}L${f1(x + ww * 0.16)} ${f1(y - hh * 0.72)}z`,
          d,
        )
      )
    }
    const CP = [
      ['#6a4a94', '#4a3480', '#ffd2bd'],
      ['#8a5a98', '#63407f', '#ffe2d2'],
      ['#b5627e', '#8a4674', '#fff0e6'],
    ]
    const tree = (x: number, y: number, s: number) =>
      path(`M${f1(x)} ${f1(y - 18 * s)}L${f1(x - 6 * s)} ${f1(y)}H${f1(x + 6 * s)}z`, '#4a3480') +
      path(`M${f1(x)} ${f1(y - 18 * s)}L${f1(x + 6 * s)} ${f1(y)}H${f1(x + 1 * s)}z`, '#35266a')
    const route = (d: string, op = 0.6) =>
      path(d, 'none', `stroke="#ffd2bd" stroke-width="1.100" stroke-dasharray="5 5" opacity="${op}"`)
    const flakes = tile(
      420,
      420,
      scatter(420, 420, 10, 3, (r) => {
        const s = 2 + r() * 3
        return `<path transform="rotate(${(r() * 180) | 0})" d="M${f1(-s)} 0L0 ${f1(-s * 0.7)} ${f1(s)} 0 0 ${f1(s * 0.4)}z" fill="${r() < 0.5 ? '#ffd2bd' : '#ff9a76'}" opacity="${f1(0.3 + r() * 0.4)}"/>`
      }),
    )
    {
      const { w, h } = L.title
      let c = ''
      L.title.gaps.forEach(([a, q], g) => {
        const n = Math.max(1, Math.round((q - a) / 110))
        for (let i = 0; i < n; i++)
          c += cloud(a + ((i + 0.5) * (q - a)) / n, 24 + ((i + g) % 2) * 4, 0.72 + ((i * 3 + g) % 3) * 0.12)
      })
      for (let x = 30; x < w; x += 120) c += cloud(x, h - 1, 0.3, 0.7)
      o.title =
        plate(L.title, flakes, { T: 34, op: 0.7, sway: 9, run }) +
        `<i style="inset:0;animation:dg-cl 34s ease-in-out infinite ${run};will-change:transform">${svg(w, h, c)}</i>` +
        L.title.gaps
          .map(
            ([a, q], g) =>
              `<i style="left:${f1(a)}px;top:0;width:${f1(q - a)}px;height:${h}px;right:auto;bottom:auto;overflow:hidden">${cross(-30, q - a + 80, 15, 0.62, 34 + g * 7, -9 - g * 11, g) + (g ? '' : cross(-30, q - a + 80, 29, 0.46, 47, -31, 1, 0.85))}</i>`,
          )
          .join('')
    }
    if (L.side) {
      const { w, h, rows, head, icons, tail, inner } = L.side
      o.side =
        plate(L.side, flakes, { T: 38, op: 0.6, sway: 9, run }) +
        (icons
          ? vert(w * 0.5, h, 0.5, 64, -20, 0, 0.6)
          : cross(-60, w + 90, head + (h - head) * 0.36, 0.9, 38, -8, 0, 0.5) +
            cross(-60, w + 90, head + (h - head) * 0.62, 0.7, 49, -30, 1, 0.45) +
            vert(w * 0.78, h, 0.7, 70, -40, 0, 0.45))
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const way = flight(w, r.edge, icons, r.live),
          y = way.a[1],
          at = (p: number[]) => `${f1(p[0])} ${f1(p[1])}`
        b += route(`M${at(way.a)}${r.active ? `Q${at(way.c)} ${at(way.b)}` : `H${way.b[0]}`}`, r.live ? 0.75 : 0.28)
        if (r.live) {
          const s = icons ? 0.4 : 0.5
          e += `<i style="left:${f1(w - 12)}px;top:${f1(r.active ? y - 12 : y - 5)}px;width:0;height:0;transform:rotate(${r.active ? -24 : -6}deg)"><i style="left:0;top:0;width:0;height:0;animation:dg-bob ${7 + i}s ease-in-out infinite ${run};will-change:transform"><i style="left:${-20 * s}px;top:${-14 * s}px;width:${40 * s}px;height:${28 * s}px">${pl(s, r.active ? 1 : 0)}</i></i></i>`
        }
        if (r.active) {
          const end = curveAt([[way.a, way.c, way.b]]),
            beam = (from: number, wide: number) =>
              `M${w} ${f1(from)}L${w - wide} ${f1(end(w - wide))}L${w} ${f1(end(w))}z`
          b += path(beam(r.y, 60), A, 'opacity=".14"') + path(beam(r.y + r.h * 0.3, 34), A, 'opacity=".16"')
        }
      })
      if (tail > 46) {
        const gy = inner,
          hh = Math.min(tail * 0.62, 78),
          s = icons ? 0.5 : Math.min(1, tail / 118)
        b += icons
          ? peak(w * 0.3, gy, 26, hh * 0.8, CP[0]) + peak(w * 0.72, gy, 24, hh * 0.6, CP[2])
          : peak(w * 0.16, gy, 52, hh * 0.8, CP[0]) +
            peak(w * 0.44, gy, 58, hh * 1.02, CP[1]) +
            peak(w * 0.9, gy, 50, hh * 0.62, CP[0]) +
            path(`M0 ${gy}V${gy - 12}L${w * 0.3} ${gy - 20}L${w * 0.62} ${gy - 26}L${w} ${gy - 14}V${gy}z`, '#35266a') +
            path(`M${w * 0.62} ${gy - 26}L${w} ${gy - 14}V${gy}H${w * 0.5}z`, '#2a1e58') +
            tree(w * 0.1, gy - 12, 0.9) +
            tree(w * 0.18, gy - 13, 0.7) +
            tree(w * 0.5, gy - 20, 0.8) +
            tree(w * 0.92, gy - 14, 1)
        if (!icons) {
          const mx = w * 0.7,
            my = gy - 24
          b +=
            path(`M${mx - 9} ${my}L${mx - 5} ${my - 34 * s}H${mx + 5}L${mx + 9} ${my}z`, W) +
            path(`M${mx} ${my}V${my - 34 * s}h5l4 ${34 * s}z`, '#e0b4bc') +
            path(`M${mx - 7} ${my - 34 * s}L${mx} ${my - 44 * s}L${mx + 7} ${my - 34 * s}z`, A)
          e += `<i style="left:${f1(mx - 26 * s)}px;top:${f1(my - 37 * s - 26 * s)}px;width:${f1(52 * s)}px;height:${f1(52 * s)}px;animation:dg-turn 26s linear infinite ${run};will-change:transform">${svg(52 * s, 52 * s, `<g transform="translate(${26 * s} ${26 * s}) scale(${s})">${[0, 90, 180, 270].map((a) => `<path transform="rotate(${a})" d="M0 0L-2-24 7-22z" fill="${a % 180 ? '#ffe2d2' : '#ffc9b0'}"/>`).join('')}<circle r="2.500" fill="#8a4674"/></g>`)}</i>`
        }
      }
      o.rows = svg(w, inner, b) + e
    }
    if (L.chat) {
      const { w, h } = L.chat
      let d = `M${w - 4} ${h}`
      for (let y = h; y > 0; y -= 60) d += `q${((y / 60) | 0) % 2 ? 4 : -4}-30 0-60`
      o.chat =
        plate(L.chat, flakes, { T: 36, op: 0.55, sway: 9, run }) +
        vert(w * 0.26, h, 0.8, 62, -14, 0, 0.45) +
        vert(w * 0.66, h, 0.95, 74, -47, 1, 0.4, 1) +
        cross(-60, w + 90, h * 0.44, 0.75, 44, -21, 0, 0.42) +
        svg(
          w,
          h,
          route(d, 0.65) +
            cloud(w * 0.3, h - 2, 0.8, 0.35) +
            cloud(w * 0.84, h - 1, 0.7, 0.35) +
            cloud(w * 0.16, 6, 0.6, 0.25),
        ) +
        vert(w - 6, h, 0.42, 58, -26, 0, 1, 1)
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        x0 = free + 8,
        ww = w - x0,
        gy = h,
        mh = h - low - 2
      const b =
        peak(x0 + ww * 0.1, gy, 44, mh * 0.62, CP[0]) +
        peak(x0 + ww * 0.26, gy, 62, mh * 0.95, CP[1]) +
        peak(x0 + ww * 0.46, gy, 54, mh * 0.7, CP[0]) +
        peak(x0 + ww * 0.63, gy, 66, mh, CP[2]) +
        peak(x0 + ww * 0.84, gy, 56, mh * 0.78, CP[1]) +
        path(
          `M${x0 - 30} ${gy}L${x0 + 30} ${gy - 9}L${x0 + ww * 0.4} ${gy - 5}L${x0 + ww * 0.7} ${gy - 11}L${w} ${gy - 6}V${gy}z`,
          '#2a1e58',
        ) +
        rep(9, (i) => tree(x0 + 30 + (i * ww) / 9.5, gy - 5, 0.5 + ((i * 7) % 4) * 0.12))
      o.status =
        plate(L.status, flakes, { T: 36, op: 0.55, sway: 9, run }) +
        svg(w, h, b) +
        `<i style="left:${f1(x0 - 20)}px;top:${low - 2}px;width:${f1(ww + 20)}px;height:${h - low}px;right:auto;bottom:auto;overflow:hidden">${cross(-30, ww + 110, 11, 0.55, 43, -11, 0) + cross(-30, ww + 110, 24, 0.42, 58, -40, 1, 0.9)}</i>`
    }
    {
      const { w, h } = L.stage,
        S = strips(L)
      let b = '',
        e = ''
      ;[
        [0, S.l],
        [w - S.r, S.r],
      ].forEach(([x, q], i) => {
        if (q < 26) return
        e +=
          vert(x + q * 0.36, h, 0.8, 52 + i * 9, -12 - i * 17, i, 1, 0) +
          vert(x + q * 0.64, h, 0.62, 66, -40 + i * 8, 1 - i, 0.95, 1)
        b +=
          cloud(x + q * 0.5, h * 0.22 + i * 60, 0.8, 0.8) +
          cloud(x + q * 0.4, h * 0.58 - i * 40, 0.6, 0.7) +
          peak(x + q * 0.3, h, q * 0.5, 60, CP[0]) +
          peak(x + q * 0.75, h, q * 0.42, 42, CP[2])
      })
      if (S.t > 9) for (let x = 40; x < w; x += 110) b += cloud(x, S.t - 1, Math.min(0.42, S.t / 34), 0.75)
      if (S.b > 7) for (let x = 90; x < w; x += 130) b += peak(x, h, 30, Math.min(S.b - 1, 14), CP[((x / 130) | 0) % 3])
      if (S.t > 9)
        e += `<i style="left:0;top:0;width:${w}px;height:${S.t}px;right:auto;bottom:auto;overflow:hidden">${cross(-40, w + 90, S.t * 0.5, Math.min(0.5, S.t / 30), 70, -22, 1)}</i>`
      o.stage = plate(L.stage, flakes, { T: 32, op: 0.9, sway: 9, run }) + svg(w, h, b) + e
    }
    return o
  },
}
