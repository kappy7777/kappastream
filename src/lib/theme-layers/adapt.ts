// Turns a scene written as drawing strings (art/) into shapes. The reader knows
// the few drawing elements and nothing else, so no markup reaches the browser's
// parser; whatever it does not know is an error. On the way it applies what
// keeps motion cheap: a fade never stays on a parent of something that moves,
// and distances in keyframes are written out.

import { crop, FIT, num, prop, reachOf, without, type Reach } from './crop'
import { fieldOf, framesCss, KK_CSS, pictures, resetIds } from './art/kit'
import type { ArtLayout, ArtTheme } from './art/types'
import type { LayerArt, LayerScene, Shape } from './kit'
import type { Box, ThemeLayout } from './layout'

const TAGS = new Set(
  'i b svg defs g path rect circle ellipse text linearGradient radialGradient stop clipPath pattern canvas'.split(' '),
)

export function readArt(art: string): Shape[] {
  const root: Shape[] = []
  const stack: { tag: string; kids: Shape[] }[] = [{ tag: '', kids: root }]
  for (const m of art.matchAll(/<(\/?)([A-Za-z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
    const top = stack[stack.length - 1]
    if (m[5] !== undefined) {
      if (top.tag === 'text') top.kids.push({ tag: 'text', text: m[5] })
      else if (m[5].trim() !== '') throw new Error(`stray text in art: ${m[5].slice(0, 40)}`)
      continue
    }
    const tag = m[2]
    if (!TAGS.has(tag)) throw new Error(`unknown element in art: ${tag}`)
    if (m[1]) {
      if (stack.pop()?.tag !== tag) throw new Error(`unbalanced ${tag} in art`)
      continue
    }
    const shape: Shape = { tag, attrs: {}, kids: [] }
    for (const a of m[3].matchAll(/([\w:-]+)="([^"]*)"/g)) {
      const [, name, value] = a
      if (/^on|href|^src/i.test(name) || /url\((?!#)/.test(value)) throw new Error(`not allowed in art: ${name}`)
      if (name === 'style') shape.style = value
      else shape.attrs![name] = value
    }
    top.kids.push(shape)
    if (!m[4]) stack.push({ tag, kids: shape.kids! })
  }
  if (stack.length !== 1) throw new Error('unbalanced art')
  return root
}

interface Sheet {
  frames: Map<string, string>
  rest: string
  used: Map<string, string>
}

function sheetOf(css: string): Sheet {
  const frames = new Map<string, string>()
  const rest = css.replace(/@keyframes ([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, (_, name: string, body: string) => {
    frames.set(name, body)
    return ''
  })
  return { frames, rest, used: new Map() }
}

/** Writes the element's own distances, and a fade it inherits, into its keyframes. */
function writeFrames(shape: Shape, sheet: Sheet, fade: number): { moves: boolean; fades: boolean } {
  const anim = prop(shape.style ?? '', 'animation')
  if (!anim || anim === 'none') return { moves: false, fades: false }
  let fades = false
  const out = anim.split(/,(?![^(]*\))/).map((one) => {
    const name = one
      .trim()
      .split(/\s+/)
      .find((w) => sheet.frames.has(w))
    if (!name) return one
    let body = sheet.frames.get(name)!
    body = body.replace(/var\((--\w+)\)/g, (_, v: string) => prop(shape.style ?? '', v) ?? '0px')
    const own = /opacity:/.test(body)
    if (own) {
      fades = true
      if (fade < 1) {
        body = body.replace(/opacity:\s*([\d.]+)/g, (_, v: string) => `opacity:${+(Number(v) * fade).toFixed(3)}`)
      }
    }
    let hash = 7
    for (let i = 0; i < body.length; i++) hash = (hash * 31 + body.charCodeAt(i)) | 0
    const id = `${name}-${(hash >>> 0).toString(36)}`
    sheet.used.set(id, body)
    return one.replace(name, id)
  })
  shape.style = `${without(shape.style ?? '', 'animation')};animation:${out.join(',')}`
  return { moves: true, fades }
}

const animated = (s: Shape): boolean =>
  (prop(s.style ?? '', 'animation') ?? 'none') !== 'none' || (s.kids ?? []).some(animated)

/** A moving box around one drawing may shrink to it: not if it paints itself. */
function mark(shape: Shape, sheet: Sheet): void {
  const only = shape.kids?.length === 1 && shape.kids[0].tag === 'svg' ? shape.kids[0] : null
  const style = shape.style ?? ''
  if (!only || /overflow:|(?:background|mask|border|box-shadow)[\w-]*:|(?:^|;)\s*transform:/.test(style)) return
  if (only.attrs?.viewBox !== `0 0 ${only.attrs?.width} ${only.attrs?.height}` || /overflow/.test(only.style ?? ''))
    return
  const names = (prop(style, 'animation') ?? '').split(/[\s,]+/).filter((w) => sheet.used.has(w))
  if (names.length === 0) return
  const bodies = names.map((n) => sheet.used.get(n)!).join('')
  // Distances in % of the box would change with it.
  if (/%[^{}]*\)/.test(bodies.replace(/[\d.]+%\s*(?=[,{])/g, ''))) return
  shape.attrs = { ...shape.attrs, [FIT]: /transform/.test(bodies) ? 'move' : 'fade' }
}

function settle(shape: Shape, sheet: Sheet, inherited: number): void {
  const style = shape.style ?? ''
  const given = prop(style, 'opacity')
  const own = given === undefined ? 1 : Number(given)
  const kidsMove = (shape.kids ?? []).some(animated)
  const { fades } = writeFrames(shape, sheet, inherited)
  let pass = 1
  if (!fades) {
    const total = own * inherited
    if (total < 1 || given !== undefined) shape.style = without(shape.style ?? '', 'opacity')
    if (total < 1) {
      if (kidsMove && shape.tag !== 'svg') pass = total
      else shape.style = `${shape.style ?? ''};opacity:${+total.toFixed(3)}`
    }
  }
  mark(shape, sheet)
  // Inside a drawing nothing moves on its own.
  if (shape.tag === 'svg' || shape.tag === 'canvas') return
  for (const kid of shape.kids ?? []) settle(kid, sheet, pass)
}

function shapesOf(art: string | undefined, sheet: Sheet): Shape[] {
  if (!art) return []
  // The document stops what moves (theme-layers.css), so that it goes on from
  // where it was; a scene only says what it shows while it is stopped.
  const shapes = readArt(art.replaceAll('infinite paused', 'infinite running'))
  for (const s of shapes) settle(s, sheet, 1)
  return shapes
}

/** Loose things that move by themselves, of one kind side by side. Each is a
 *  layer; native video, which shares the frame with the page, affords fewer. */
const CEILING = { native: 5, page: 16 }
/** Wider than this it is a sheet or a set that belongs together. */
const LOOSE = 260

function kindOf(s: Shape): string | null {
  const anim = prop(s.style ?? '', 'animation')
  if (!anim || anim === 'none') return null
  const w = num(s.style ?? '', 'width')
  if (!w || w > LOOSE) return null
  const name = /([a-z]+-[a-z0-9]+?)-[a-z0-9]+(?:\s|$)/.exec(anim)?.[1] ?? ''
  return name.startsWith('kk-x') ? null : name.replace(/\d+$/, '')
}

/** Plates over one another where the video shares the frame: the nearest say
 *  most, the finest dust behind them goes. */
const PLATES = 2

function thinPlates(shapes: Shape[], keep: number): Shape[] {
  let spare = shapes.filter((s) => s.attrs?.['data-p'] !== undefined).length - keep
  return shapes
    .filter((s) => s.attrs?.['data-p'] === undefined || spare-- <= 0)
    .map((s) => (s.tag === 'svg' || !s.kids?.length ? s : { ...s, kids: thinPlates(s.kids, keep) }))
}

function thin(shapes: Shape[], ceiling: number): Shape[] {
  const count = new Map<string, number>()
  for (const s of shapes) {
    const k = kindOf(s)
    if (k) count.set(k, (count.get(k) ?? 0) + 1)
  }
  const seen = new Map<string, number>()
  return shapes
    .filter((s) => {
      const k = kindOf(s)
      const n = k ? count.get(k)! : 0
      if (!k || n <= ceiling) return true
      const i = seen.get(k) ?? 0
      seen.set(k, i + 1)
      return Math.floor(((i + 1) * ceiling) / n) > Math.floor((i * ceiling) / n)
    })
    .map((s) => (s.tag === 'svg' || !s.kids?.length ? s : { ...s, kids: thin(s.kids, ceiling) }))
}

const AVATAR = { x: 27, r: 15 }

const wholeOf = (b: Box): Box => ({ x: 0, y: 0, w: b.w, h: b.h })

/** The layout in the terms the drawing strings use. */
function artLayout(l: ThemeLayout, native: boolean, paused: boolean): ArtLayout | null {
  const title = l.title
  // Multi-view has no band around a video: the grid fills its place.
  const stage = l.stage ?? l.video
  if (!title) return null
  const gap = (i: number): [number, number] => title.gaps[i] ?? [title.w, title.w]
  const v = { x: l.video.x - stage.x, y: l.video.y - stage.y, w: l.video.w, h: l.video.h }
  const side = l.side
  return {
    W: l.w,
    H: l.h,
    play: paused ? 'paused' : 'live',
    playing: l.playing,
    native,
    title: { ...title, gaps: [gap(0), gap(1)] },
    chat: l.chat,
    status: l.status,
    stage: { ...stage, v },
    side: side && {
      ...side,
      rows: side.rows.map((r) => ({
        ...r,
        av: { x: side.icons ? side.w / 2 : AVATAR.x, y: r.y + r.h / 2, r: AVATAR.r },
      })),
    },
  }
}

/** How far the active row's marker reaches above its row (theme-layers.css). */
export const MARKER_RISE = 12

/** The active row's field as the marker's clip-path. */
function markerCut(L: ArtLayout, theme: ArtTheme): string | undefined {
  const field = fieldOf(L, theme.seam)
  if (!field) return undefined
  const px = (v: number): string => `${Math.round(v * 10) / 10}px`
  return `polygon(${field.points.map(([x, y]) => `${px(x)} ${px(y - field.top + MARKER_RISE)}`).join(',')})`
}

export function adapt(theme: ArtTheme): LayerScene {
  return {
    keep: theme.keep,
    foot: theme.foot,
    draw(l: ThemeLayout, native = false, paused = false): LayerArt {
      const al = artLayout(l, native, paused)
      if (!al) return {}
      resetIds()
      pictures.clear()
      const out = theme.draw(al)
      // Nothing plays: what hugs the frame has none to hug, what fills the stage does.
      if (!l.playing) out.stage = theme.draw({ ...al, stage: { ...al.stage, v: wholeOf(al.stage) } }).stage
      const sheet = sheetOf(KK_CSS + framesCss() + theme.css + (out.css ?? ''))
      const ceiling = native ? CEILING.native : CEILING.page
      const of = (art: string | undefined): Shape[] => {
        const shapes = thin(shapesOf(art, sheet), ceiling)
        return native ? thinPlates(shapes, theme.plates ?? PLATES) : shapes
      }
      const whole = l.stage ?? l.video
      const reach: Reach = (animation) => {
        const name = animation.split(/\s+/).find((w) => sheet.used.has(w))
        return name ? reachOf(sheet.used.get(name)!) : { px: 0, scale: 0, moves: false, turns: false }
      }
      const bar = (art: string | undefined, b: Box | null): Shape[] =>
        b ? crop(of(art), { x: 0, y: 0, w: b.w, h: b.h }, b.w, b.h, reach) : []
      const stage = of(out.stage)
      const back = of(out.back)
      // The rows' art in the list scrolls with it; what lies in the foot is
      // shown apart, at the bottom of the sidebar behind the list.
      const side = l.side
      const rows = side ? of(out.rows) : []
      const list = side ? side.inner - side.foot : 0
      const art: LayerArt = {
        title: bar(out.title, l.title),
        side: bar(out.side, l.side),
        rows: side ? crop(rows, { x: 0, y: 0, w: side.w, h: list }, side.w, side.inner, reach) : [],
        foot: side?.foot ? crop(rows, { x: 0, y: list, w: side.w, h: side.foot }, side.w, side.inner, reach) : [],
        field: markerCut(al, theme),
        chat: bar(out.chat, l.chat),
        status: bar(out.status, l.status),
        stage: (r: Box) => crop(stage, r, whole.w, whole.h, reach),
        back: (r: Box) => crop(back, r, l.w, l.h, reach),
        free: of(out.free),
        scene: of(out.city),
        after: out.after,
      }
      art.css = sheet.rest + [...sheet.used].map(([name, body]) => `@keyframes ${name}{${body}}`).join('')
      return art
    },
  }
}
