import type { ArtOut, ArtTheme } from './types'
import { f1, svg, rep, rect, circ, path, line, text, strips, tile, scatter, plate } from './kit'
export const theme: ArtTheme = {
  keep: true,
  foot: true,
  css: `@keyframes ar-tape{to{transform:translateX(-360px)}}@keyframes ar-spin{to{transform:rotate(360deg)}}@keyframes ar-ping{0%{transform:scale(.2);opacity:.9}100%{transform:scale(1);opacity:0}}@keyframes ar-hit{0%{opacity:1}55%{opacity:.18}100%{opacity:.1}}@keyframes ar-ptr{0%,100%{transform:translateY(0)}30%{transform:translateY(calc(var(--d)*.6))}55%{transform:translateY(calc(var(--d)*.35))}80%{transform:translateY(var(--d))}}@keyframes ar-lv{0%,100%{transform:scaleX(.5)}25%{transform:scaleX(.9)}50%{transform:scaleX(.62)}75%{transform:scaleX(1)}}`,
  draw(L) {
    const o: ArtOut = {},
      run = L.play === 'live' ? 'running' : 'paused',
      A = '#ffb020',
      B = '#ffd580'
    o.back = ''
    const ping = (x: number, y: number, r: number, T: number, dl: number) =>
      `<i style="left:${f1(x - r)}px;top:${f1(y - r)}px;width:${r * 2}px;height:${r * 2}px;right:auto;bottom:auto;border:1.3px solid ${B};border-radius:50%;animation:ar-ping ${T}s ease-out ${dl}s infinite ${run};will-change:transform,opacity"></i>`
    const mono = 'style="font-family:ui-monospace,monospace"'
    const strip = tile(
      200,
      300,
      scatter(200, 300, 44, 5, (r) => {
        const l = 3 + r() * r() * 34
        return `<path d="M0 0h${f1(l)}" stroke="${r() < 0.2 ? B : A}" stroke-width="${r() < 0.3 ? 2 : 1.2}" opacity="${f1(0.25 + r() * 0.6)}"/>`
      }),
    )
    {
      const { w, h } = L.title
      let tape = ''
      for (let x = 0; x <= 760; x += 6) {
        const k = x / 6
        tape += line(
          x,
          h - 4,
          x,
          h - (k % 10 === 0 ? 15 : k % 5 === 0 ? 11 : 8),
          A,
          k % 10 === 0 ? 1.4 : 0.8,
          `opacity="${k % 10 === 0 ? 0.95 : 0.5}"`,
        )
        if (k % 10 === 0)
          tape += text(x + 3, h - 18, String((k * 3) % 360).padStart(3, '0'), 9, B, mono + ' opacity=".85"')
      }
      o.title =
        L.title.gaps
          .map(
            ([a, c]) =>
              `<i style="left:${f1(a)}px;top:0;width:${f1(c - a)}px;height:${h}px;right:auto;bottom:auto;overflow:hidden"><i style="left:0;top:0;width:760px;height:${h}px;right:auto;bottom:auto;animation:ar-tape 46s linear infinite ${run};will-change:transform">${svg(760, h, tape)}</i>${svg(c - a, h, path(`M${f1((c - a) / 2 - 5)} 4h10l-5 8z`, B) + line((c - a) / 2, 12, (c - a) / 2, h - 4, B, 1.2, 'opacity=".8"'))}</i>`,
          )
          .join('') +
        svg(
          w,
          h,
          rep(w / 8, (i) => line(i * 8, h, i * 8, h - (i % 5 ? 2.5 : 5), A, 1, 'opacity=".55"')),
        )
    }
    const scope = (cx: number, cy: number, r: number, _o2 = 1) => {
      let s =
        circ(cx, cy, r, '#140d02', 'opacity=".55"') +
        [1, 0.66, 0.33]
          .map((k) => circ(cx, cy, r * k, 'none', `stroke="${A}" stroke-opacity=".45" stroke-width="1"`))
          .join('') +
        line(cx - r, cy, cx + r, cy, A, 0.8, 'opacity=".35"') +
        line(cx, cy - r, cx, cy + r, A, 0.8, 'opacity=".35"')
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * 6.283,
          q = i % 3 ? 0.95 : 0.9
        s += line(
          cx + Math.cos(a) * r * q,
          cy + Math.sin(a) * r * q,
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          A,
          1,
          'opacity=".7"',
        )
      }
      return s
    }
    if (L.side) {
      const { w, h, rows, head, icons, tail, inner } = L.side
      o.side =
        plate({ ...L.side, h: h }, strip, { T: 40, op: icons ? 0.22 : 0.2, run }) +
        svg(
          w,
          h,
          rep(h / 8, (i) => line(w - 1, i * 8, w - (i % 5 ? 3 : 6), i * 8, A, 0.9, 'opacity=".5"')) +
            line(0, head - 0.5, w, head - 0.5, A, 1, 'opacity=".4"'),
        )
      let b = '',
        e = ''
      rows.forEach((r, i) => {
        const y = r.y + r.h,
          cy = r.y + r.h / 2
        b += rep(icons ? 5 : 20, (k) => rect((icons ? 8 : 10) + k * 10, y - 1, 5, 1, A, 'opacity=".3"'))
        if (r.active) {
          const q = 7
          b += path(
            `M${w - 8 - q} ${r.y + 5}h${q}v${q}M${w - 8 - q} ${y - 6}h${q}v${-q}M${5 + q} ${r.y + 5}h${-q}v${q}M${5 + q} ${y - 6}h${-q}v${-q}`,
            'none',
            `stroke="${B}" stroke-width="1.600"`,
          )
        }
        if (r.live) {
          const bx = icons ? w - 8 : w - 11,
            by = icons ? r.y + 8 : r.y + 12
          b += circ(bx, by, 2.6, B)
          e += ping(bx, by, r.active ? 15 : 11, 4.5, -i * 2)
        } else
          b += path(`M${w - 11} ${cy - 3.5}l3.500 3.500-3.500 3.500-3.500-3.500z`, 'none', `stroke="${A}" opacity=".4"`)
      })
      if (tail > 46) {
        const r = icons ? 22 : Math.min(tail * 0.44, (w - 60) / 2),
          cx = w / 2,
          cy = inner - r - 10
        b += scope(cx, cy, r)
        e += `<i style="left:${f1(cx - r)}px;top:${f1(cy - r)}px;width:${f1(2 * r)}px;height:${f1(2 * r)}px;border-radius:50%;background:conic-gradient(from 0deg,transparent 0 250deg,rgb(255 176 32/.08) 290deg,rgb(255 213 128/.6) 359deg,transparent 360deg);animation:ar-spin 8s linear infinite ${run};will-change:transform"></i>`
        ;[
          [0.5, 0.3],
          [-0.35, 0.55],
          [0.15, -0.62],
          [-0.6, -0.25],
          [0.72, -0.1],
        ]
          .slice(0, icons ? 3 : 5)
          .forEach(([x, y], _i) => {
            const a = (Math.atan2(x, -y) / 6.283 + 1) % 1
            e += `<i style="left:${f1(cx + x * r - 3)}px;top:${f1(cy + y * r - 3)}px;width:6px;height:6px;border-radius:50%;background:${B};box-shadow:0 0 6px ${A};animation:ar-hit 8s linear ${f1(-(1 - a) * 8)}s infinite ${run};will-change:opacity"></i>`
          })
        if (!icons)
          b +=
            text(8, inner - 8, 'RNG 40', 8.5, A, mono + ' opacity=".7"') +
            text(w - 44, inner - 8, 'BRG 214', 8.5, A, mono + ' opacity=".7"')
      }
      o.rows = svg(w, inner, b) + e
    }
    if (L.chat) {
      const { w, h } = L.chat
      const lad = (x: number, dir: number) =>
        rep(h / 9, (i) => line(x, i * 9, x + dir * (i % 5 ? 3.5 : 7.5), i * 9, A, 1, `opacity="${i % 5 ? 0.4 : 0.85}"`))
      o.chat =
        plate(L.chat, strip, { T: 34, op: 0.24, run }) +
        svg(w, h, lad(0, 1) + lad(w, -1)) +
        [
          [1, 1],
          [w - 9, -1],
        ]
          .map(
            ([x, d], i) =>
              `<i style="left:${x}px;top:30px;width:8px;height:8px;right:auto;bottom:auto;--d:${h - 90}px;animation:ar-ptr ${48 + i * 13}s ease-in-out ${-i * 20}s infinite ${run};will-change:transform">${svg(8, 8, path(d > 0 ? 'M8 0L0 4l8 4z' : 'M0 0l8 4-8 4z', B))}</i>`,
          )
          .join('')
    }
    if (L.status) {
      const { w, h, free, low } = L.status,
        x0 = free + 10,
        y0 = low + 3,
        hh = h - y0 - 6,
        x1 = w - 124
      const tr = (seed: number, amp: number) => {
        let d = 'M0 ' + f1(hh / 2)
        for (let x = 0; x <= 480; x += 4) {
          const pk = Math.max(0, Math.cos((((x % 240) - 70) / 240) * 6.283 * 3.1)) ** 14 * amp
          d += `L${x} ${f1(hh * 0.72 - pk * hh * 0.6 + (Math.sin(x * 1.7 + seed) * 0.5 + Math.sin(x * 0.61) * 0.5) * 2)}`
        }
        return d
      }
      let b =
        rect(x0, y0, x1 - x0, hh, '#140d02', 'opacity=".4" rx="3"') +
        rep((x1 - x0) / 24, (i) => line(x0 + i * 24, y0, x0 + i * 24, y0 + hh, A, 0.5, 'opacity=".22"')) +
        rep(4, (i) => line(x0, y0 + (i * hh) / 4, x1, y0 + (i * hh) / 4, A, 0.5, 'opacity=".22"'))
      b += rep(3, (i) =>
        rect(x1 + 14, y0 + 4 + (i * hh) / 3, w - x1 - 30, hh / 3 - 8, '#140d02', 'opacity=".5" rx="2"'),
      )
      o.status =
        plate(L.status, strip, { T: 38, op: 0.16, run }) +
        svg(w, h, b) +
        `<i style="left:${f1(x0)}px;top:${f1(y0)}px;width:${f1(x1 - x0)}px;height:${f1(hh)}px;right:auto;bottom:auto;overflow:hidden">${(
          [
            [3, 1, 17, A],
            [8, 0.6, 26, B],
          ] as [number, number, number, string][] as [number, number, number, string][]
        )
          .map(
            ([s, a, T, c]) =>
              `<i style="left:0;top:0;width:${f1(x1 - x0 + 260)}px;height:${f1(hh)}px;right:auto;bottom:auto;animation:ar-tr ${T}s linear infinite ${run};will-change:transform">${svg(
                x1 - x0 + 260,
                hh,
                rep(Math.ceil((x1 - x0 + 260) / 240), (k) =>
                  path(
                    tr(s, a)
                      .replace(/L4[0-9]{2} .*$/, '')
                      .split('L')
                      .slice(0, 61)
                      .join('L'),
                    'none',
                    `stroke="${c}" stroke-width="1.3" opacity=".9" transform="translate(${k * 240} 0)"`,
                  ),
                ),
              )}</i>`,
          )
          .join('')}</i>` +
        [0, 1, 2]
          .map(
            (i) =>
              `<i style="left:${f1(x1 + 14)}px;top:${f1(y0 + 4 + (i * hh) / 3)}px;width:${f1(w - x1 - 30)}px;height:${f1(hh / 3 - 8)}px;right:auto;bottom:auto;transform-origin:0 50%;background:repeating-linear-gradient(90deg,${i === 2 ? B : A} 0 4px,transparent 4px 6px);animation:ar-lv ${7 + i * 2.5}s ease-in-out ${-i * 3}s infinite ${run};will-change:transform"></i>`,
          )
          .join('')
      o.css = '@keyframes ar-tr{to{transform:translateX(-240px)}}'
    }
    {
      const { w, h, v } = L.stage,
        S = strips(L),
        cx = v.x + v.w / 2,
        cy = v.y + v.h / 2
      let b = '',
        e = ''
      for (let i = 0; i < 180; i++) {
        const a = (i / 180) * 6.283,
          c = Math.cos(a),
          s = Math.sin(a),
          k = Math.min((v.w / 2 + 2) / Math.abs(c || 1e-6), (v.h / 2 + 2) / Math.abs(s || 1e-6)),
          l = i % 15 === 0 ? 11 : i % 5 === 0 ? 7 : 4
        b += line(
          cx + c * k,
          cy + s * k,
          cx + c * (k + l),
          cy + s * (k + l),
          i % 15 ? A : B,
          i % 15 ? 1 : 1.6,
          `opacity="${i % 5 ? 0.45 : 0.9}"`,
        )
      }
      ;[
        [0, S.l, 1],
        [w - S.r, S.r, -1],
      ].forEach(([x, q, d], i) => {
        if (q < 30) return
        const m = x + q * (d > 0 ? 0.4 : 0.6)
        b +=
          line(m, 20, m, h - 20, A, 1, 'opacity=".6"') +
          rep((h - 40) / 10, (k) =>
            line(m, 20 + k * 10, m - d * (k % 5 ? 6 : 12), 20 + k * 10, A, 1, `opacity="${k % 5 ? 0.4 : 0.9}"`),
          )
        for (let k = 1; k < (h - 60) / 50; k++)
          b += text(d > 0 ? m + 4 : m - 22, 23 + k * 50, String(400 - k * 20), 8.5, A, mono + ' opacity=".7"')
        e += `<i style="left:${f1(d > 0 ? m + 2 : m - 12)}px;top:40px;width:10px;height:10px;right:auto;bottom:auto;--d:${h - 110}px;animation:ar-ptr ${52 + i * 12}s ease-in-out ${-i * 17}s infinite ${run};will-change:transform">${svg(10, 10, path(d > 0 ? 'M0 5l10-5v10z' : 'M10 5L0 0v10z', B))}</i>`
      })
      o.stage = plate(L.stage, strip, { T: 40, op: 0.22, run }) + svg(w, h, b) + e
    }
    return o
  },
}
