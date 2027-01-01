import type { ArtOut, ArtTheme, Edge, Seam } from './types'
import { rng, f1, path, strips, tile, scatter, plate, drift, rowsOf, circ } from './kit'
import type { Box } from '../layout'

/** The waves under the rows: what they travel per round, and its seconds. The
 *  marker of the active row goes along with them (theme-layers.css). */
export const WAVE = { w: 74, T: 13 }
const HALF = WAVE.w / 2

/** The crest `crest` draws: curves of half a wave, up and down in turn. */
const seam: Seam = (q) => (x) => {
  if (!q.live) return q.y + 1
  const n = Math.floor(x / HALF),
    t = x / HALF - n
  return q.y - 3.6 * q.k + (n % 2 ? 1 : -1) * 2 * t * (1 - t) * 5 * q.k
}

export const theme: ArtTheme = {
  seam,
  drift: WAVE.w,
  keep: true,
  css: `@keyframes ct-a{0%,100%{transform:translateY(-5px)}50%{transform:translateY(6px)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      B = '#ffb3a6',
      W = '#9fe0f5'
    const crest = (w: number, y: number, a: number) => {
      let d = `M0 ${f1(y)}`
      for (let x = 0; x < w; x += HALF) d += `q${HALF / 2} ${x % WAVE.w ? a : -a} ${HALF} 0`
      return d
    }
    // No water where the active row's field ends on the crest, or begins there.
    const active = L.side?.rows.findIndex((r) => r.active) ?? -1
    const dry = (i: number) => active >= 0 && (i === active || i === active - 1)
    const surf = (q: Edge, w: number) =>
      (dry(q.i) ? '' : path(crest(w, q.y - 3.6 * q.k, 5 * q.k) + `V${f1(q.y + 1)}H0z`, B, `opacity="${q.o(0.2)}"`)) +
      path(crest(w, q.y - 3.6 * q.k, 5 * q.k), 'none', `stroke="${B}" stroke-width="1.2" stroke-opacity="${q.o(0.85)}"`)
    const foot = (q: Edge) => [
      '',
      [0.22, 0.5, 0.78]
        .map((t, n) =>
          circ(q.cx + (t * 2 - 1) * q.m, q.y - 7.5 * q.k - (n % 2) * 2, 1.1, '#fff', `opacity="${q.o(0.7)}"`),
        )
        .join(''),
      [0.36, 0.64].map((t) => circ(q.cx + (t * 2 - 1) * q.m, q.y - 9 * q.k, 0.9, W, `opacity="${q.o(0.8)}"`)).join(''),
    ]
    o.back = ''
    const lap = (r: Box, w: number, h: number, op = 0.6) =>
        `<i style="left:0;top:${f1(h - 15)}px;width:${f1(w)}px;height:15px;right:auto;bottom:auto;overflow:hidden;opacity:${op}"><i style="inset:0;animation:ct-a 13s ease-in-out infinite ${run};will-change:transform">${drift({ x: r.x, y: 0, w, h: 60 }, lt2, { T: 29, op: 1, run })}</i></i>`,
      lt2 = tile(
        220,
        60,
        `<path d="M0 9q27-6 55 0t55 0t55 0t55 0V60H0z" fill="rgb(255 179 166/.16)"/><path d="M0 9q27-6 55 0t55 0t55 0t55 0" fill="none" stroke="${B}" stroke-opacity=".7" stroke-width="1.2"/>`,
      )
    const bub = tile(
        460,
        520,
        scatter(460, 520, 62, 5, (r) => {
          const q = 0.7 + r() * r() * 3.4
          return `<circle r="${f1(q)}" fill="rgb(255 255 255/.06)" stroke="${r() < 0.35 ? B : W}" stroke-opacity="${f1(0.45 + r() * 0.5)}" stroke-width=".8"/><circle cx="${f1(-q * 0.32)}" cy="${f1(-q * 0.32)}" r="${f1(q * 0.28)}" fill="#fff" opacity=".8"/>`
        }),
      ),
      bb = (r: Box, op: number, T = 24) => plate(r, bub, { T, op, sway: 12, run, anim: 'kk-rise' })
    const lt = (() => {
      let s = ''
      const R = rng(3)
      for (let y = 4; y < 60; y += 8)
        s += path(
          `M0 ${y}q40 ${f1(5 + R() * 4)} 80 0t80 0t80 0`,
          'none',
          `stroke="${y % 16 ? W : B}" stroke-opacity="${f1(0.15 + R() * 0.3)}" stroke-width="1.3"`,
        )
      return tile(240, 60, s)
    })()
    o.title =
      drift(L.title, lt, { T: 33, op: 0.7, run }) +
      drift(L.title, lt, { T: 49, op: 0.5, run, dir: -1 }) +
      bb(L.title, 0.6)
    if (L.side) {
      o.side =
        bb(L.side, 0.6) +
        `<i style="left:0;top:0;width:${L.side.w}px;height:44px;right:auto;bottom:auto;overflow:hidden">${drift({ ...L.side, h: 44 }, lt, { T: 37, op: 0.35, run })}</i>` +
        lap(L.side, L.side.w, L.side.h)
      o.rows = rowsOf(L, { line: B, run, live: foot, flow: { ...WAVE, draw: surf } })
    }
    if (L.chat)
      o.chat =
        bb(L.chat, 0.46, 28) +
        `<i style="left:0;top:0;width:${L.chat.w}px;height:60px;right:auto;bottom:auto;overflow:hidden">${drift({ ...L.chat, h: 60 }, lt, { T: 41, op: 0.25, run })}</i>` +
        lap(L.chat, L.chat.w, L.chat.h, 0.5)
    if (L.status) o.status = bb(L.status, 0.55) + lap(L.status, L.status.w, L.status.h)
    o.stage = bb(L.stage, 0.95, 20) + (strips(L).b > 8 ? lap(L.stage, L.stage.w, L.stage.h, 0.8) : '')
    return o
  },
}
