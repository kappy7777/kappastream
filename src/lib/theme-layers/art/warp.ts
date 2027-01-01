import type { ArtOut, ArtTheme } from './types'
import { rng, f1, svg, lg, rect, circ, line, strips, vid, breathe, edgesOf } from './kit'
export const theme: ArtTheme = {
  rise: (q) => (q.live ? 4.5 * q.k : 0),
  keep: true,
  css: `@keyframes sw-go{0%{transform:translateX(0) scaleX(.04);opacity:0}12%{opacity:.62}70%{opacity:.62}100%{transform:translateX(var(--d)) scaleX(1);opacity:0}}@keyframes sw-tw{0%,100%{opacity:.3}50%{opacity:1}}`,
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      A = '#8c9eff',
      B = '#eef1ff',
      v = vid(L),
      cx = v.x + v.w / 2,
      cy = v.y + v.h / 2,
      R = rng(7)
    let e = ''
    const NS = L.native ? 36 : 48
    for (let i = 0; i < NS; i++) {
      const a = (i / NS) * 6.283 + (R() - 0.5) * 0.09,
        c = Math.cos(a),
        s = Math.sin(a),
        k = Math.min((v.w / 2 + 2) / Math.abs(c || 1e-6), (v.h / 2 + 2) / Math.abs(s || 1e-6)),
        far = Math.min(c > 0 ? (L.W - cx) / c : c < 0 ? -cx / c : 1e9, s > 0 ? (L.H - cy) / s : s < 0 ? -cy / s : 1e9),
        d = Math.max(60, far - k + 50),
        l = 36 + R() * 70,
        T = 7 + R() * 7 + d / 70,
        h = 1 + R() * 1.3
      e += `<i style="left:${f1(cx + c * k)}px;top:${f1(cy + s * k)}px;width:0;height:0;right:auto;bottom:auto;transform:rotate(${f1(a * 57.296)}deg)"><i style="left:0;top:${f1(-h / 2)}px;width:${f1(l)}px;height:${f1(h)}px;right:auto;bottom:auto;transform-origin:0 50%;--d:${f1(d)}px;border-radius:2px;background:linear-gradient(90deg,transparent,rgb(140 158 255/.6) 40%,${B});animation:sw-go ${f1(T)}s cubic-bezier(.5,.1,.8,.6) ${f1(-R() * T)}s infinite ${run};will-change:transform,opacity"></i></i>`
    }
    const g = ['', '', '']
    for (let i = 0; i < 150; i++)
      g[i % 3] += circ(R() * L.W, R() * L.H, 0.4 + R() * R() * 1.2, B, `opacity="${f1(0.35 + R() * 0.65)}"`)
    o.back = g
      .map(
        (q, i) =>
          `<i style="inset:0;animation:sw-tw ${9 + i * 4}s ease-in-out ${-i * 5}s infinite ${run};will-change:opacity">${svg(L.W, L.H, q)}</i>`,
      )
      .join('')
    o.free = e
    {
      const { w, h } = L.title
      o.title = svg(w, h, rect(0, h - 1, w, 1, A, 'opacity=".3"'))
    }
    if (L.side) {
      const { w, rows, inner, icons } = L.side
      let b = '',
        x = ''
      // Live cards: streaks that run outwards from the middle of the lower edge.
      const streaks = ['', '']
      edgesOf(L).forEach((q) => {
        for (const n of [-1, 1])
          for (let k = 0; k < 9; k++) {
            const t = 0.05 + (k + q.R() * 0.5) * 0.1,
              l = (0.05 + t * 0.16) * q.m,
              at = q.cx + n * t * q.m,
              x1 = n > 0 ? at : at - l
            streaks[k % 2] += rect(
              x1,
              q.y - 2.2 - ((k * 37) % 3) * 1.9 * q.k,
              l,
              0.8 + t * 0.7,
              t > 0.5 ? B : A,
              `rx=".6" opacity="${q.o(0.45 + t * 0.5)}"`,
            )
          }
        streaks[0] += circ(q.cx, q.y - 4 * q.k, 1.3, B, `opacity="${q.o(0.9)}"`)
      })
      rows.forEach((r) => {
        if (!r.live) b += rect(icons ? 8 : 10, r.y + r.h - 1, w - (icons ? 16 : 20), 0.8, A, 'opacity=".15"')
        if (r.active) b += rect(0, r.y, w, r.h, 'url(#swa)')
      })
      x += streaks.map((t, i) => (t ? breathe(svg(w, inner, t), 8 + i * 3, -i * 5, run) : '')).join('')
      o.rows =
        svg(
          w,
          inner,
          b,
          lg(
            'swa',
            [
              [0, A, 0.02],
              [1, A, 0.14],
            ],
            'x',
          ),
        ) + x
    }
    {
      const { w, h, v: q } = L.stage,
        S = strips(L),
        R2 = rng(13),
        gs = ['', '']
      for (let i = 0; i < 170; i++) {
        const a = (i / 170) * 6.283 + (R2() - 0.5) * 0.03,
          c = Math.cos(a),
          s = Math.sin(a),
          k = Math.min((q.w / 2 + 1) / Math.abs(c || 1e-6), (q.h / 2 + 1) / Math.abs(s || 1e-6)),
          x0 = q.x + q.w / 2,
          y0 = q.y + q.h / 2,
          l = 3 + R2() * R2() * (S.l > 18 ? 26 : 11)
        gs[i % 2] += line(
          x0 + c * k,
          y0 + s * k,
          x0 + c * (k + l),
          y0 + s * (k + l),
          R2() < 0.3 ? B : A,
          f1(0.8 + R2() * 0.8),
          `opacity="${f1(0.3 + R2() * 0.6)}" stroke-linecap="round"`,
        )
      }
      o.stage = gs.map((t, i) => breathe(svg(w, h, t), 9 + i * 4, -i * 5, run)).join('')
    }
    return o
  },
}
