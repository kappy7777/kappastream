// Where the app's bars are, for the art an animated theme draws into them.
// Read from the DOM rather than threaded through the components: the bars
// change size for many reasons (chat resize, sidebar mode, status rows, UI
// scale) and a drawing needs them all at once.

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface LayoutRow {
  /** From the top of the scrolled list. */
  y: number
  h: number
  live: boolean
  active: boolean
  /** Where the line under it runs, if not along its lower edge (levelled). */
  edge?: number
}

export interface TitleBox extends Box {
  /** The free stretches left and right of the search box, from the bar's left. */
  gaps: [number, number][]
}

export interface SideBox extends Box {
  icons: boolean
  /** The list's top, from the bar's. */
  head: number
  rows: LayoutRow[]
  /** The last row's lower edge, and the height the art has in the list: the
   *  list's, or the rows' when they are taller, and with a foot as much more
   *  as the foot needs past what is free. */
  end: number
  inner: number
  /** Whether the rows are taller than the list. */
  scrolls: boolean
  /** What the list has free under the last row. */
  room: number
  /** What is free under the last row, at least the foot. */
  tail: number
  /** The bottom of the sidebar, for a scene with a picture under the
   *  favorites: the end of the art stays there behind the list however long
   *  the list is, as if that much were free under the last row. */
  foot: number
}

export interface StatusBox extends Box {
  /** Right of `free` and below `low` the bar has no text. */
  free: number
  low: number
}

/** Everything in css px of the zoomed page, in window space. */
export interface ThemeLayout {
  w: number
  h: number
  /** The picture with its frame; a stand-in in the middle when nothing plays. */
  video: Box
  playing: boolean
  title: TitleBox | null
  side: SideBox | null
  chat: Box | null
  status: StatusBox | null
  stage: Box | null
}

/** Text widths change with every viewer count: rounded up so the art does not
 *  follow each of them. */
const FREE_STEP = 24

function boxOf(el: Element | null, k: number): Box | null {
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (r.width < 1 || r.height < 1) return null
  return {
    x: Math.round(r.left / k),
    y: Math.round(r.top / k),
    w: Math.round(r.width / k),
    h: Math.round(r.height / k),
  }
}

/** The right edge of what an element shows: a button's box, a text's run. */
function contentRight(el: Element): number {
  if (el.tagName === 'BUTTON') return el.getBoundingClientRect().right
  const range = document.createRange()
  range.selectNodeContents(el)
  return range.getBoundingClientRect().right
}

function readTitle(root: ParentNode, k: number): TitleBox | null {
  const bar = boxOf(root.querySelector('.bar'), k)
  if (!bar) return null
  const left = boxOf(root.querySelector('.bar-left'), k)
  const mid = boxOf(root.querySelector('.search-wrap'), k)
  const right = boxOf(root.querySelector('.bar-right'), k)
  const gaps: [number, number][] = []
  if (left && mid && mid.x - (left.x + left.w) > 60) gaps.push([left.x + left.w + 10 - bar.x, mid.x - 10 - bar.x])
  if (mid && right && right.x - (mid.x + mid.w) > 60) gaps.push([mid.x + mid.w + 10 - bar.x, right.x - 10 - bar.x])
  return { ...bar, gaps }
}

/** The foot a scene with a picture under the favorites is given. */
export const FOOT = 112
export const FOOT_ICONS = 64

function readSide(root: ParentNode, k: number, keepFoot: boolean): SideBox | null {
  const el = root.querySelector('.sidebar')
  const list = el?.querySelector<HTMLElement>('.sidebar-list')
  const bar = boxOf(el, k)
  const box = list ? boxOf(list, k) : null
  if (!el || !list || !bar || !box) return null
  const rows = [...list.querySelectorAll<HTMLElement>('.fav')].map((row) => ({
    // A row's glide is a relative offset, which offsetTop includes: the art is
    // drawn for where the row ends up.
    y: Math.round(row.offsetTop - (parseFloat(getComputedStyle(row).top) || 0)),
    h: Math.round(row.offsetHeight),
    live: !row.classList.contains('fav--offline') && !row.classList.contains('fav--error'),
    active: row.classList.contains('fav--active'),
  }))
  const last = rows[rows.length - 1]
  const end = last ? last.y + last.h : 0
  const icons = el.classList.contains('sidebar--icons')
  const foot = keepFoot ? (icons ? FOOT_ICONS : FOOT) : 0
  // The art goes on past the rows as far as the foot needs.
  const inner = Math.max(box.h, end) + Math.max(0, foot - Math.max(0, box.h - end))
  return {
    ...bar,
    icons,
    head: box.y - bar.y,
    rows,
    end,
    inner,
    scrolls: list.scrollHeight > list.clientHeight && end > list.clientHeight,
    room: Math.max(0, box.h - end),
    tail: inner - end,
    foot,
  }
}

function readStatus(root: ParentNode, k: number): StatusBox | null {
  const el = root.querySelector('.stream-info')
  const bar = boxOf(el, k)
  if (!el || !bar) return null
  const main = boxOf(el.querySelector('.stream-info-row--main'), k)
  let right = 0
  for (const c of el.querySelectorAll('.stream-info-row--meta > *, .stream-info-actions > *')) {
    right = Math.max(right, contentRight(c))
  }
  const free = right > 0 ? right / k - bar.x + 18 : bar.w
  return {
    ...bar,
    free: Math.min(bar.w, Math.ceil(free / FREE_STEP) * FREE_STEP),
    low: main ? main.y + main.h - bar.y : 0,
  }
}

/** `k` is the measured page zoom; `video` the framed picture in visual px, or
 *  null when nothing plays: the art then sits around the window's middle. */
export function measureLayout(
  root: ParentNode,
  win: { w: number; h: number },
  k: number,
  video: Box | null,
  foot = false,
): ThemeLayout {
  const z = k || 1
  const w = Math.round(win.w / z)
  const h = Math.round(win.h / z)
  // Multi-view: the grid is the picture, and no band is left around it.
  const grid = boxOf(root.querySelector('.mv-stage'), z)
  const v = grid
    ? grid
    : video
      ? {
          x: Math.round(video.x / z),
          y: Math.round(video.y / z),
          w: Math.round(video.w / z),
          h: Math.round(video.h / z),
        }
      : { x: Math.round(w * 0.22), y: Math.round(h * 0.22), w: Math.round(w * 0.56), h: Math.round(h * 0.56) }
  return {
    w,
    h,
    video: v,
    playing: grid !== null || video !== null,
    title: readTitle(root, z),
    side: readSide(root, z, foot),
    chat: boxOf(root.querySelector('.mv-chat') ?? root.querySelector('.chat:not(.chat--hidden)'), z),
    status: readStatus(root, z),
    stage: boxOf(root.querySelector('.player-fold'), z),
  }
}

/** The up to four rects of `box` that `hole` leaves, in `box`'s own space. */
export function around(box: Box, hole: Box): Box[] {
  const x0 = Math.max(0, Math.min(box.w, hole.x - box.x))
  const y0 = Math.max(0, Math.min(box.h, hole.y - box.y))
  const x1 = Math.max(x0, Math.min(box.w, hole.x + hole.w - box.x))
  const y1 = Math.max(y0, Math.min(box.h, hole.y + hole.h - box.y))
  return [
    { x: 0, y: 0, w: box.w, h: y0 },
    { x: 0, y: y1, w: box.w, h: box.h - y1 },
    { x: 0, y: y0, w: x0, h: y1 - y0 },
    { x: x1, y: y0, w: box.w - x1, h: y1 - y0 },
  ].filter((r) => r.w >= 2 && r.h >= 2)
}
