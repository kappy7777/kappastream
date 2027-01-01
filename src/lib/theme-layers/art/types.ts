// What a scene gets and gives.

import type { Box, LayoutRow } from '../layout'

export interface ArtRow extends LayoutRow {
  edge: number
  /** The avatar's circle. */
  av: { x: number; y: number; r: number }
}

export interface ArtSide extends Box {
  icons: boolean
  head: number
  rows: ArtRow[]
  end: number
  inner: number
  scrolls: boolean
  room: number
  tail: number
  foot: number
}

export interface ArtStatus extends Box {
  free: number
  low: number
}

/** The layout in the terms the scenes use. */
export interface ArtLayout {
  W: number
  H: number
  play: 'live' | 'paused'
  /** Whether there is a picture; without one `stage.v` is only its place. */
  playing: boolean
  /** The video lies under the page and shares its frames with it. */
  native: boolean
  title: Box & { gaps: [number, number][] }
  side: ArtSide | null
  chat: Box | null
  status: ArtStatus | null
  stage: Box & { v: Box }
}

/** One drawing per part, as strings the adapter reads. */
export interface ArtOut {
  title?: string
  side?: string
  rows?: string
  chat?: string
  status?: string
  stage?: string
  back?: string
  /** Window-wide, and never over the picture: needs no cutting. */
  free?: string
  /** Inside the theme's own scene. */
  city?: string
  css?: string
  after?: (root: ParentNode) => () => void
}

export interface ArtTheme {
  /** Whether the theme's own scene stays behind the layers. */
  keep: boolean
  css: string
  /** Plates over one another under native video, if not the usual number. */
  plates?: number
  /** Whether it draws a picture under the favorites, which then stays at the
   *  foot of the sidebar behind the list, however long the list is. */
  foot?: boolean
  /** Where the line under a row runs: its lower edge at a given x. What marks
   *  the active row ends there instead of at the row's own straight edge. */
  seam?: Seam
  /** How far above a row's edge the middle of its line is, if not that of its
   *  seam. The line is let down by as much. */
  rise?: (q: Edge) => number
  /** How far the seam travels to the right per round, where the line moves. */
  drift?: number
  draw: (L: ArtLayout) => ArtOut
}

export type Rng = () => number

/** A piece of drawing that repeats. */
export interface Tile {
  w: number
  h: number
  body: string
  defs: string
}

/** A gradient's stop: place, colour, opacity. */
export type Stop = readonly (number | string)[]

/** The lower edge of a live card. */
export type Seam = (q: Edge) => (x: number) => number
export interface Edge {
  cx: number
  /** Half its length. */
  m: number
  y: number
  k: number
  act: boolean
  live: boolean
  /** Strength of what is drawn: more on the active card. */
  o: (q: number) => number
  R: Rng
  i: number
}

/** x, y, radius, colour, opacity, soft, and for a flake its flatness and turn. */
export type Dot = [number, number, number, number[], number, boolean, number?, number?]
