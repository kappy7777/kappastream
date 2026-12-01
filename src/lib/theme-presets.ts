// What a theme's extras are set to, as one value, and the presets that keep one
// per theme. Stored as JSON under one key; every field is validated on its own,
// so a preset written by another version keeps what is still understood.

import {
  BAR_LINES,
  FRAME_SPEED_DEFAULT,
  FRAME_SPEED_MAX,
  FRAME_SPEED_MIN,
  FRAME_SPEED_STEP,
  GLASS_OPACITY_MAX,
  GLASS_OPACITY_MIN,
  GLASS_OPACITY_STEP,
  MV_FRAMES,
  THEME_FRAME_SIZES,
  type BarLines,
  type MvFrames,
  type ThemeFrameSize,
} from './theme-fx'

export interface ThemeLook {
  frame: ThemeFrameSize
  mvFrames: MvFrames
  frameMotion: boolean
  /** In percent of the frame's own speed. */
  frameSpeed: number
  /** The bars' opacity in percent; null is the theme's own. */
  glass: number | null
  lines: BarLines
  linesMotion: boolean
}

export type ThemePresets = Readonly<Record<string, ThemeLook>>

function stepPercent(n: number, min: number, max: number, step: number): number {
  return Math.max(min, Math.min(max, Math.round(n / step) * step))
}

export function clampFrameSpeed(n: number): number {
  return stepPercent(n, FRAME_SPEED_MIN, FRAME_SPEED_MAX, FRAME_SPEED_STEP)
}

export function clampGlassOpacity(n: number): number {
  return stepPercent(n, GLASS_OPACITY_MIN, GLASS_OPACITY_MAX, GLASS_OPACITY_STEP)
}

/** Any value as a look; what is missing or junk takes its default. */
export function asThemeLook(value: unknown): ThemeLook {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null)
  const glass = num(v.glass)
  return {
    frame: THEME_FRAME_SIZES.find((f) => f === v.frame) ?? 'off',
    mvFrames: MV_FRAMES.find((f) => f === v.mvFrames) ?? 'gallery',
    frameMotion: v.frameMotion !== false,
    frameSpeed: clampFrameSpeed(num(v.frameSpeed) ?? FRAME_SPEED_DEFAULT),
    glass: glass === null ? null : clampGlassOpacity(glass),
    lines: BAR_LINES.find((l) => l === v.lines) ?? 'off',
    linesMotion: v.linesMotion !== false,
  }
}

export function sameLook(a: ThemeLook, b: ThemeLook): boolean {
  return (Object.keys(a) as (keyof ThemeLook)[]).every((k) => a[k] === b[k])
}

/** The stored presets; anything unreadable is none. A theme this build does not
 *  have keeps its entry, which a build that has it can still use. */
export function parseThemePresets(raw: string | null): ThemePresets {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed)
        .filter(([, look]) => typeof look === 'object' && look !== null)
        .map(([id, look]) => [id, asThemeLook(look)]),
    )
  } catch {
    return {}
  }
}
