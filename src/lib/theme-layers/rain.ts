// Monsoon Rain: every bar is a pane of wet glass. The rain falls behind it,
// drops stand on it, some run down it, and distant lightning lights the sky.

import type { Box, ThemeLayout } from './layout'
import {
  clipBox,
  fallPlate,
  gradient,
  type LayerArt,
  type LayerScene,
  levelled,
  n1,
  n2,
  part,
  path,
  radial,
  rect,
  rng,
  type Rng,
  type Shape,
  stroke,
  svg,
  times,
  timing,
} from './kit'

const LIGHT = '#a8e2ff'
/** public/layers/rain.svg */
const TILE = { w: 220, h: 360 }
const SLANT = -7
const TRAIL = 130

const DROP_FILL = radial('tl-drop', { cx: '.42', cy: '.7', r: '.75' }, [
  [0, '#e6f7ff', 0.75],
  [0.45, '#7cc4ea', 0.35],
  [0.85, '#16344c', 0.55],
  [1, LIGHT, 0.6],
])
const TRAIL_FILL = gradient('tl-trail', [
  [0, LIGHT, 0],
  [1, LIGHT, 0.4],
])
const GLINT: Shape = {
  tag: 'ellipse',
  attrs: { cx: '-.3', cy: '-.45', rx: '.24', ry: '.17', fill: '#fff', opacity: '.95' },
}

/** A drop on glass: dark rim, light from below, a speck of light on top. */
function drop(x: number, y: number, r: number, opacity: number, tall = 1.12): Shape {
  return {
    tag: 'g',
    attrs: { transform: `translate(${n1(x)} ${n1(y)}) scale(${n2(r)})`, opacity: n2(opacity) },
    kids: [{ tag: 'ellipse', attrs: { rx: '1', ry: n2(tall), fill: 'url(#tl-drop)' } }, GLINT],
  }
}

function glass(w: number, h: number, count: number, seed: number, opacity: number, scale = 1): Shape {
  const r = rng(seed)
  return svg(
    w,
    h,
    times(count, () =>
      drop(r() * w, r() * h, (0.55 + r() ** 2.6 * 3.1) * scale, opacity * (0.45 + r() * 0.55), 1 + r() * 0.3),
    ),
    [DROP_FILL],
  )
}

/** Drops hanging from an edge at y. */
function hanging(x0: number, x1: number, y: number, r: Rng, step: number, size: number): Shape[] {
  const out: Shape[] = []
  for (let x = x0; x < x1; x += step * (0.4 + r() * 1.2)) {
    out.push(drop(x, y + size * 0.5, size * (0.5 + r() * 0.6), 0.55 + r() * 0.45, 1.25))
  }
  return out
}

/** A running drop with its wet trail, at the trail's end. */
function runner(x: number, y: number, size: number, r: Rng): Shape[] {
  const top = y - TRAIL
  const trail = path(
    `M${n1(x - size * 0.5)} ${n1(y)}L${n1(x - size * 0.14)} ${n1(top)}h${n1(size * 0.28)}L${n1(x + size * 0.5)} ${n1(y)}z`,
    { fill: 'url(#tl-trail)' },
  )
  const beads = times(5, (i) =>
    drop(x + (r() - 0.5) * size * 0.5, top + TRAIL * (0.1 + i * 0.17), size * (0.18 + r() * 0.16), 0.8),
  )
  return [trail, ...beads, drop(x, y, size, 1, 1.35)]
}

interface Run {
  count: number
  opacity: number
  seed: number
  sizes: [number, number]
}

/** Drops that run down a pane together, at different heights of it. One layer
 *  carries them all: a layer of its own for each costs more than the drops are
 *  worth. Two copies on top of each other, moved by one, make it endless. */
function runners(pane: Box, run: Run): Shape {
  const r = rng(run.seed)
  const way = pane.h + TRAIL + 8
  const drops = times(run.count, (i) => {
    const x = ((i + 0.15 + r() * 0.7) * pane.w) / run.count
    const size = run.sizes[0] + r() * (run.sizes[1] - run.sizes[0])
    return { x, y: (((i * 0.62 + r() * 0.3) % 1) * way + way) % way, size, seed: run.seed * 31 + i }
  })
  const copy = (dy: number): Shape[] => drops.flatMap((d) => runner(d.x, d.y + dy, d.size, rng(d.seed)))
  const seconds = (26 + r() * 14) * ((pane.h / 560) * 0.6 + 0.4)
  return clipBox(pane, [
    part(
      `tl-run tl-run--${run.seed % 2}`,
      { x: 0, y: -way, w: pane.w, h: 2 * way },
      `opacity:${n2(run.opacity)};${timing(seconds, r() * seconds)}`,
      [svg(pane.w, 2 * way, [...copy(0), ...copy(way)], [DROP_FILL, TRAIL_FILL])],
    ),
  ])
}

function drip(x: number, y: number, way: number, seconds: number, phase: number): Shape {
  return part('tl-drip', { x: x - 3, y: y - 3, w: 6, h: Math.max(8, way) }, timing(seconds, phase), [
    svg(6, 9, [drop(3, 4.2, 2, 1, 1.3)], [DROP_FILL]),
  ])
}

const rainIn = (area: Box, at: { x: number; y: number }, opacity: number): Shape =>
  fallPlate('tl-rain', TILE, area, at, { opacity, slant: SLANT })

const HERE = { x: 0, y: 0 }

interface Storm {
  x: number
  seconds: number
  phase: number
}

function bolt(x: number, y: number, h: number, seed: number): Shape[] {
  const r = rng(seed)
  let d = `M${n1(x)} ${n1(y)}`
  let forks = ''
  let px = x
  let py = y
  for (let i = 0; i < 9; i++) {
    px += (r() - 0.5) * h * 0.16
    py += h / 9
    d += `L${n1(px)} ${n1(py)}`
    if (i < 2 || r() > 0.45) continue
    const dir = r() < 0.5 ? -1 : 1
    let fx = px
    let fy = py
    forks += `M${n1(fx)} ${n1(fy)}`
    for (let k = 0; k < 3; k++) {
      fx += dir * (4 + r() * h * 0.05)
      fy += h * 0.05 + r() * h * 0.03
      forks += `L${n1(fx)} ${n1(fy)}`
    }
  }
  return [
    path(d + forks, { ...stroke('#8fd0ff', 5, 0.22), 'stroke-linejoin': 'round' }),
    path(forks, stroke('#cdeaff', 0.8, 0.8)),
    path(d, { ...stroke('#f2faff', 1.5), 'stroke-linejoin': 'round' }),
  ]
}

/** Two storms, each a glow in the sky with a bolt in it, on its own clock. */
function sky(l: ThemeLayout, r: Box): Shape[] {
  const storms: Storm[] = [
    { x: l.w * 0.07, seconds: 31, phase: 0 },
    { x: l.w * 0.93, seconds: 47, phase: 19 },
  ]
  return storms.flatMap((s, i) => {
    const t = timing(s.seconds, s.phase)
    const glow = part('tl-flash', { x: s.x - l.w * 0.6, y: -l.h * 0.5, w: l.w * 1.2, h: l.h * 1.4 }, t)
    if (s.x < r.x - 120 || s.x > r.x + r.w + 120) return [glow]
    const h = l.h * 0.72
    const art = bolt(110, l.title ? l.title.h - 24 : 0, l.h * 0.62, 17 + i * 6)
    return [glow, part('tl-bolt', { x: s.x - 110, y: 0, w: 220, h }, t, [svg(220, h, art)])]
  })
}

// What stands still comes before what moves: after it, it would need a
// compositing layer of its own.

function title(l: ThemeLayout): Shape[] {
  const b = l.title
  if (!b) return []
  const r = rng(2)
  const panes = b.gaps.map(([x0, x1]) => ({ x: x0, y: 0, w: x1 - x0, h: b.h }))
  return [
    glass(b.w, b.h, Math.round(b.w / 14), 5, 0.5, 0.8),
    svg(b.w, b.h, hanging(4, b.w, b.h - 3, r, 15, 2.2), [DROP_FILL]),
    ...panes.map((p, i) => clipBox(p, [glass(p.w, p.h, Math.round(p.w / 9), 11 + i, 0.9, 1.05)])),
    rainIn(b, HERE, 0.5),
    ...panes.map((p, i) => runners(p, { count: 5, opacity: 0.95, seed: 21 + i, sizes: [1.8, 2.8] })),
  ]
}

function favorites(l: ThemeLayout): Shape[] {
  const b = l.side
  if (!b) return []
  const under =
    b.tail > 40
      ? [
          part('tl-hold', { x: 0, y: b.h - b.tail, w: b.w, h: b.tail }, '', [
            glass(b.w, b.tail, b.icons ? 16 : 48, 39, 0.85, 1.15),
          ]),
        ]
      : []
  return [
    glass(b.w, b.h, b.icons ? 40 : 130, 33, 0.5),
    ...under,
    rainIn(b, HERE, 0.42),
    ...[37, 40].map((seed) =>
      runners(
        { ...HERE, w: b.w, h: b.h },
        { count: b.icons ? 2 : 4, opacity: b.icons ? 0.8 : 0.62, seed, sizes: [2, 3.6] },
      ),
    ),
  ]
}

function rows(l: ThemeLayout): Shape[] {
  const b = l.side
  if (!b) return []
  const r = rng(31)
  const still: Shape[] = []
  const moving: Shape[] = []
  levelled(b, () => 1.2).forEach((row, i) => {
    const y = row.edge
    still.push(rect(8, y - 1.5, b.w - 16, 0.8, LIGHT, row.live ? 0.4 : 0.16))
    if (row.live) {
      still.push(...hanging(12, b.w - 8, y - 0.5, r, b.icons ? 13 : 17, 2))
      if (i < 2) moving.push(drip(14 + r() * (b.w - 36), y + 1, b.icons ? 14 : 26, 13 + i * 3, i * 5 + 3))
    } else if (!b.icons) still.push(...hanging(60, b.w - 8, y - 0.8, r, 52, 1.2))
    if (row.active) still.push(rect(0, row.y, b.w, row.h - 2, 'url(#tl-wipe)'))
  })
  const wipe = gradient(
    'tl-wipe',
    [
      [0, '#cdeaff', 0.1],
      [1, '#cdeaff', 0.03],
    ],
    false,
  )
  return [svg(b.w, b.inner, still, [DROP_FILL, wipe]), ...moving]
}

function chat(l: ThemeLayout): Shape[] {
  const b = l.chat
  if (!b) return []
  return [
    glass(b.w, b.h, 120, 47, 0.34),
    glass(9, b.h, 34, 49, 0.9, 0.8),
    part('tl-hold', { x: b.w - 9, y: 0, w: 9, h: b.h }, '', [glass(9, b.h, 34, 51, 0.9, 0.8)]),
    rainIn(b, HERE, 0.36),
    runners({ ...HERE, w: 9, h: b.h }, { count: 2, opacity: 0.95, seed: 53, sizes: [1.8, 2.6] }),
    runners({ x: b.w - 9, y: 0, w: 9, h: b.h }, { count: 2, opacity: 0.95, seed: 58, sizes: [1.8, 2.6] }),
    runners({ x: 12, y: 0, w: b.w - 24, h: b.h }, { count: 5, opacity: 0.42, seed: 61, sizes: [2, 3.6] }),
  ]
}

function status(l: ThemeLayout): Shape[] {
  const b = l.status
  if (!b) return []
  const r = rng(53)
  const free = { x: b.free, y: b.low, w: b.w - b.free, h: b.h - b.low }
  const wide = free.w > 40
  return [
    glass(b.w, b.h, 110, 61, 0.45),
    svg(b.w, b.h, hanging(4, b.w, 0, r, 26, 1.8), [DROP_FILL]),
    ...(wide ? [clipBox(free, [glass(free.w, free.h, Math.round(free.w / 7), 63, 0.9, 1.1)])] : []),
    rainIn(b, HERE, 0.46),
    ...(wide ? [runners(free, { count: 12, opacity: 0.95, seed: 67, sizes: [2, 3.2] })] : []),
  ]
}

/** A band or a strip beside the video: heavy glass, what hangs under the frame. */
function stage(l: ThemeLayout, r: Box): Shape[] {
  const s = l.stage
  if (!s) return []
  const area = { x: s.x + r.x, y: s.y + r.y, w: r.w, h: r.h }
  const x0 = l.video.x - s.x
  const under = area.y >= l.video.y + l.video.h - 1
  const strip = r.h > r.w
  const rand = rng(61 + r.x + r.y)
  const art: Shape[] = []
  if (strip) art.push(part('tl-hold', r, '', [glass(r.w, r.h, Math.round((r.w * r.h) / 380), 70 + r.x, 0.9, 1.2)]))
  else if (under && r.h > 5) {
    art.push(svg(s.w, s.h, hanging(x0 + 6, x0 + l.video.w - 6, r.y + 1, rand, 19, 2.1), [DROP_FILL]))
  } else if (!under && r.h > 9) art.push(svg(s.w, s.h, hanging(4, s.w, 0, rand, 17, 2.2), [DROP_FILL]))
  art.push(rainIn(area, r, 0.65))
  if (strip && r.w >= 18) {
    art.push(runners(r, { count: Math.min(6, Math.round(r.w / 12)), opacity: 1, seed: 80 + r.x, sizes: [2.2, 4] }))
  }
  if (under && r.h > 5) {
    art.push(...times(2, (i) => drip(x0 + l.video.w * (0.27 + i * 0.41), r.y + 2, r.h, 11 + i * 4, i * 5)))
  }
  return art
}

function draw(l: ThemeLayout): LayerArt {
  return {
    title: title(l),
    side: favorites(l),
    rows: rows(l),
    chat: chat(l),
    status: status(l),
    stage: (r) => stage(l, r),
    back: (r) => sky(l, r),
  }
}

export const scene: LayerScene = { draw }
