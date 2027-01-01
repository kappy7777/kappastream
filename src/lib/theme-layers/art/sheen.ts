import type { ArtOut, ArtTheme, Edge } from './types'
import { f1, svg, rect, path, tile, scatter, plate, vid, rowsOf, raised } from './kit'
import type { Box } from '../layout'
const seam = raised((_, q) => 3.4 * q.k)

export const theme: ArtTheme = {
  seam,
  rise: (q) => (q.live ? 3.4 * q.k : 0),
  keep: true,
  css: `@keyframes gs-g{0%,100%{opacity:.04}50%{opacity:1}}:root[data-layers=sheen] .theme-backdrop>i:nth-child(1){display:none}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#f5c542',
      B = '#fff3c4',
      v = vid(L),
      W = L.W,
      H = L.H
    const weave = (x: number, y: number, w: number, h: number, i = 5, am = 2.2, p = 14) => {
      let d = ''
      const ed = (x0: number, y0: number, len: number, vert: number) => {
        const n = Math.max(1, Math.round(len / p)),
          q = len / n
        for (const s of [1, -1]) {
          d += `M${f1(x0)} ${f1(y0)}`
          for (let k = 0; k < n; k++) {
            const a = (k % 2 ? -1 : 1) * s * am * 1.8
            d += vert ? `q${f1(a)} ${f1(q / 2)} 0 ${f1(q)}` : `q${f1(q / 2)} ${f1(a)} ${f1(q)} 0`
          }
        }
      }
      ed(x + i, y + i, w - 2 * i, 0)
      ed(x + i, y + h - i, w - 2 * i, 0)
      ed(x + i, y + i, h - 2 * i, 1)
      ed(x + w - i, y + i, h - 2 * i, 1)
      return d
    }
    const box2 = (x: number, y: number, w: number, h: number, i: number) =>
      `M${f1(x + i)} ${f1(y + i)}h${f1(w - 2 * i)}v${f1(h - 2 * i)}h${f1(-(w - 2 * i))}z`
    const bars = [L.title, L.side, L.chat, L.status].filter((b) => b !== null)
    let d = '',
      fine = ''
    bars.forEach((b) => {
      d += weave(b.x, b.y, b.w, b.h)
      fine += box2(b.x, b.y, b.w, b.h, 1.5) + box2(b.x, b.y, b.w, b.h, 9)
    })
    d += weave(v.x - 7, v.y - 7, v.w + 14, v.h + 14, 2.5, 1.8, 12)
    // guilloche: waves that keep to each bar
    let gl = ''
    bars.forEach((b) => {
      const st = b.h > 200 ? 0 : 1,
        k = st ? Math.floor((b.h - 24) / 7) : Math.floor((b.w - 24) / 9)
      for (let i = 0; i < k; i++) {
        if (st) {
          const y = b.y + 13 + i * 7
          gl += `M${f1(b.x + 12)} ${f1(y)}`
          for (let x = 0; x < b.w - 60; x += 48) gl += `q12 ${i % 2 ? -4 : 4} 24 0t24 0`
        } else {
          const x = b.x + 14 + i * 9
          gl += `M${f1(x)} ${f1(b.y + 12)}`
          for (let y = 0; y < b.h - 70; y += 56) gl += `q${i % 2 ? -5 : 5} 14 0 28t0 28`
        }
      }
    })
    const art = (c: string, o1: number, o2: number, o3: number) =>
      svg(
        W,
        H,
        path(gl, 'none', `stroke="${c}" stroke-width=".7" opacity="${o3}"`) +
          path(fine, 'none', `stroke="${c}" stroke-width=".8" opacity="${o2}"`) +
          path(d, 'none', `stroke="${c}" stroke-width="1" opacity="${o1}"`),
      )
    const rule = (q: Edge) => {
      const y = q.y - 3.4 * q.k,
        gold = `stroke="${A}" stroke-width=".9"`,
        loz = (x: number, s: number) =>
          `M${f1(x - s * 1.5)} ${f1(y)}L${f1(x)} ${f1(y - s)} ${f1(x + s * 1.5)} ${f1(y)} ${f1(x)} ${f1(y + s)}z`,
        arm = (dy: number, a: number, b: number) =>
          [-1, 1]
            .map((n) => `M${f1(q.cx + n * a * q.m)} ${f1(y + dy)}L${f1(q.cx + n * b * q.m)} ${f1(y + dy)}`)
            .join('')
      return [
        path(arm(-1.5, 0.1, 0.86) + arm(1.5, 0.1, 0.86), 'none', `${gold} stroke-opacity="${q.o(0.6)}"`) +
          path(loz(q.cx, 3.4 * q.k), 'none', `${gold} stroke-opacity="${q.o(0.9)}"`),
        path(loz(q.cx, 1.8 * q.k), B, `opacity="${q.o(0.95)}"`) +
          path(loz(q.cx - q.m * 0.93, 1.8 * q.k) + loz(q.cx + q.m * 0.93, 1.8 * q.k), A, `opacity="${q.o(0.8)}"`),
        path(arm(0, 0.12, 0.5), 'none', `stroke="${B}" stroke-width=".9" stroke-opacity="${q.o(0.8)}"`),
      ]
    }
    o.back =
      art(A, 0.26, 0.18, 0.07) +
      (
        [
          [path(d, 'none', `stroke="${B}" stroke-width="1" opacity=".85"`), 19, 0],
          [path(fine, 'none', `stroke="${B}" stroke-width=".8" opacity=".6"`), 25, -9],
          [path(gl, 'none', `stroke="${B}" stroke-width=".7" opacity=".15"`), 31, -17],
        ] as [string, number, number][]
      )
        .map(
          ([q, T, dl]) =>
            `<i style="inset:0;animation:gs-g ${T}s ease-in-out ${dl}s infinite ${run};will-change:opacity">${svg(W, H, q)}</i>`,
        )
        .join('')
    const dt = tile(
        320,
        360,
        scatter(
          320,
          360,
          26,
          5,
          (r) =>
            `<path d="M0-1.600L.8 0 0 1.600-.8 0z" transform="rotate(${(r() * 180) | 0}) scale(${f1(0.4 + r() * 0.8)})" fill="${r() < 0.5 ? B : A}" opacity="${f1(0.35 + r() * 0.6)}"/>`,
        ),
      ),
      p = (r: Box, q: number) => plate(r, dt, { T: 40, op: q, run, sway: 15 })
    o.title = p(L.title, 0.8)
    if (L.side) {
      o.side = p(L.side, 0.6)
      const { w, rows, inner, icons } = L.side
      let b = ''
      rows.forEach((r) => {
        if (r.live) b += rect(icons ? 8 : 12, r.edge - 3.5, w - (icons ? 16 : 24), 0.7, A, 'opacity=".5"')
      })
      o.rows = rowsOf(L, { line: A, wash: 'rgb(245 197 66/.13)', run, seam, live: rule }) + svg(w, inner, b)
    }
    if (L.chat) o.chat = p(L.chat, 0.5)
    if (L.status) o.status = p(L.status, 0.6)
    o.stage = p(L.stage, 0.9)
    return o
  },
}
