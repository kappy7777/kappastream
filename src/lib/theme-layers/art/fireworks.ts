import type { ArtOut, ArtTheme, Edge, Rng } from './types'
import { rng, f1, svg, box, lg, rep, rect, circ, path, line, strips, tile, scatter, plate } from './kit'
import type { Box } from '../layout'
/** The bunting under a row: how far it hangs between two of its `n` pins. */
const SAG = 1.3
const pins = (w: number, icons: boolean): { x: number; n: number; each: number } => {
  const x = icons ? 6 : 10,
    n = icons ? 3 : 13
  return { x, n, each: (w - 2 * x) / n }
}
const seam = (q: Edge): ((x: number) => number) => {
  const { x: from, n, each } = pins(q.cx * 2, q.k < 1)
  return (x) => {
    const t = (x - from) / each,
      s = t > 0 && t < n ? t % 1 : 0
    return q.live ? q.y - 1 + 4 * s * (1 - s) * SAG : q.y + 1
  }
}

export const theme: ArtTheme = {
  seam,
  keep: true,
  foot: true,
  css: `@keyframes ny-burst{0%,8%{transform:scale(.04);opacity:0}12%{opacity:1}34%{transform:scale(1);opacity:.95}58%{transform:scale(1.1) translateY(4px);opacity:0}100%{transform:scale(1.1);opacity:0}}@keyframes ny-rocket{0%{transform:translateY(0);opacity:0}2%{opacity:1}10%{transform:translateY(calc(var(--d)*-1));opacity:1}11%,100%{transform:translateY(calc(var(--d)*-1));opacity:0}}@keyframes ny-a{0%,100%{opacity:1}50%{opacity:.35}}@keyframes ny-b{0%,100%{opacity:.35}50%{opacity:1}}@keyframes ny-sp{0%,100%{transform:scale(.8) rotate(0);opacity:.75}50%{transform:scale(1.1) rotate(40deg);opacity:1}}@keyframes ny-rf{0%,8%{opacity:0}20%{opacity:.6}50%,100%{opacity:0}}`,
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      G = '#ffd166',
      CS = ['#ffd166', '#ff6b8b', '#6fd8ff', '#b48bff', '#7ee8a0', '#fff1c7']
    o.back = ''
    const bsvg = (r: number, c: string, c2: string, n: number, seed: number) => {
      const R = rng(seed)
      let s = ''
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + R() * 0.12,
          q = r * (0.82 + R() * 0.18),
          cs = Math.cos(a),
          sn = Math.sin(a)
        s +=
          line(
            r + cs * q * 0.34,
            r + sn * q * 0.34,
            r + cs * q * 0.86,
            r + sn * q * 0.86,
            c,
            f1(Math.max(0.7, r * 0.028)),
            'stroke-linecap="round" opacity=".85"',
          ) +
          circ(r + cs * q, r + sn * q, f1(Math.max(0.8, r * 0.045)), c2) +
          (i % 2 ? circ(r + cs * q * 0.55, r + sn * q * 0.55, f1(Math.max(0.6, r * 0.03)), c2, 'opacity=".9"') : '')
      }
      return svg(2 * r, 2 * r, s)
    }
    const burst = (x: number, y: number, r: number, k: number, T: number, dl: number, seed = 1) =>
      `<i style="left:${f1(x - r)}px;top:${f1(y - r)}px;width:${f1(2 * r)}px;height:${f1(2 * r)}px;right:auto;bottom:auto;opacity:0;animation:ny-burst ${T}s cubic-bezier(.1,.6,.3,1) ${dl}s infinite ${run};will-change:transform,opacity">${bsvg(r, CS[k % 6], CS[(k + 5) % 6], r < 14 ? 11 : r < 30 ? 16 : 22, seed + k)}</i>`
    const rocket = (x: number, y0: number, d: number, T: number, dl: number) =>
      `<i style="left:${f1(x - 1.5)}px;top:${f1(y0)}px;width:3px;height:26px;right:auto;bottom:auto;--d:${f1(d)}px;opacity:0;border-radius:2px;background:linear-gradient(#fff1c7,rgb(255 209 102/.7) 30%,transparent);animation:ny-rocket ${T}s cubic-bezier(.2,.6,.4,1) ${dl}s infinite ${run};will-change:transform,opacity"></i>`
    const show = (
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      n: number,
      r0: number,
      r1: number,
      T0: number,
      seed: number,
    ) => {
      const R = rng(seed)
      return rep(n, (i) =>
        burst(
          x0 + ((i + 0.15 + R() * 0.7) * (x1 - x0)) / n,
          y0 + R() * (y1 - y0),
          r0 + R() * (r1 - r0),
          (i * 5 + seed) % 6,
          f1(T0 * (0.8 + R() * 0.5)),
          f1(-R() * T0),
          seed + i * 3,
        ),
      )
    }
    const dust = tile(
        260,
        340,
        scatter(260, 340, 42, 7, (r) =>
          circ(0, 0, 0.5 + r() * 0.9, r() < 0.7 ? G : '#fff1c7', `opacity="${f1(0.4 + r() * 0.6)}"`),
        ),
      ),
      conf = tile(
        320,
        460,
        scatter(
          320,
          460,
          24,
          9,
          (r) =>
            `<rect x="-2" y="-1" width="${f1(3 + r() * 2)}" height="${f1(1.6 + r() * 1.6)}" rx=".5" transform="rotate(${(r() * 180) | 0})" fill="${CS[(r() * 6) | 0]}" opacity="${f1(0.6 + r() * 0.4)}"/>`,
        ),
      )
    const fall = (r: Box, op: number) =>
      plate(r, dust, { T: 28, op, run }) + plate(r, conf, { T: 19, op, sway: 9, run })
    const lie = (x0: number, x1: number, y: number, hh: number, r: Rng, step: number) => {
      let s = ''
      for (let x = x0; x < x1; x += step * (0.5 + r()))
        s += `<rect x="${f1(x)}" y="${f1(y - 1.6 - r() * hh)}" width="${f1(3 + r() * 2)}" height="1.800" rx=".5" transform="rotate(${((r() - 0.5) * 70) | 0} ${f1(x)} ${f1(y)})" fill="${CS[(r() * 6) | 0]}" opacity=".9"/>`
      return s
    }
    const ribbon = (x: number, y: number, l: number, c: string, k: number) => {
      let d = `M${f1(x)} ${f1(y)}`
      for (let i = 0; i < l / 12; i++) d += `q${(i + k) % 2 ? 7 : -7} 6 0 12`
      return path(d, 'none', `stroke="${c}" stroke-width="2" opacity=".85" stroke-linecap="round"`)
    }
    const lamps = (x0: number, x1: number, y: number, step: number, k: number) => {
      let s = '',
        i = 0
      for (let x = x0; x < x1; x += step, i++)
        if (i % 2 === k)
          s +=
            circ(x, y + Math.sin(i * 1.05) * 2, 5.5, G, 'opacity=".22"') +
            circ(x, y + Math.sin(i * 1.05) * 2, 1.8, '#fff1c7')
      return s
    }
    {
      const { w, h } = L.title,
        R = rng(3)
      let b = rep(70, () =>
        circ(R() * w, R() * (h - 8), 0.4 + R() * 0.7, '#dfe8ff', `opacity="${f1(0.2 + R() * 0.6)}"`),
      )
      let d = `M0 ${h - 7}`
      for (let x = 0; x < w; x += 36) d += 'q18 8 36 0'
      b += path(d, 'none', 'stroke="#b8923a" stroke-width="1.300"')
      for (let x = 18; x < w; x += 72)
        b += `<path transform="translate(${x} ${h - 3})" d="M0-5l1.400 3 3.300.300-2.500 2.200.700 3.200L0 2l-2.900 1.700.700-3.200-2.500-2.200 3.300-.300z" fill="${G}"/>`
      o.title =
        fall(L.title, 0.7) +
        svg(w, h, b) +
        [0, 1]
          .map(
            (k) =>
              `<i style="inset:0;animation:${k ? 'ny-b' : 'ny-a'} 8s ease-in-out infinite ${run};will-change:opacity">${svg(w, h, lamps(0, w, h - 5, 18, k))}</i>`,
          )
          .join('') +
        L.title.gaps.map(([a, c], i) => show(a + 20, c - 20, 12, 22, i ? 2 : 4, 11, 17, 13, 5 + i * 9)).join('')
    }
    if (L.side) {
      const { w, h, rows, head, icons, tail, inner } = L.side,
        R = rng(11)
      o.side =
        fall(L.side, icons ? 0.6 : 0.55) +
        (icons
          ? show(12, w - 12, head + 300, h - 120, 2, 14, 22, 15, 21)
          : show(30, w - 30, head + 30, h - 110, 4, 26, 48, 17, 21)) +
        svg(w, h, ribbon(4, head, h * 0.3, CS[1], 0) + ribbon(w - 5, head + 20, h * 0.2, CS[2], 1))
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.y + r.h
        const { x, n, each: q } = pins(w, icons)
        let d = `M${x} ${y - 2}`
        for (let k = 0; k < n; k++) d += `q${f1(q / 2)} ${r.live ? 2 * SAG : 1.2} ${f1(q)} 0`
        b += path(
          d,
          'none',
          `stroke="${r.live ? G : '#4a62b8'}" stroke-width="${r.live ? 1.2 : 0.8}" opacity="${r.live ? 0.8 : 0.5}"`,
        )
        if (r.live)
          b += rep(n, (k) =>
            k % 2 ? path(`M${f1(x + k * q)} ${y - 2}l2.500 4 2.500-4z`, CS[(k + i) % 6], 'opacity=".9"') : '',
          )
        if (r.live) e += burst(w - 13, r.y + 15, icons ? 10 : 13, i * 2, 9, -i * 4 - 1, 31)
        if (r.active) {
          const sx = w - 8,
            sy = y - 7
          e += `<i style="left:${f1(sx - 9)}px;top:${f1(sy - 9)}px;width:18px;height:18px;animation:ny-sp 5s ease-in-out infinite ${run};will-change:transform,opacity">${svg(
            18,
            18,
            rep(12, (k) => {
              const a = (k / 12) * 6.283,
                arm = k % 2 ? 8.5 : 5
              return line(
                9 + Math.cos(a) * 1.5,
                9 + Math.sin(a) * 1.5,
                9 + Math.cos(a) * arm,
                9 + Math.sin(a) * arm,
                k % 3 ? G : '#fff',
                0.9,
                'stroke-linecap="round"',
              )
            }) + circ(9, 9, 1.7, '#fff'),
          )}</i>`
          b += line(icons ? 10 : 52, y - 5, sx, sy, '#b8923a', 1.5) + rect(0, 0, 0, 0, 'none')
          e += box(
            w - 90,
            r.y,
            90,
            r.h,
            `background:radial-gradient(ellipse at 88% 85%,rgb(255 209 102/.3),transparent 70%);animation:ny-a 6s ease-in-out infinite ${run};will-change:opacity`,
          )
        }
      })
      if (tail > 46) {
        b += rect(0, inner - tail * 0.7, w, tail * 0.7, 'url(#nyf)') + lie(0, w, inner, 5, R, icons ? 3 : 4)
        e += icons ? '' : show(30, w - 30, inner - tail * 0.8, inner - tail * 0.35, 3, 18, 30, 15, 95)
      }
      o.rows =
        svg(
          w,
          inner,
          b,
          lg('nyf', [
            [0, G, 0],
            [1, G, 0.14],
          ]),
        ) + e
    }
    if (L.chat) {
      const { w, h } = L.chat
      o.chat =
        fall(L.chat, 0.5) +
        `<i style="inset:0;opacity:.4">${show(34, w - 30, 40, h - 40, 5, 24, 42, 19, 41)}</i>` +
        svg(
          w,
          h,
          ribbon(4, 0, h * 0.5, CS[0], 0) +
            ribbon(w - 5, 30, h * 0.7, CS[1], 1) +
            ribbon(w - 4, h * 0.62, h * 0.4, CS[2], 0) +
            ribbon(3, h * 0.6, h * 0.4, CS[3], 1) +
            lie(0, w, h, 4, rng(45), 5),
        )
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        R = rng(51),
        x0 = free + 6,
        by = h - 16
      let b = '',
        win = ''
      const q = (x: number, bw: number, bh: number) => {
        b += rect(x, by - bh, bw, bh, '#101a40') + rect(x, by - bh, bw, 1, '#4a62b8', 'opacity=".7"')
        for (let yy = by - bh + 3; yy < by - 2; yy += 5)
          for (let xx = x + 2.5; xx < x + bw - 3; xx += 5)
            if (R() < 0.42)
              win += rect(xx, yy, 2.2, 2.6, R() < 0.8 ? '#ffe0a0' : '#bfe0ff', `opacity="${f1(0.4 + R() * 0.6)}"`)
      }
      for (let x = x0; x < w - 4;) {
        const bw = 10 + R() * 20
        q(x, bw, 6 + R() * (by - low - 12) * (0.3 + 0.7 * Math.sin(((x - x0) / (w - x0)) * 3.14)))
        x += bw + R() * 3
      }
      b = path(`M${x0 - 40} ${by}H${w}V${h}H${x0 - 40}z`, '#0a1230', 'opacity=".85"') + b
      let rf = ''
      for (let x = x0; x < w - 8; x += 9 + R() * 12)
        rf +=
          rect(
            x,
            by + 2 + R() * 4,
            3 + R() * 6,
            1.4,
            R() < 0.5 ? '#ffe0a0' : '#7f9ae8',
            `opacity="${f1(0.2 + R() * 0.45)}"`,
          ) + rect(x + 3, by + 7 + R() * 4, 3 + R() * 5, 1.2, '#ffe0a0', `opacity="${f1(0.1 + R() * 0.3)}"`)
      const bs = [
        [0.14, 11, 14],
        [0.34, 15, 11],
        [0.55, 10, 16],
        [0.74, 14, 12.5],
        [0.92, 11, 15],
      ]
      o.status =
        fall(L.status, 0.5) +
        `<i style="left:0;top:${low - 1}px;width:${w}px;height:${h - low}px;right:auto;bottom:auto;overflow:hidden">${bs.map(([t, r, T], i) => burst(x0 + (w - x0) * t, r + 3 + (i % 2) * 4, r + 3, i * 2 + 1, T, -i * 3.1, 61)).join('')}</i>` +
        svg(w, h, b) +
        `<i style="inset:0;animation:ny-a 9s ease-in-out infinite ${run};will-change:opacity">${svg(w, h, win)}</i>` +
        svg(w, h, rf) +
        bs
          .map(
            ([t, , T], i) =>
              `<i style="left:${f1(x0 + (w - x0) * t - 18)}px;top:${by + 1}px;width:36px;height:14px;right:auto;bottom:auto;opacity:0;background:radial-gradient(ellipse,${CS[(i * 2 + 1) % 6]},transparent 70%);animation:ny-rf ${T}s linear ${-i * 3.1}s infinite ${run};will-change:opacity"></i>`,
          )
          .join('') +
        svg(w, h, lie(0, free, h, 3, R, 9))
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        R = rng(71)
      let b = '',
        e = ''
      if (S.t > 3) b += lie(v.x + 2, v.x + v.w - 4, v.y, Math.min(3, S.t * 0.3), R, S.t > 8 ? 6 : 9)
      if (S.b > 3) b += lie(0, w, h, Math.min(4, S.b * 0.4), R, 7)
      ;[
        [0, S.l],
        [w - S.r, S.r],
      ].forEach(([x, q], i) => {
        if (q < 26) return
        for (let k = 0; k < 5; k++) {
          const T = 12 + k * 2.3 + i,
            dl = -(k * 3.7 + i * 2),
            bx = x + q * (0.3 + (0.4 * ((k * 7 + i * 3) % 5)) / 4),
            yy = h * (0.1 + k * 0.15)
          e +=
            rocket(bx, h, h - yy, T, dl) + burst(bx, yy, Math.min(q * 0.46, 22 + (k % 3) * 6), k + i * 2, T, dl, 81 + k)
        }
        b +=
          lie(x, x + q, h, 7, R, 2.6) +
          ribbon(x + q * 0.12, 0, 70, CS[i], 0) +
          ribbon(x + q * 0.86, 0, 110, CS[i + 2], 1)
      })
      o.stage = fall(L.stage, 0.95) + e + svg(w, h, b)
    }
    return o
  },
}
