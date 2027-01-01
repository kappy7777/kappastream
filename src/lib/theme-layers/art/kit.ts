import type { RowField } from '../kit'
import type { Box, LayoutRow } from '../layout'
import type { ArtLayout, Dot, Edge, Rng, Seam, Stop, Tile } from './types'

// drawing kit: a theme gets the measured layout and returns one markup string per place
const rng =
  (s: number): Rng =>
  () => {
    s |= 0
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
const f1 = (n: number | string): number => +(+n).toFixed(1)
const svg = (w: number, h: number, body: string, defs?: string): string =>
  `<svg width="${f1(w)}" height="${f1(h)}" viewBox="0 0 ${f1(w)} ${f1(h)}" aria-hidden="true">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`
const part = (x: number, y: number, w: number, h: number, body: string, style = '', defs = '', vb?: string): string =>
  `<i style="left:${f1(x)}px;top:${f1(y)}px;width:${f1(w)}px;height:${f1(h)}px;${style}">${body ? `<svg width="100%" height="100%" viewBox="${vb || `0 0 ${f1(w)} ${f1(h)}`}" aria-hidden="true">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>` : ''}</i>`
const box = (x: number, y: number, w: number, h: number, style: string): string =>
  `<i style="left:${f1(x)}px;top:${f1(y)}px;width:${f1(w)}px;height:${f1(h)}px;${style}"></i>`
const lg = (id: string, stops: Stop[], dir = 'y'): string =>
  `<linearGradient id="${id}" ${dir === 'y' ? 'x2="0" y2="1"' : dir === 'x' ? '' : dir}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`
const rg = (id: string, stops: Stop[], attr = ''): string =>
  `<radialGradient id="${id}" ${attr}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('')}</radialGradient>`
const rep = (n: number, f: (i: number) => string): string =>
  Array.from({ length: Math.max(0, Math.ceil(n)) }, (_, i) => f(i)).join('')
const rect = (x: number, y: number, w: number, h: number, fill: string, ex = ''): string =>
  `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(Math.max(0, w))}" height="${f1(Math.max(0, h))}" fill="${fill}" ${ex}/>`
const circ = (x: number, y: number, r: number, fill: string, ex = ''): string =>
  `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${fill}" ${ex}/>`
const path = (d: string, fill?: string, ex = ''): string => `<path d="${d}" fill="${fill || 'none'}" ${ex}/>`
const line = (x1: number, y1: number, x2: number, y2: number, c: string, w = 1, ex = ''): string =>
  `<path d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}" stroke="${c}" stroke-width="${w}" fill="none" ${ex}/>`
const text = (x: number, y: number, s: string | number, size: number, fill: string, ex = ''): string =>
  `<text x="${f1(x)}" y="${f1(y)}" font-size="${size}" fill="${fill}" ${ex}>${s}</text>`
// what is free round the video frame
const strips = (L: ArtLayout) => {
  const { w, h, v } = L.stage
  return { l: v.x, r: w - v.x - v.w, t: v.y, b: h - v.y - v.h }
}
// ---- things that fall through every bar as one: a tiled plate per bar, lined up with the window
const tile = (w: number, h: number, body: string, defs?: string): Tile => ({ w, h, body, defs: defs || '' })
// scatter n shapes over a tile so that nothing is cut at its edges
const scatter = (w: number, h: number, n: number, seed: number, f: (r: Rng, i: number) => string): string => {
  const r = rng(seed)
  let s = ''
  for (let i = 0; i < n; i++) {
    const x = r() * w,
      y = ((i + r()) * h) / n,
      b = f(r, i)
    for (const dx of [-w, 0, w])
      for (const dy of [-h, 0, h])
        if (x + dx > -40 && x + dx < w + 40 && y + dy > -60 && y + dy < h + 60)
          s += `<g transform="translate(${f1(x + dx)} ${f1(y + dy)})">${b}</g>`
  }
  return s
}
let patternId = 0
const resetIds = () => {
  patternId = 0
  frames.clear()
}
const fillOf = (t: Tile, x: number, y: number): string => {
  const id = 'tlp' + patternId++
  return `<svg width="100%" height="100%"><defs>${t.defs}<pattern id="${id}" x="${f1(x)}" y="${f1(y)}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse">${t.body}</pattern></defs><rect width="100%" height="100%" fill="url(#${id})"/></svg>`
}
// A plate that sways while it falls does both in one motion: a layer inside a moving layer costs twice. The sway
// is a whole number of swings per fall, as straight stretches: few, because WebKit walks
// every keyframe of every moving layer whenever the page changes.
const frames = new Map<string, string>()
const SWAY = 8
const swinging = (anim: string, swings: number): string => {
  const name = `${anim}-s${swings}`
  if (!frames.has(name)) {
    const n = swings * 6
    let body = ''
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        y = anim === 'kk-rise' ? 1 - t : t,
        x = -Math.cos(t * swings * 2 * Math.PI) * SWAY
      body += `${+(t * 100).toFixed(2)}%{transform:translate(${+x.toFixed(2)}px,calc(var(--d)*${+y.toFixed(4)}))}`
    }
    frames.set(name, body)
  }
  return name
}
const framesCss = (): string => [...frames].map(([name, body]) => `@keyframes ${name}{${body}}`).join('')
const plate = (
  r: Box,
  t: Tile,
  { T = 14, op = 1, skew = 0, sway = 0, run = 'running', anim = 'kk-fall' } = {},
): string => {
  const pad = skew ? Math.ceil(Math.tan((Math.abs(skew) * Math.PI) / 180) * (r.y + r.h)) + 4 : sway ? 18 : 0
  const move = sway ? swinging(anim, Math.max(1, Math.round(T / sway))) : anim
  const inner = `<i style="left:0;top:${-t.h}px;width:${f1(r.w + 2 * pad)}px;height:${f1(r.h + t.h)}px;right:auto;bottom:auto;--d:${t.h}px;animation:${move} ${T}s linear infinite ${run};will-change:transform">${fillOf(t, -(r.x - pad), -r.y)}</i>`
  return `<i data-p="y ${t.h} ${pad} ${skew}" style="left:${-pad}px;top:0;width:${f1(r.w + 2 * pad)}px;height:${f1(r.h)}px;right:auto;bottom:auto;opacity:${op};${skew ? `transform-origin:${pad}px ${f1(-r.y)}px;transform:skewX(${skew}deg);` : ''}">${inner}</i>`
}
// the same for things that cross sideways
const drift = (r: Box, t: Tile, { T = 20, op = 1, run = 'running', dir = 1, slope = 0 } = {}): string =>
  `<i data-p="x ${t.w} 0 ${slope}" style="left:0;top:${slope ? -40 : 0}px;width:${f1(r.w)}px;height:${f1(r.h + (slope ? 80 : 0))}px;right:auto;bottom:auto;opacity:${op};${slope ? `transform-origin:${f1(-r.x)}px 50%;transform:skewY(${slope}deg);` : ''}"><i style="left:${-t.w}px;top:0;width:${f1(r.w + t.w)}px;height:100%;right:auto;bottom:auto;--d:${t.w}px;animation:${dir > 0 ? 'kk-right' : 'kk-left'} ${T}s linear infinite ${run};will-change:transform">${fillOf(t, -r.x, -(r.y - (slope ? 40 : 0)))}</i></i>`
// the video and its frame in window coordinates
const vid = (L: ArtLayout): Box => ({
  x: L.stage.x + L.stage.v.x,
  y: L.stage.y + L.stage.v.y,
  w: L.stage.v.w,
  h: L.stage.v.h,
})
const breathe = (body: string, T: number, dl = 0, run = 'running', st = ''): string =>
  `<i style="inset:0;${st}animation:kk-bre ${T}s ease-in-out ${dl}s infinite ${run};will-change:opacity">${body}</i>`
// What a live card wears along its lower edge: `live` gets the edge's middle, half its length and the edge's y
// and returns still art and two sets that breathe out of step. The other cards have a hairline; the active one
// a wash and a stronger mark.
/** The favorites, as far as their edges need them. */
type Listed = { side: { w: number; icons: boolean; rows: readonly LayoutRow[] } | null }
const allEdges = ({ side }: Listed): Edge[] => {
  if (!side) return []
  return side.rows.map((r, i) => {
    const pad = side.icons ? 5 : 10
    return {
      cx: side.w / 2,
      m: side.w / 2 - pad,
      y: (r.edge ?? r.y + r.h) - 1,
      k: side.icons ? 0.7 : 1,
      act: r.active,
      live: r.live,
      // strength of what is drawn
      o: (q) => f1(Math.min(1, q * (r.active ? 1.25 : 0.85)) * 100) / 100,
      R: rng(311 + i * 17),
      i,
    }
  })
}
const edgesOf = (L: ArtLayout): Edge[] => allEdges(L).filter((q) => q.live)
/** A seam that runs `up` px above the edge of a live row, from -1 to 1 along
 *  it, and along the edge of any other. */
const raised =
  (up: (t: number, q: Edge) => number): Seam =>
  (q) =>
  (x) =>
    q.live ? q.y - up(Math.max(-1, Math.min(1, (x - q.cx) / q.m)), q) : q.y + 1
/** How far above its row's edge a seam runs, taken over its whole length. */
const riseOf = (q: Edge, seam: Seam): number => {
  const w = q.cx * 2,
    y = seam(q),
    n = Math.ceil(w / 4)
  let sum = 0
  for (let k = 0; k < n; k++) sum += y(((k + 0.5) * w) / n)
  return q.y + 1 - sum / n
}
/** The height of a curve of quadratic pieces, each [x, y] three times, at x. */
const curveAt =
  (pieces: number[][][]) =>
  (x: number): number => {
    const [a, c, b] = pieces.find((p) => x <= p[2][0]) ?? pieces[pieces.length - 1]
    let lo = 0,
      hi = 1
    for (let n = 0; n < 14; n++) {
      const s = (lo + hi) / 2
      if ((1 - s) ** 2 * a[0] + 2 * s * (1 - s) * c[0] + s * s * b[0] < x) lo = s
      else hi = s
    }
    return (1 - lo) ** 2 * a[1] + 2 * lo * (1 - lo) * c[1] + lo * lo * b[1]
  }
/** The active row's field, from the seam of the row above it to its own. That
 *  row may have another one for what lies below it (`above`), and a seam that
 *  moves is drawn `past` the row's end. */
const fieldOf = (
  L: Listed,
  seam?: Seam,
  { above = seam, past = 0 }: { above?: Seam; past?: number } = {},
): RowField | null => {
  const at = L.side?.rows.findIndex((r) => r.active) ?? -1
  if (!L.side || !seam || !above || at < 0) return null
  const w = L.side.w + past,
    { rows } = L.side,
    row = rows[at],
    edges = allEdges(L),
    along = (y: (x: number) => number): number[][] => {
      const list: number[][] = []
      for (let x = 0; x < w; x += 4) list.push([x, y(x)])
      list.push([w, y(w)])
      // A straight stretch needs its ends only.
      return list
        .map(([x, v]) => [f1(x), f1(v)])
        .filter(([, v], i, all) => !(i && i < all.length - 1 && all[i - 1][1] === v && all[i + 1][1] === v))
    },
    points = [...along(at > 0 ? above(edges[at - 1]) : () => row.y), ...along(seam(edges[at])).reverse()]
  return { top: row.y, end: row.y + row.h, points }
}
const outline = (points: number[][]): string => `M${points.map((p) => p.join(' ')).join('L')}z`
interface RowStyle {
  line: string
  /** Over the active row; without one the marker has its own. */
  wash?: string
  run?: string
  /** Still, two sets that breathe out of step, and what they refer to. */
  live?: (q: Edge) => string[]
  seam?: Seam
  T?: number[]
  flow?: { w: number; T: number; draw: (q: Edge, w: number) => string }
}
const rowsOf = (L: ArtLayout, { line: c, wash, run = 'running', live, seam, T = [9, 13], flow }: RowStyle): string => {
  if (!L.side) return ''
  const { w, rows, inner, icons } = L.side
  let b = '',
    e = ''
  const g = ['', '']
  rows.forEach((r) => {
    if (!r.live || !live)
      b += rect(
        icons ? 8 : 10,
        (r.edge ?? r.y + r.h) - 1,
        w - (icons ? 16 : 20),
        0.8,
        c,
        `opacity="${r.live ? 0.5 : 0.15}"`,
      )
    if (r.active && !seam && wash)
      e += `<i style="left:0;top:${f1(r.y)}px;width:${w}px;height:${f1(r.h)}px;background:linear-gradient(270deg,${wash},transparent 65%);animation:kk-bre 11s ease-in-out infinite ${run};will-change:opacity"></i>`
  })
  const field = fieldOf(L, seam)
  if (field && wash) {
    const ys = field.points.map((p) => p[1]),
      y = Math.floor(Math.min(...ys)),
      h = Math.ceil(Math.max(...ys)) - y
    e += `<i style="left:0;top:${y}px;width:${w}px;height:${h}px;animation:kk-bre 11s ease-in-out infinite ${run};will-change:opacity">${svg(
      w,
      h,
      path(outline(field.points.map(([x, v]) => [x, f1(v - y)])), 'url(#rowwash)'),
      `<linearGradient id="rowwash"><stop offset=".35" stop-color="${wash}" stop-opacity="0"/><stop offset="1" stop-color="${wash}"/></linearGradient>`,
    )}</i>`
  }
  let defs = ''
  if (live)
    edgesOf(L).forEach((q) => {
      const [still, u, v, d] = live(q)
      b += still || ''
      g[0] += u || ''
      g[1] += v || ''
      defs += d || ''
    })
  const moving = flow
    ? `<i style="left:${-flow.w}px;top:0;width:${f1(w + flow.w)}px;height:${f1(inner)}px;right:auto;bottom:auto;--d:${flow.w}px;animation:kk-right ${flow.T}s linear infinite ${run};will-change:transform">${svg(
        w + flow.w,
        inner,
        edgesOf(L)
          .map((q) => flow.draw(q, w + flow.w))
          .join(''),
      )}</i>`
    : ''
  return (
    svg(w, inner, b, defs) +
    g.map((t, i) => (t ? breathe(svg(w, inner, t, defs), T[i], -i * 5, run) : '')).join('') +
    moving +
    e
  )
}
// small pictures worked out from the layout, drawn once
const pictures = new Map<string, { w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> }>()
const px = (w: number, h: number, f: (i: number, j: number) => number[]): string => {
  const data = new Uint8ClampedArray(w * h * 4)
  let hash = 5381
  for (let j = 0, n = 0; j < h; j++)
    for (let i = 0; i < w; i++, n += 4) {
      const q = f(i, j)
      data[n] = q[0]
      data[n + 1] = q[1]
      data[n + 2] = q[2]
      data[n + 3] = q[3]
      hash = (hash * 33 + data[n] + data[n + 1] * 3 + data[n + 3] * 7) | 0
    }
  const id = 'p' + (hash >>> 0).toString(36) + w
  pictures.set(id, { w, h, data })
  return id
}
// value noise that repeats every pw x ph cells
const vnoise = (pw: number, ph: number, seed: number) => {
  const r = rng(seed),
    g = Array.from({ length: pw * ph }, r),
    s = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number): number => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = s(x - i),
      v = s(y - j),
      a = (p: number, q: number) => g[(((q % ph) + ph) % ph) * pw + (((p % pw) + pw) % pw)]
    return (a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - v) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * v
  }
}
const fbm = (pw: number, ph: number, seed: number, o = 4) => {
  const n = Array.from({ length: o }, (_, k) => vnoise(pw << k, ph << k, seed + k * 7))
  return (x: number, y: number): number => {
    let s = 0,
      a = 0.5
    for (let k = 0; k < o; k++) {
      s += a * n[k](x * (1 << k), y * (1 << k))
      a *= 0.5
    }
    return s
  }
}
// distance to the video's frame in window coordinates
const dvid = (v: Box, x: number, y: number): number =>
  Math.hypot(Math.max(v.x - x, x - v.x - v.w, 0), Math.max(v.y - y, y - v.y - v.h, 0))
// n pictures that cross into each other without end
const cross = (list: string[], T: number, run: string, st = ''): string =>
  list
    .map(
      (b, i) =>
        `<i style="inset:0;opacity:0;animation:kk-x${list.length} ${T}s linear ${f1(-T + (i * T) / list.length)}s infinite ${run};will-change:opacity;${st}">${b}</i>`,
    )
    .join('')
// a soft light round a box, as a blurred shadow has it, drawn as four strips and corners so that nothing as large as
// the box fades
const FALL = [0.5, 0.35, 0.21, 0.11, 0.045, 0.012, 0]
const halo = (b: Box, q: number, rgb: string, alpha: number, { T = 14, dl = 0, run = 'running' } = {}): string => {
  const st = `animation:kk-bre ${T}s ease-in-out ${dl}s infinite ${run};will-change:opacity`
  const stops = FALL.map((k) => `rgb(${rgb}/${+(k * alpha).toFixed(3)})`).join(',')
  const side = (x: number, y: number, w: number, h: number, dir: string) =>
    box(x, y, w, h, `background:linear-gradient(${dir},${stops});${st}`)
  const corner = (x: number, y: number, at: string) =>
    box(x, y, q, q, `background:radial-gradient(circle ${q}px at ${at},${stops});${st}`)
  return (
    side(b.x, b.y - q, b.w, q, '0deg') +
    side(b.x, b.y + b.h, b.w, q, '180deg') +
    side(b.x - q, b.y, q, b.h, '270deg') +
    side(b.x + b.w, b.y, q, b.h, '90deg') +
    corner(b.x - q, b.y - q, '100% 100%') +
    corner(b.x + b.w, b.y - q, '0 100%') +
    corner(b.x - q, b.y + b.h, '100% 0') +
    corner(b.x + b.w, b.y + b.h, '0 0')
  )
}
// sparks on a small picture: dots and soft flakes, for what turns as a whole and would be a huge drawing
const dots = (S: number, list: Dot[]): string => {
  const data = new Uint8ClampedArray(S * S * 4)
  let hash = 5381
  for (const [x, y, r, c, a, soft, k = 1, an = 0] of list) {
    hash = (hash * 33 + ((x * 97) | 0) + ((y * 31) | 0) + ((r * 100) | 0)) | 0
    const R = Math.max(r, r * k) + 1,
      co = Math.cos(an),
      si = Math.sin(an)
    for (let j = Math.max(0, Math.floor(y - R)); j <= Math.min(S - 1, Math.ceil(y + R)); j++)
      for (let i = Math.max(0, Math.floor(x - R)); i <= Math.min(S - 1, Math.ceil(x + R)); i++) {
        const dx = i + 0.5 - x,
          dy = j + 0.5 - y,
          d = Math.hypot(dx * co + dy * si, (dy * co - dx * si) / k)
        const t = soft ? Math.max(0, 1 - d / r) ** 1.4 : Math.min(1, Math.max(0, r - d + 0.5))
        if (t <= 0) continue
        const n = (j * S + i) * 4,
          u = t * a,
          v = data[n + 3] / 255,
          o = u + v * (1 - u)
        for (let z = 0; z < 3; z++) data[n + z] = (c[z] * u + data[n + z] * v * (1 - u)) / (o || 1)
        data[n + 3] = o * 255
      }
  }
  const id = 'd' + (hash >>> 0).toString(36) + S
  pictures.set(id, { w: S, h: S, data })
  return id
}
const liveAt = (L: ArtLayout) => {
  const side = L.side
  return side
    ? side.rows
        .filter((r) => r.live)
        .map((r) => ({ x: side.x + side.w, y: side.y + side.head + r.y + r.h, h: r.h, active: r.active, r }))
    : []
}
const KK_CSS = `@keyframes kk-fall{to{transform:translateY(var(--d))}}@keyframes kk-rise{from{transform:translateY(var(--d))}to{transform:translateY(0)}}@keyframes kk-right{to{transform:translateX(var(--d))}}@keyframes kk-left{from{transform:translateX(var(--d))}to{transform:translateX(0)}}@keyframes kk-bre{0%,100%{opacity:.45}50%{opacity:1}}@keyframes kk-x8{0%{opacity:0}12.5%{opacity:1}25%{opacity:0}100%{opacity:0}}`
export {
  rng,
  f1,
  svg,
  part,
  box,
  lg,
  rg,
  rep,
  rect,
  circ,
  path,
  line,
  text,
  strips,
  tile,
  scatter,
  resetIds,
  fillOf,
  plate,
  framesCss,
  drift,
  vid,
  breathe,
  rowsOf,
  edgesOf,
  raised,
  curveAt,
  allEdges,
  riseOf,
  fieldOf,
  outline,
  pictures,
  px,
  fbm,
  dvid,
  cross,
  liveAt,
  halo,
  dots,
  KK_CSS,
}
