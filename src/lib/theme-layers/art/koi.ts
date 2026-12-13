import type { ArtOut, ArtTheme } from './types'
import { rng, f1, svg, box, lg, rep, rect, strips } from './kit'
export const theme: ArtTheme = {
  keep: false,
  foot: true,
  css: `@keyframes jk-tail{0%,100%{transform:rotate(-13deg)}50%{transform:rotate(13deg)}}@keyframes jk-body{0%,100%{transform:rotate(3deg)}50%{transform:rotate(-3deg)}}
@keyframes jk-rip{0%{transform:scale(.2);opacity:0}15%{opacity:.7}100%{transform:scale(1);opacity:0}}
@keyframes jk-pad{0%,100%{transform:rotate(-4deg) translateX(-2px)}50%{transform:rotate(4deg) translateX(2px)}}
@keyframes jk-glow{0%,100%{opacity:.7}50%{opacity:1}}@keyframes jk-reed{0%,100%{transform:skewX(-1.2deg)}50%{transform:skewX(1.4deg)}}
@keyframes jk-fall{to{transform:translateY(24px)}}@keyframes jk-light{0%,100%{transform:translate(-24px,-6px)}50%{transform:translate(26px,8px)}}`,
  draw(L) {
    const o: ArtOut = {},
      R = rng(17),
      run = L.play === 'live' ? 'running' : 'paused'
    o.back = ``
    const v = { x: L.stage.x, y: L.stage.y + L.stage.v.y, w: L.stage.v.w, h: L.stage.v.h }
    v.x += L.stage.v.x
    const top = v.y - L.stage.y,
      by = v.y + v.h,
      bot = L.stage.y + L.stage.h - by,
      wide = v.x - L.stage.x > 30
    const ty = top > 46 ? v.y - top / 2 : L.title.h * 0.5,
      byy =
        bot > 46 ? by + bot / 2 : L.status ? L.status.y + L.status.low + (L.status.h - L.status.low) * 0.5 : L.H - 20,
      lx = wide ? L.stage.x + (v.x - L.stage.x) / 2 : L.side && !L.side.icons ? L.side.w * 0.55 : -30,
      rx = wide ? v.x + v.w + (L.stage.x + L.stage.w - v.x - v.w) / 2 : L.chat ? L.chat.x + L.chat.w * 0.5 : L.W + 40
    const st = top > 46 ? 1 : 0.55,
      sb = bot > 46 ? 1 : 0.62
    const P = [
      [v.x + v.w * 0.85, ty + 4, -92, st],
      [v.x + v.w * 0.5, ty - 4, -88, st],
      [v.x + v.w * 0.15, ty + 4, -96, st],
      [lx + (wide ? 6 : 24), L.H * 0.22, wide ? -172 : -150, 0.9],
      [lx - (wide ? 4 : 6), L.H * 0.45, -182, 1],
      [lx + 4, L.H * 0.66, -176, 1],
      [lx + (wide ? 4 : 30), L.H * 0.8, wide ? -196 : -226, 0.85],
      [v.x + v.w * 0.15, byy, -268, sb],
      [v.x + v.w * 0.5, byy + 4, -272, sb],
      [v.x + v.w * 0.85, byy - 3, -266, sb],
      [rx - (wide ? 4 : 30), L.H * 0.8, wide ? -346 : -320, 0.85],
      [rx + 4, L.H * 0.64, -362, 1],
      [rx - 4, L.H * 0.42, -358, 1],
      [rx - (wide ? 6 : 24), L.H * 0.2, wide ? -376 : -412, 0.9],
    ]
    const loop = [...P, P[0].map((q, i) => (i === 2 ? q - 360 : q))]
    const d = [0]
    for (let i = 1; i < loop.length; i++)
      d.push(d[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1]))
    const cr = (a: number, b: number, c: number, e: number, t: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (-a + 3 * b - 3 * c + e) * t * t * t),
      N = P.length,
      at = (i: number, k: number) => P[((i % N) + N) % N][k] - (k === 2 ? 360 * Math.floor(i / N) : 0)
    let kf = '@keyframes jk-loop{'
    for (let i = 0; i < N; i++)
      for (let s = 0; s < 4; s++) {
        const t = s / 4,
          q = (k: number) => cr(at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k), t)
        kf += `${(((d[i] + (d[i + 1] - d[i]) * t) / d[N]) * 100).toFixed(2)}%{transform:translate(${f1(q(0))}px,${f1(q(1))}px) rotate(${f1(q(2))}deg) scale(${q(3).toFixed(3)})}`
      }
    const e0 = loop[N]
    o.css = kf + `100%{transform:translate(${f1(e0[0])}px,${f1(e0[1])}px) rotate(${f1(e0[2])}deg) scale(${e0[3]})}}`
    // koi points up (-y); box 44x100
    const koi = (c1: string, c2: string, seed: number) => {
      const r = rng(seed)
      let sp = ''
      for (let i = 0; i < 5; i++)
        sp += `<ellipse cx="${f1(22 + (r() - 0.5) * 9)}" cy="${f1(14 + i * 10 + r() * 5)}" rx="${f1(3 + r() * 4)}" ry="${f1(4 + r() * 5)}" fill="${c2}"/>`
      return `<i style="inset:auto;left:-22px;top:-46px;width:44px;height:100px;transform-origin:22px 40px;animation:jk-body 3.4s ease-in-out infinite ${run};will-change:transform">${svg(44, 100, `<path d="M12 30Q1 33 2 43 10 42 14 37zM32 30Q43 33 42 43 34 42 30 37z" fill="${c1}" opacity=".7"/><clipPath id="kc${seed}"><path d="M22 2C29 4 33 14 33 28 33 46 27 60 22 72 17 60 11 46 11 28 11 14 15 4 22 2z"/></clipPath><path d="M22 2C29 4 33 14 33 28 33 46 27 60 22 72 17 60 11 46 11 28 11 14 15 4 22 2z" fill="${c1}"/><g clip-path="url(#kc${seed})">${sp}<path d="M22 10V66" stroke="#fff" stroke-opacity=".35" stroke-width="3"/></g><circle cx="17" cy="10" r="1.2" fill="#16241f"/><circle cx="27" cy="10" r="1.2" fill="#16241f"/>`)}<i style="inset:auto;left:0;top:60px;width:44px;height:40px;transform-origin:22px 8px;animation:jk-tail 1.7s ease-in-out infinite ${run};will-change:transform">${svg(44, 40, `<path d="M22 6C25 12 25 18 34 34 28 34 24 30 22 27 20 30 16 34 10 34 19 18 19 12 22 6z" fill="${c1}" opacity=".85"/>`)}</i></i>`
    }
    const fish = [
      ['#f6efe2', '#e8603a', 3, 0, 0.95],
      ['#f2a13c', '#fff0d8', 8, -37, 0.8],
      ['#f6efe2', '#2a3a36', 12, -74, 0.72],
    ] as [string, string, number, number, number][]
    const pond = (x: number, y: number, op: number) =>
      `<i style="left:${f1(-x)}px;top:${f1(-y)}px;width:${L.W}px;height:${L.H}px;opacity:${op}">${fish.map(([a, b, s, dl, k]) => `<i style="inset:auto;left:0;top:0;width:0;height:0;animation:jk-loop 110s linear ${dl - 12}s infinite ${run};will-change:transform"><i style="inset:auto;left:0;top:0;width:0;height:0;transform:scale(${k * 0.8})">${koi(a, b, s)}</i></i>`).join('')}</i>`
    const pad = (x: number, y: number, r: number, a: number, c = '#1f7a5a') =>
      `<g transform="translate(${f1(x)} ${f1(y)}) scale(1 .6) rotate(${a | 0})"><path d="M0 0L${f1(r * 0.96)} ${f1(-r * 0.28)}A${f1(r)} ${f1(r)} 0 1 0 ${f1(r * 0.96)} ${f1(r * 0.28)}z" fill="${c}"/><path d="M0 0L${f1(-r * 0.9)} 0M0 0L${f1(-r * 0.55)} ${f1(r * 0.7)}M0 0L${f1(-r * 0.55)} ${f1(-r * 0.7)}M0 0L${f1(r * 0.2)} ${f1(r * 0.9)}M0 0L${f1(r * 0.2)} ${f1(-r * 0.9)}" stroke="#5fe3b0" stroke-opacity=".3" stroke-width=".8"/></g>`
    const lotus = (x: number, y: number, s: number, open: number) => {
      const pet = (a: number, l: number, w: number, c: string) =>
        `<path transform="rotate(${a})" d="M0 0C${-w} ${-l * 0.4} ${-w * 0.7} ${-l * 0.8} 0 ${-l} ${w * 0.7} ${-l * 0.8} ${w} ${-l * 0.4} 0 0z" fill="${c}"/>`
      const k = open
      return `<g transform="translate(${f1(x)} ${f1(y)}) scale(${s})">${k > 0 ? pet(-66 * k, 9, 3.2, '#e58fae') + pet(66 * k, 9, 3.2, '#e58fae') + pet(-40 * k, 10.5, 3.6, '#f2b3c8') + pet(40 * k, 10.5, 3.6, '#f2b3c8') : ''}${pet(-16 * k, 11.5, 3.6, '#f9d0dc')}${pet(16 * k, 11.5, 3.6, '#f9d0dc')}${pet(0, 12, k > 0 ? 3.4 : 3, k > 0 ? '#ffe9ef' : '#5a8f7a')}</g>`
    }
    {
      const { w, h } = L.title
      let b = '',
        pads = ''
      L.title.gaps.forEach(([a, c], g) => {
        const n = Math.floor((c - a) / 46)
        for (let i = 0; i < n; i++) {
          const x = a + ((i + 0.5) * (c - a)) / n + (R() - 0.5) * 16,
            y = 14 + R() * 15,
            r = 8 + R() * 9
          pads += pad(x, y, r, R() * 360, ['#1f7a5a', '#2a8f68', '#17604a'][i % 3])
          if ((i + g) % 3 === 1) pads += lotus(x + 3, y - 1, 0.95, 1)
        }
      })
      for (let i = 0; i < Math.ceil(w / 90); i++)
        b += `<path d="M${i * 90} ${h - 4}q22-4 45 0t45 0" fill="none" stroke="#c9f7e4" stroke-opacity=".28" stroke-width="1.1"/><path d="M${i * 90 + 20} ${h - 8}q18-3 36 0" fill="none" stroke="#c9f7e4" stroke-opacity=".16"/>`
      b += rect(0, h - 1.6, w, 1.6, '#5fe3b0', 'opacity=".35"')
      o.title =
        svg(w, h, b) +
        pond(L.title.x, L.title.y, 0.7) +
        `<i style="inset:0;animation:jk-light 19s ease-in-out infinite;will-change:transform">${svg(w, h, pads)}</i>`
    }
    if (L.side) {
      const { w, h, rows } = L.side
      o.side =
        `<i style="inset:0;background:linear-gradient(rgb(29 140 108/.04),rgb(14 76 64/.06))"></i>` +
        pond(L.side.x, L.side.y, 0.34) +
        svg(w, h, rect(w - 1.5, 0, 1.5, h, '#5fe3b0', 'opacity=".4"'))
      let b = ''
      rows.forEach((r) => {
        if (r.active) {
          b += rect(0, r.y, w - 1.5, r.h, 'url(#jka)')
        }
        if (r.av) {
          const x = r.av.x,
            yy = r.av.y + r.av.r + 6.5
          b +=
            pad(x, yy - 2, r.active ? 19 : 17, 200, r.live ? '#1f7a5a' : '#123c30') +
            (r.active
              ? lotus(x - 17, yy - 2, 1.05, 1)
              : r.live
                ? lotus(x - 15, yy - 1, 0.8, 0.75)
                : lotus(x - 14, yy, 0.62, 0))
        }
      })
      const tl = L.side.tail,
        inr = L.side.inner,
        ic = L.side.icons
      if (tl > 46) {
        const gy = inr - 3,
          s = ic ? 0.5 : Math.min(1, tl / 118),
          lx2 = ic ? w * 0.5 : w * 0.7
        b +=
          rect(0, inr - tl * 0.8, w, tl * 0.8, 'url(#jkf)') +
          `<path d="M0 ${gy - 8}Q${f1(w * 0.3)} ${gy - 18} ${f1(w * 0.6)} ${gy - 10}T${w} ${gy - 14}V${inr}H0z" fill="#0c2b23"/><g transform="translate(${f1(lx2)} ${gy - 9}) scale(${f1(s * 100) / 100})"><path d="M-24 2h48l-4-9h-40z" fill="#3f5f56"/><path d="M-7-7h14l-1-28h-12z" fill="#2c4841"/><path d="M-18-35h36l-5-6h-26z" fill="#4f7166"/><path d="M-12-41h24v-20h-24z" fill="#22383a"/><rect x="-7.500" y="-58" width="15" height="14" rx="1" fill="#ffe9b8"/><path d="M0-58v14M-7.500-51h15" stroke="#22383a" stroke-width="1.500"/><path d="M-31-60C-15-64-10-70-6-77h12C10-70 15-64 31-60l-3 3h-56z" fill="#4f7166"/><path d="M-31-60C-15-64-10-70-6-77h3C-7-68-13-62-28-59z" fill="#7fa598"/><path d="M-4-77a4 5 0 0 1 8 0z" fill="#5d8377"/></g>`
        if (!ic) {
          b += `<path d="M30 ${gy - 6}V${f1(gy - tl * 0.62)}M30 ${f1(gy - tl * 0.36)}h0" stroke="#2a8f68" stroke-width="6" stroke-linecap="round"/><path d="M27 ${f1(gy - tl * 0.2)}h6M27 ${f1(gy - tl * 0.42)}h6" stroke="#0c2b23" stroke-width="1.400"/><path d="M30 ${f1(gy - tl * 0.56)}L86 ${f1(gy - tl * 0.44)}l-3-9z" fill="#3aa37c"/><path d="M84 ${f1(gy - tl * 0.43)}Q94 ${f1(gy - tl * 0.4)} 92 ${gy - 16}" fill="none" stroke="#c9f7e4" stroke-width="2" opacity=".7"/><ellipse cx="92" cy="${gy - 12}" rx="26" ry="8" fill="url(#jks2)"/><ellipse cx="92" cy="${gy - 14}" rx="19" ry="5" fill="#0f5a48"/>`
        }
      }
      o.rows = svg(
        w,
        L.side.inner,
        b,
        lg(
          'jka',
          [
            [0, '#5fe3b0', 0.1],
            [1, '#5fe3b0', 0.01],
          ],
          'x',
        ) +
          lg('jkf', [
            [0, '#1d8c6c', 0],
            [1, '#1d8c6c', 0.3],
          ]) +
          lg('jks2', [
            [0, '#4f7166'],
            [1, '#16282a'],
          ]),
      )
    }
    if (L.chat) {
      const { w, h } = L.chat
      const reeds = (n: number, x0: number, op: number, sd: number) => {
        const r = rng(sd)
        return `<g fill="none" stroke="#3aa37c" stroke-linecap="round" opacity="${op}">${rep(n, () => {
          const x = x0 + r() * (w - x0 + 10),
            q = h * (0.2 + r() * 0.55),
            l = (r() - 0.6) * 40
          return `<path d="M${f1(x)} ${h}Q${f1(x)} ${f1(h - q * 0.6)} ${f1(x + l)} ${f1(h - q)}" stroke-width="${f1(1 + r() * 2)}"/>`
        })}</g>`
      }
      o.chat =
        `<i style="inset:0;background:linear-gradient(rgb(29 140 108/.03),rgb(4 32 26/.06))"></i>` +
        pond(L.chat.x, L.chat.y, 0.26) +
        `<i style="inset:0;transform-origin:50% 100%;animation:jk-reed 14s ease-in-out infinite;will-change:transform">${svg(w, h, reeds(12, w * 0.7, 0.14, 3))}</i><i style="inset:0;transform-origin:50% 100%;animation:jk-reed 11s ease-in-out -4s infinite;will-change:transform">${svg(w, h, reeds(7, w * 0.9, 0.34, 7))}</i>` +
        svg(w, h, rect(0, 0, 1.5, h, '#5fe3b0', 'opacity=".4"'))
    }
    if (L.status) {
      const { w, h, free, low } = L.status
      let s = ''
      const stone = (x: number, y: number, sx: number, sy: number) =>
        `<ellipse cx="${f1(x)}" cy="${f1(y + sy * 0.5)}" rx="${f1(sx * 1.1)}" ry="${f1(sy * 0.6)}" fill="#020806" opacity=".5"/><path d="M${f1(x - sx)} ${f1(y + sy * 0.7)}Q${f1(x - sx)} ${f1(y - sy)} ${f1(x - sx * 0.1)} ${f1(y - sy)}Q${f1(x + sx)} ${f1(y - sy)} ${f1(x + sx)} ${f1(y + sy * 0.7)}z" fill="url(#jks)"/><path d="M${f1(x - sx * 0.7)} ${f1(y - sy * 0.5)}Q${f1(x - sx * 0.2)} ${f1(y - sy * 1.05)} ${f1(x + sx * 0.4)} ${f1(y - sy * 0.8)}" fill="none" stroke="#6fa08f" stroke-opacity=".5"/>`
      const X = w - 64
      if (w - free > 120) {
        s += stone(X - 32, h * 0.72, 20, 15) + stone(X + 36, h * 0.7, 24, 17) + stone(X + 8, low + 9, 26, 9)
        s += rect(X - 14, low + 12, 30, h - low - 26, '#0f5a48')
      }
      let base = ''
      for (let x = free - 30; x < w + 20; x += 16 + R() * 22)
        base += stone(x, h - 5 - R() * 4, 12 + R() * 12, 8 + R() * 9)
      for (let i = 0; i < 4; i++)
        if (free + 30 + i * 44 < w - 130)
          base +=
            pad(free + 34 + i * 58, h - 27 - (i % 2) * 7, 13 - (i % 2) * 3, i * 70) +
            (i % 2 ? lotus(free + 36 + i * 58, h - 35, 0.85, 1) : '')
      o.status =
        pond(L.status.x, L.status.y, 0.5) +
        svg(
          w,
          h,
          s,
          lg('jks', [
            [0, '#3f5f56'],
            [1, '#12211d'],
          ]),
        ) +
        (w - free > 120
          ? `<i style="left:${X - 14}px;top:${f1(low + 12)}px;width:30px;height:${f1(h - low - 26)}px;overflow:hidden"><i style="inset:-24px 0 0 0;animation:jk-fall 2.6s linear infinite ${run};will-change:transform;background:repeating-linear-gradient(90deg,rgb(201 247 228/.35) 0 1.5px,transparent 1.5px 5px),repeating-linear-gradient(rgb(201 247 228/.28) 0 6px,rgb(95 227 176/.1) 6px 24px)"></i></i>`
          : '') +
        svg(
          w,
          h,
          base,
          lg('jks', [
            [0, '#3f5f56'],
            [1, '#12211d'],
          ]),
        ) +
        (w - free > 120
          ? [0, 1]
              .map((k) =>
                box(
                  X - 29,
                  h - 24,
                  60,
                  16,
                  `border-radius:50%;border:1.4px solid rgb(201 247 228/.6);animation:jk-rip 5s ease-out ${-k * 2.5}s infinite ${run};will-change:transform,opacity`,
                ),
              )
              .join('')
          : '') +
        svg(w, h, rect(0, 0, w, 1.5, '#5fe3b0', 'opacity=".4"'))
    }
    {
      const { w, h, v: q } = L.stage
      const tp = q.y,
        bt = h - q.y - q.h
      let b = rect(0, 0, w, h, 'url(#jkt)')
      const rip = (y: number, hh: number) =>
        rep(hh / 9, (i) =>
          rep(
            w / 150 + 1,
            (k) =>
              `<path d="M${f1(k * 150 + (i % 2) * 70)} ${f1(y + 6 + i * 9)}q18-3.500 36 0t36 0" fill="none" stroke="#c9f7e4" stroke-opacity=".10"/>`,
          ),
        )
      b += rip(0, tp) + rip(q.y + q.h, bt)
      let pads = ''
      if (tp > 30)
        [
          [0.06, 0.3, 15],
          [0.1, 0.7, 10],
          [0.93, 0.4, 16],
          [0.89, 0.8, 9],
        ].forEach(([a, c, r], i) => {
          pads += pad(w * a, tp * c, r, i * 80) + (i % 2 ? '' : lotus(w * a + 4, tp * c - 2, 1, 1))
        })
      if (bt > 30)
        [
          [0.05, 0.6, 17],
          [0.1, 0.25, 10],
          [0.95, 0.6, 15],
        ].forEach(([a, c, r], i) => {
          pads +=
            pad(w * a, q.y + q.h + bt * c, r, i * 110) + (i ? '' : lotus(w * a + 3, q.y + q.h + bt * c - 2, 1.1, 1))
        })
      const S = strips(L)
      ;[
        [0, S.l, 1],
        [w - S.r, S.r, 2],
      ].forEach(([x, qq, sd]) => {
        if (qq < 26) return
        const r = rng(sd * 7)
        for (let i = 0; i < 5; i++) {
          const y = h * (0.1 + i * 0.2 + r() * 0.08)
          b += `<path d="M${f1(x + 4)} ${f1(y + 40)}q${f1(qq * 0.2)}-3.500 ${f1(qq * 0.4)} 0t${f1(qq * 0.4)} 0" fill="none" stroke="#c9f7e4" stroke-opacity=".14"/>`
          if (i % 2 === 0) {
            const px = x + (r() < 0.5 ? qq * 0.16 : qq * 0.84)
            pads += pad(px, y, 9 + r() * 7, r() * 360) + (r() < 0.6 ? lotus(px + 2, y - 2, 0.9, 1) : '')
          }
        }
        pads +=
          pad(x + qq * 0.3, h - 16, 17, 40) +
          pad(x + qq * 0.72, h - 9, 13, 150, '#17604a') +
          lotus(x + qq * 0.34, h - 19, 1.05, 1)
      })
      o.stage =
        svg(
          w,
          h,
          b,
          lg('jkt', [
            [0, '#0f4d3e', 0.2],
            [1, '#0f4d3e', 0.34],
          ]),
        ) +
        pond(L.stage.x, L.stage.y, 1) +
        `<i style="inset:0;animation:jk-light 17s ease-in-out infinite;will-change:transform">${svg(w, h, pads)}</i>`
    }
    return o
  },
}
