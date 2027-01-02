/** The solid (flat-colour) built-in themes. */
export type SolidThemeId =
  | 'ayu-mirage'
  | 'blacklight'
  | 'catppuccin'
  | 'catppuccin-latte'
  | 'azure'
  | 'crimson'
  | 'pearl'
  | 'dark-purple'
  | 'dracula'
  | 'blush'
  | 'forest'
  | 'gruvbox'
  | 'gruvbox-light'
  | 'hazard'
  | 'cream'
  | 'kanagawa'
  | 'light-purple'
  | 'wine'
  | 'midnight'
  | 'monokai'
  | 'nord'
  | 'one-dark'
  | 'redline'
  | 'riptide'
  | 'rose-pine'
  | 'mint'
  | 'slate'
  | 'solarized'
  | 'solarized-light'
  | 'synthwave'
  | 'orange'
  | 'tokyo-night'
  | 'toxin'
  | 'amethyst'

/** The gradient built-in themes: a glow-lit backdrop under see-through panels
 *  (palettes in app.css, the recipe in theme-fx.css). */
export type GradientThemeId =
  | 'abyss'
  | 'acid'
  | 'amber'
  | 'aurora'
  | 'bayou'
  | 'bloodmoon'
  | 'coral'
  | 'dune'
  | 'dusk'
  | 'ember'
  | 'gilded'
  | 'graphite'
  | 'honey'
  | 'indigo'
  | 'jade'
  | 'lagoon'
  | 'magma'
  | 'monsoon'
  | 'moss'
  | 'nebula'
  | 'neon'
  | 'opal'
  | 'orchid'
  | 'pulse'
  | 'sapphire'
  | 'starlight'
  | 'synthwave-night'
  | 'terminal'
  | 'ultraviolet'

/** The animated built-in themes: each wears a gradient palette and adds a
 *  backdrop motion. The seasonal ones (Christmas, New Year, Sakura), the
 *  abstract ones and Neon Coast have no gradient twin. */
export type AnimatedThemeId =
  | 'abyss-current'
  | 'acid-plasma'
  | 'amber-radar'
  | 'aurora-curtains'
  | 'bayou-fireflies'
  | 'bloodmoon-eclipse'
  | 'chladni'
  | 'christmas'
  | 'coral-tide'
  | 'dune-sandstorm'
  | 'dusk-gliders'
  | 'ember-rise'
  | 'gilded-sheen'
  | 'graphite-fog'
  | 'honey-hive'
  | 'indigo-lanterns'
  | 'jade-koi'
  | 'kintsugi'
  | 'lagoon-caustics'
  | 'magma-lamp'
  | 'monsoon-rain'
  | 'moss-contour'
  | 'nebula-drift'
  | 'neon-coast'
  | 'neon-skyline'
  | 'new-year'
  | 'opal-prism'
  | 'orchid-bloom'
  | 'pulse-equalizer'
  | 'sakura'
  | 'sapphire-night'
  | 'silver-snowfall'
  | 'starlight-warp'
  | 'synthwave-grid'
  | 'terminal-cascade'
  | 'ultraviolet-jellies'

export type BuiltInThemeId = SolidThemeId | GradientThemeId | AnimatedThemeId

/**
 * Runtime custom themes live in localStorage under `custom-…` ids (see
 * custom-themes.svelte.ts) — namespaced so they can never collide with a
 * built-in id, and applied by setting the 20 theme properties on the document
 * root instead of a compile-time CSS block.
 */
export type ThemeId = BuiltInThemeId | CustomThemeId

import {
  hasCustomTheme,
  getCustomTheme,
  applyThemeProperties,
  clearThemeProperties,
  type CustomThemeId,
} from './custom-themes.svelte'
import { appliedFrameArt, appliedMotion } from './applied-motion.svelte'
import { parseContentLanguages, type ContentLanguage } from './content-languages'
import { isPipWindow } from './pip-window'
import { STORAGE_KEYS, type StorageKey, type StorageKeyArg } from './storage-keys'
import {
  applyGlassOpacity,
  applyThemeExtras,
  applyThemeFx,
  BAR_LINES,
  FRAME_SPEED_DEFAULT,
  glassOpacityOf,
  MV_FRAMES,
  THEME_FRAME_SIZES,
  type BarLines,
  type MvFrames,
  type ThemeFrameSize,
} from './theme-fx'
import {
  clampFrameSpeed,
  clampGlassOpacity,
  parseThemePresets,
  sameLook,
  type ThemeLook,
  type ThemePresets,
} from './theme-presets'

export type SortMode = 'auto' | 'manual'

/** The picker group a built-in theme lists under (Settings → Appearance). */
export type ThemeGroup = 'solid' | 'gradient' | 'animated'

/** An animated theme's backdrop motion: names a `[data-motion]` block of the
 *  backdrop layer in theme-fx.css. */
export type ThemeMotion =
  | 'drift'
  | 'current'
  | 'rise'
  | 'eclipse'
  | 'curtains'
  | 'night'
  | 'bloom'
  | 'sheen'
  | 'grid'
  | 'plasma'
  | 'fog'
  | 'snow'
  | 'snowfall'
  | 'warp'
  | 'radar'
  | 'tide'
  | 'fireflies'
  | 'fireworks'
  | 'rain'
  | 'petals'
  | 'sand'
  | 'cascade'
  | 'prism'
  | 'koi'
  | 'caustics'
  | 'lava'
  | 'lanterns'
  | 'skyline'
  | 'equalizer'
  | 'hive'
  | 'gliders'
  | 'contour'
  | 'jellies'
  | 'chladni'
  | 'kintsugi'
  | 'coast'

export interface ThemeMeta {
  id: BuiltInThemeId
  label: string
  /** The accent as #rrggbb (the custom-theme editor's base list shows it). */
  swatch: string
  group: ThemeGroup
  /** Gradient and animated themes: the picker swatch's CSS background. */
  preview?: string
  /** Animated themes: the backdrop motion. */
  motion?: ThemeMotion
  /** Gradient and animated themes: the motion whose video frame it wears. */
  frameArt?: ThemeMotion
}

const SOLID_THEMES: ReadonlyArray<{ id: SolidThemeId; label: string; swatch: string }> = [
  { id: 'ayu-mirage', label: 'Ayu Mirage', swatch: '#FFCC66' },
  { id: 'blacklight', label: 'Blacklight', swatch: '#B388FF' },
  { id: 'catppuccin', label: 'Catppuccin', swatch: '#CBA6F7' },
  { id: 'catppuccin-latte', label: 'Catppuccin Latte', swatch: '#8839EF' },
  { id: 'azure', label: 'Cornflower', swatch: '#2E70C7' },
  { id: 'crimson', label: 'Crimson', swatch: '#E5484D' },
  { id: 'pearl', label: 'Copper', swatch: '#B85E2F' },
  { id: 'dark-purple', label: 'Dark Purple', swatch: '#8A3FE0' },
  { id: 'dracula', label: 'Dracula', swatch: '#BD93F9' },
  { id: 'blush', label: 'Dusty Rose', swatch: '#CC4858' },
  { id: 'forest', label: 'Forest', swatch: '#3FB27F' },
  { id: 'gruvbox', label: 'Gruvbox', swatch: '#FABD2F' },
  { id: 'gruvbox-light', label: 'Gruvbox Light', swatch: '#D65D0E' },
  { id: 'hazard', label: 'Hazard', swatch: '#FF9A3C' },
  { id: 'cream', label: 'Honey', swatch: '#E5A50A' },
  { id: 'kanagawa', label: 'Kanagawa', swatch: '#7E9CD8' },
  { id: 'light-purple', label: 'Light Purple', swatch: '#C49BFF' },
  { id: 'wine', label: 'Merlot', swatch: '#B22D4A' },
  { id: 'midnight', label: 'Midnight', swatch: '#5B8CFF' },
  { id: 'monokai', label: 'Monokai', swatch: '#FD971F' },
  { id: 'nord', label: 'Nord', swatch: '#88C0D0' },
  { id: 'one-dark', label: 'One Dark', swatch: '#61AFEF' },
  { id: 'redline', label: 'Redline', swatch: '#FF6B7A' },
  { id: 'riptide', label: 'Riptide', swatch: '#38B6FF' },
  { id: 'rose-pine', label: 'Rosé Pine', swatch: '#C4A7E7' },
  { id: 'mint', label: 'Sage', swatch: '#3F8B43' },
  { id: 'slate', label: 'Slate', swatch: '#7A6B4B' },
  { id: 'solarized', label: 'Solarized', swatch: '#268BD2' },
  { id: 'solarized-light', label: 'Solarized Light', swatch: '#268BD2' },
  { id: 'synthwave', label: 'Synthwave', swatch: '#FF7ED4' },
  { id: 'orange', label: 'Tangerine', swatch: '#E07414' },
  { id: 'tokyo-night', label: 'Tokyo Night', swatch: '#7AA2F7' },
  { id: 'toxin', label: 'Toxin', swatch: '#46E08A' },
  { id: 'amethyst', label: 'Amethyst', swatch: '#6D5DD3' },
]

/** The colours a gradient swatch previews: the accent running into its
 *  companion over the backdrop's deep base. */
interface GradientSwatch {
  accent: string
  accent2: string
  deep: string
}

function gradientPreview(c: GradientSwatch): string {
  return `linear-gradient(135deg, ${c.accent2} 0%, ${c.accent} 45%, ${c.deep} 100%)`
}

const GRADIENT_PALETTES: ReadonlyArray<{ id: GradientThemeId; label: string } & GradientSwatch> = [
  { id: 'abyss', label: 'Abyss', accent: '#22D3EE', accent2: '#67E8F9', deep: '#062229' },
  { id: 'acid', label: 'Acid', accent: '#A3E635', accent2: '#D9F99D', deep: '#16240A' },
  { id: 'amber', label: 'Amber', accent: '#FFB020', accent2: '#FFD580', deep: '#241704' },
  { id: 'aurora', label: 'Aurora', accent: '#34D399', accent2: '#5EEAD4', deep: '#06241A' },
  { id: 'bayou', label: 'Bayou', accent: '#E3F25C', accent2: '#F6FFB0', deep: '#0E1E08' },
  { id: 'bloodmoon', label: 'Bloodmoon', accent: '#FF4D6A', accent2: '#FF8095', deep: '#2A0610' },
  { id: 'coral', label: 'Coral', accent: '#FF7A66', accent2: '#FFB3A6', deep: '#051F30' },
  { id: 'dune', label: 'Dune', accent: '#E0A96D', accent2: '#F5D3A6', deep: '#24150A' },
  { id: 'dusk', label: 'Dusk', accent: '#FF9A76', accent2: '#FFD2BD', deep: '#120F30' },
  { id: 'ember', label: 'Ember', accent: '#FF8A3D', accent2: '#FFB066', deep: '#2A1006' },
  { id: 'gilded', label: 'Gilded', accent: '#F5C542', accent2: '#FFE08A', deep: '#261A06' },
  { id: 'graphite', label: 'Graphite', accent: '#D4D8E0', accent2: '#FFFFFF', deep: '#1A1B1F' },
  { id: 'honey', label: 'Honeycomb', accent: '#FFC21A', accent2: '#FFE680', deep: '#1E1204' },
  { id: 'indigo', label: 'Indigo', accent: '#FFC477', accent2: '#FFE9C4', deep: '#090A26' },
  { id: 'jade', label: 'Jade', accent: '#5FE3B0', accent2: '#C9F7E4', deep: '#04201A' },
  { id: 'lagoon', label: 'Lagoon', accent: '#2EE6D0', accent2: '#9FF7EA', deep: '#04232A' },
  { id: 'magma', label: 'Magma', accent: '#FF6A3D', accent2: '#FFC09A', deep: '#22051A' },
  { id: 'monsoon', label: 'Monsoon', accent: '#5CC8FF', accent2: '#A8E2FF', deep: '#0C1622' },
  { id: 'moss', label: 'Moss', accent: '#9FD468', accent2: '#D8EFB8', deep: '#0C160A' },
  { id: 'nebula', label: 'Nebula', accent: '#A066FF', accent2: '#D08BFF', deep: '#12082A' },
  { id: 'neon', label: 'Neon', accent: '#D65CFF', accent2: '#F0B3FF', deep: '#1A0828' },
  { id: 'opal', label: 'Opal', accent: '#C4A8FF', accent2: '#A8F0FF', deep: '#12122A' },
  { id: 'orchid', label: 'Orchid', accent: '#FF5CC8', accent2: '#FF99DE', deep: '#2A0620' },
  { id: 'pulse', label: 'Pulse', accent: '#FF3D9A', accent2: '#FFA6D2', deep: '#0A0A26' },
  { id: 'sapphire', label: 'Sapphire', accent: '#4F8BFF', accent2: '#7FB0FF', deep: '#081530' },
  { id: 'starlight', label: 'Starlight', accent: '#8C9EFF', accent2: '#D6DEFF', deep: '#0B0C2E' },
  { id: 'synthwave-night', label: 'Synthwave Night', accent: '#FF4FD8', accent2: '#5AB8FF', deep: '#1A0A33' },
  { id: 'terminal', label: 'Terminal', accent: '#3DFF7F', accent2: '#B0FFCB', deep: '#04190C' },
  { id: 'ultraviolet', label: 'Ultraviolet', accent: '#8F6BFF', accent2: '#8FF8FF', deep: '#0B0626' },
]

/** Each animated theme: its id, label, motion, and the gradient palette it
 *  wears (app.css lists the id in that palette's selector), or the colours of
 *  a palette of its own. */
const ANIMATED_SPECS: ReadonlyArray<{
  id: AnimatedThemeId
  label: string
  motion: ThemeMotion
  palette: GradientThemeId | GradientSwatch
}> = [
  { id: 'abyss-current', label: 'Abyss Current', motion: 'current', palette: 'abyss' },
  { id: 'acid-plasma', label: 'Acid Plasma', motion: 'plasma', palette: 'acid' },
  { id: 'amber-radar', label: 'Amber Radar', motion: 'radar', palette: 'amber' },
  { id: 'aurora-curtains', label: 'Aurora Curtains', motion: 'curtains', palette: 'aurora' },
  { id: 'bayou-fireflies', label: 'Bayou Fireflies', motion: 'fireflies', palette: 'bayou' },
  { id: 'bloodmoon-eclipse', label: 'Bloodmoon Eclipse', motion: 'eclipse', palette: 'bloodmoon' },
  {
    id: 'chladni',
    label: 'Chladni',
    motion: 'chladni',
    palette: { accent: '#F0CF8A', accent2: '#FFF0CC', deep: '#10151C' },
  },
  {
    id: 'christmas',
    label: 'Christmas',
    motion: 'snow',
    palette: { accent: '#FF4D5E', accent2: '#FFC4CB', deep: '#2E0610' },
  },
  { id: 'coral-tide', label: 'Coral Tide', motion: 'tide', palette: 'coral' },
  { id: 'dune-sandstorm', label: 'Dune Sandstorm', motion: 'sand', palette: 'dune' },
  { id: 'dusk-gliders', label: 'Dusk Gliders', motion: 'gliders', palette: 'dusk' },
  { id: 'ember-rise', label: 'Ember Rise', motion: 'rise', palette: 'ember' },
  { id: 'gilded-sheen', label: 'Gilded Sheen', motion: 'sheen', palette: 'gilded' },
  { id: 'graphite-fog', label: 'Graphite Fog', motion: 'fog', palette: 'graphite' },
  { id: 'honey-hive', label: 'Honey Hive', motion: 'hive', palette: 'honey' },
  { id: 'indigo-lanterns', label: 'Indigo Lanterns', motion: 'lanterns', palette: 'indigo' },
  { id: 'jade-koi', label: 'Jade Koi', motion: 'koi', palette: 'jade' },
  {
    id: 'kintsugi',
    label: 'Kintsugi',
    motion: 'kintsugi',
    palette: { accent: '#E6B95A', accent2: '#FFF0C4', deep: '#0B211D' },
  },
  { id: 'lagoon-caustics', label: 'Lagoon Caustics', motion: 'caustics', palette: 'lagoon' },
  { id: 'magma-lamp', label: 'Magma Lamp', motion: 'lava', palette: 'magma' },
  { id: 'monsoon-rain', label: 'Monsoon Rain', motion: 'rain', palette: 'monsoon' },
  { id: 'moss-contour', label: 'Moss Contour', motion: 'contour', palette: 'moss' },
  { id: 'nebula-drift', label: 'Nebula Drift', motion: 'drift', palette: 'nebula' },
  {
    id: 'neon-coast',
    label: 'Neon Coast',
    motion: 'coast',
    palette: { accent: '#FF6FA8', accent2: '#FFC27A', deep: '#110B1E' },
  },
  { id: 'neon-skyline', label: 'Neon Skyline', motion: 'skyline', palette: 'neon' },
  {
    id: 'new-year',
    label: 'New Year',
    motion: 'fireworks',
    palette: { accent: '#FFD166', accent2: '#FFF1C7', deep: '#080E26' },
  },
  { id: 'opal-prism', label: 'Opal Prism', motion: 'prism', palette: 'opal' },
  { id: 'orchid-bloom', label: 'Orchid Bloom', motion: 'bloom', palette: 'orchid' },
  { id: 'pulse-equalizer', label: 'Pulse Equalizer', motion: 'equalizer', palette: 'pulse' },
  {
    id: 'sakura',
    label: 'Sakura',
    motion: 'petals',
    palette: { accent: '#FF9EC2', accent2: '#FFD6E6', deep: '#22091C' },
  },
  { id: 'sapphire-night', label: 'Sapphire Night', motion: 'night', palette: 'sapphire' },
  {
    id: 'silver-snowfall',
    label: 'Silver Snowfall',
    motion: 'snowfall',
    palette: { accent: '#BFE0FF', accent2: '#F4FAFF', deep: '#0A1626' },
  },
  { id: 'starlight-warp', label: 'Starlight Warp', motion: 'warp', palette: 'starlight' },
  { id: 'synthwave-grid', label: 'Synthwave Grid', motion: 'grid', palette: 'synthwave-night' },
  { id: 'terminal-cascade', label: 'Terminal Cascade', motion: 'cascade', palette: 'terminal' },
  { id: 'ultraviolet-jellies', label: 'Ultraviolet Jellies', motion: 'jellies', palette: 'ultraviolet' },
]

function animatedTheme(spec: (typeof ANIMATED_SPECS)[number]): ThemeMeta {
  const c = typeof spec.palette === 'string' ? GRADIENT_PALETTES.find((g) => g.id === spec.palette) : spec.palette
  if (!c) throw new Error(`animated theme ${spec.id} names no gradient palette`)
  return {
    id: spec.id,
    label: spec.label,
    swatch: c.accent,
    group: 'animated',
    preview: gradientPreview(c),
    motion: spec.motion,
    frameArt: spec.motion,
  }
}

export const THEMES: ReadonlyArray<ThemeMeta> = [
  ...SOLID_THEMES.map((t): ThemeMeta => ({ ...t, group: 'solid' })),
  ...GRADIENT_PALETTES.map((g): ThemeMeta => ({
    id: g.id,
    label: g.label,
    swatch: g.accent,
    group: 'gradient',
    preview: gradientPreview(g),
    frameArt: ANIMATED_SPECS.find((a) => a.palette === g.id)?.motion,
  })),
  ...ANIMATED_SPECS.map(animatedTheme),
]

// Every persistence key lives in ./storage-keys — the single registry; see
// its header for the never-rename rule. Behavioral notes sit with the
// reader/writer functions below.
export const MAX_MUTED_USERS = 100

// Experimental native video engine (mpv-embed builds): the hardware-decode
// mode passed to mpv's `hwdec` property. `auto-safe` is the default: mpv picks
// a method it knows to work and decodes in software where there is none. The
// Settings UI offers only the entries valid for the running platform, but the
// store validates against the full set so a stored value is never garbage.
export type MpvHwdec = 'no' | 'auto-safe' | 'nvdec' | 'vaapi' | 'videotoolbox' | 'd3d11va'
export const MPV_HWDEC_VALUES: readonly MpvHwdec[] = ['no', 'auto-safe', 'nvdec', 'vaapi', 'videotoolbox', 'd3d11va']
export const MPV_HWDEC_DEFAULT: MpvHwdec = 'auto-safe'

export function isMpvHwdec(v: string | null): v is MpvHwdec {
  return v !== null && (MPV_HWDEC_VALUES as readonly string[]).includes(v)
}

/** The icon in the system tray; the names are the host's. */
export type TrayIcon = 'purple' | 'white' | 'black'
export const TRAY_ICONS: readonly TrayIcon[] = ['purple', 'white', 'black']
const TRAY_ICON_DEFAULT: TrayIcon = 'purple'

export const UI_SCALE_MIN = 0.5
export const UI_SCALE_MAX = 4
export const UI_SCALE_STEP = 0.05
// The out-of-the-box scale. On WebKitGTK (Linux) and WKWebView (macOS),
// 1× reads small both on laptop-density panels and on large displays, so
// they start at 1.25×; WebView2 (Windows) already renders 1× at the size
// the design was drawn for, where 1.25× oversizes the UI. Both are
// ABSENT-key fallbacks only — an explicitly saved scale is never
// overridden. The platform split resolves asynchronously (the store is
// constructed long before the `target_os` round-trip can answer), so the
// store boots on UI_SCALE_DEFAULT and notePlatformOs() moves Windows to
// its own value — see there.
export const UI_SCALE_DEFAULT = 1.25
export const UI_SCALE_DEFAULT_WINDOWS = 1
export const UI_SCALE_PRESETS: ReadonlyArray<number> = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4] as const

function safeRead(key: StorageKeyArg): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeWrite(key: StorageKeyArg, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* ignore */
  }
}

function safeRemove(key: StorageKeyArg): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

function readTheme(): ThemeId {
  const v = safeRead(STORAGE_KEYS.theme)
  if (v) {
    // Custom ids are validated against the runtime registry (they are stored
    // data, not compile-time CSS); an unknown id of either kind falls back.
    if (v.startsWith('custom-')) {
      if (hasCustomTheme(v)) return v as CustomThemeId
      return 'amethyst'
    }
    if (THEMES.some((t) => t.id === v)) return v as BuiltInThemeId
  }
  return 'amethyst'
}

function readChatVisible(): boolean {
  const v = safeRead(STORAGE_KEYS.chatVisible)
  if (v === 'false') return false
  return true
}

function readChatTimestamps(): boolean {
  return safeRead(STORAGE_KEYS.chatTimestamps) === 'true'
}

function readMentionUsername(): string {
  const v = safeRead(STORAGE_KEYS.mentionUsername)
  if (!v) return ''
  return v
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 25)
}

function readVolume(): number {
  const v = safeRead(STORAGE_KEYS.volume)
  if (!v) return 1
  const n = parseFloat(v)
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1
}

function readMuted(): boolean {
  const v = safeRead(STORAGE_KEYS.muted)
  return v === 'true'
}

function readLowLatency(): boolean {
  return safeRead(STORAGE_KEYS.lowLatency) === 'true'
}

function readKeepAwake(): boolean {
  return safeRead(STORAGE_KEYS.keepAwake) !== 'false'
}

// Experimental native video engine — default OFF (opt-in experiment; the
// toggle is only even SHOWN when the build carries the mpv-embed feature and
// the native surface initialized, see mpv_available in src-tauri/src/mpv/).
function readMpvEngine(): boolean {
  return safeRead(STORAGE_KEYS.mpvEngine) === 'true'
}

function readMpvHwdec(): MpvHwdec {
  const v = safeRead(STORAGE_KEYS.mpvHwdec)
  return isMpvHwdec(v) ? v : MPV_HWDEC_DEFAULT
}

function readTrayIcon(): TrayIcon {
  const v = safeRead(STORAGE_KEYS.trayIcon)
  return TRAY_ICONS.find((icon) => icon === v) ?? TRAY_ICON_DEFAULT
}

function readCloseToTray(): boolean {
  // Default OFF: closing the window quits, which is what most apps do and
  // what a fresh install should do. Running in the tray is opt-in via
  // Settings for users who want background notifications. The toggle
  // writes explicit values both ways, so an install that opted in under
  // the old default-on reading keeps its stored 'true'; junk falls back
  // to the default.
  return safeRead(STORAGE_KEYS.closeToTray) === 'true'
}

// Default OFF: any program of the user's session can read the system's media
// controls, and some pass on what they read there.
function readMediaChannel(): boolean {
  return safeRead(STORAGE_KEYS.mediaChannel) === 'true'
}

function readCheckUpdates(): boolean {
  // Default ON: the updater check has run on every launch since v0.2.6. Only
  // an explicit 'false' opts out — this is the one outbound request that is
  // not a direct consequence of a user action, so it's the one worth gating.
  // On an AUR build the updater plugins are unregistered, so `check()` is a
  // no-op regardless of this setting — the toggle is simply inert there.
  return safeRead(STORAGE_KEYS.checkUpdates) !== 'false'
}

// Tier 2 chat-feature toggles — all default ON (flipped from opt-in after the
// experiment settled). Opt-outs survive: only an explicit 'false' counts, the
// same convention as every other default-on reader (junk → default). The old
// single sub/raid toggle was SPLIT into four individually togglable notice
// groups; each new key falls back to the legacy key while unset (a legacy
// 'false' keeps that user's notices off), and only when both keys are unset
// does the ON default apply.
function readChatNoticeGroup(key: StorageKey): boolean {
  const own = safeRead(key)
  if (own !== null) return own !== 'false'
  const legacy = safeRead(STORAGE_KEYS.legacyChatSubnotices)
  if (legacy !== null) return legacy !== 'false'
  return true
}
function readChatNoticesSub(): boolean {
  return readChatNoticeGroup(STORAGE_KEYS.chatNoticesSub)
}
function readChatNoticesGift(): boolean {
  return readChatNoticeGroup(STORAGE_KEYS.chatNoticesGift)
}
function readChatNoticesRaid(): boolean {
  return readChatNoticeGroup(STORAGE_KEYS.chatNoticesRaid)
}
function readChatNoticesAnnouncement(): boolean {
  return readChatNoticeGroup(STORAGE_KEYS.chatNoticesAnnouncement)
}
function readChatNoticesStreak(): boolean {
  return readChatNoticeGroup(STORAGE_KEYS.chatNoticesStreak)
}
function readChatRoomstate(): boolean {
  return safeRead(STORAGE_KEYS.chatRoomstate) !== 'false'
}
function readChatModeration(): boolean {
  return safeRead(STORAGE_KEYS.chatModeration) !== 'false'
}
function readChatBits(): boolean {
  return safeRead(STORAGE_KEYS.chatBits) !== 'false'
}
function readChatPinned(): boolean {
  // Unlike the Tier 2 toggles above (parse always, gate only rendering), this
  // one gates the FETCH itself: with it off, no pinned-message GQL query is
  // issued at all.
  return safeRead(STORAGE_KEYS.chatPinned) === 'true'
}

function readKickEnabled(): boolean {
  // Off means no request to Kick at all, so it takes an explicit opt-in.
  return safeRead(STORAGE_KEYS.kickEnabled) === 'true'
}

function readPlatformRings(): boolean {
  return safeRead(STORAGE_KEYS.platformRings) === 'true'
}

function readMvStatusBarHidden(): boolean {
  return safeRead(STORAGE_KEYS.mvStatusBarHidden) === 'true'
}

// Normalize a user-entered mute entry to a lowercase login, or null if it has
// no usable characters (empty / whitespace / punctuation). Mirrors the lenient
// cleaning used for the mention username so pasting "@Troll!" yields "troll".
function normalizeMutedName(raw: string): string | null {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 25)
  return cleaned.length >= 1 ? cleaned : null
}

function readMutedUsers(): string[] {
  // Client-side chat mute list. Matching is done on the STABLE `login` field
  // (never display-name — user-settable capitalization, the same trap
  // CLEARCHAT avoids — and never userId, which would need a network call the
  // read-only posture forbids). Cap keeps localStorage bounded.
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.chatMutedUsers)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: string[] = []
    const seen = new Set<string>()
    for (const item of parsed) {
      if (typeof item !== 'string') continue
      const n = normalizeMutedName(item)
      if (!n || seen.has(n)) continue
      seen.add(n)
      out.push(n)
      if (out.length >= MAX_MUTED_USERS) break
    }
    return out
  } catch {
    return []
  }
}

// The gradient and animated themes' opt-in extras. Both default to off; junk
// reads as off.
function readThemeFrame(): ThemeFrameSize {
  const v = safeRead(STORAGE_KEYS.themeFrame)
  return THEME_FRAME_SIZES.find((f) => f === v) ?? 'off'
}
function readMvFrames(): MvFrames {
  const v = safeRead(STORAGE_KEYS.mvFrames)
  return MV_FRAMES.find((f) => f === v) ?? 'gallery'
}
function readThemeFrameMotion(): boolean {
  return safeRead(STORAGE_KEYS.themeFrameMotion) !== 'false'
}
function readPercent(key: StorageKey): number | null {
  const v = safeRead(key)
  return v && /^\d{1,3}$/.test(v) ? Number(v) : null
}
function readFrameSpeed(): number {
  return clampFrameSpeed(readPercent(STORAGE_KEYS.themeFrameSpeed) ?? FRAME_SPEED_DEFAULT)
}
/** null: each theme's own. */
function readGlassOpacity(): number | null {
  const v = readPercent(STORAGE_KEYS.glassOpacity)
  return v === null ? null : clampGlassOpacity(v)
}
function readBarLines(): BarLines {
  const v = safeRead(STORAGE_KEYS.barLines)
  return BAR_LINES.find((l) => l === v) ?? 'off'
}
function readBarLinesMotion(): boolean {
  return safeRead(STORAGE_KEYS.barLinesMotion) !== 'false'
}

function readThemePresets(): ThemePresets {
  return parseThemePresets(safeRead(STORAGE_KEYS.themePresets))
}

function readSortMode(): SortMode {
  const v = safeRead(STORAGE_KEYS.favSortMode)
  return v === 'manual' ? 'manual' : 'auto'
}

function clampUiScale(n: number): number {
  if (!Number.isFinite(n)) return UI_SCALE_DEFAULT
  return Math.max(UI_SCALE_MIN, Math.min(UI_SCALE_MAX, Math.round(n / UI_SCALE_STEP) * UI_SCALE_STEP))
}

function readUiScale(): number {
  const v = safeRead(STORAGE_KEYS.uiScale)
  if (!v) return UI_SCALE_DEFAULT
  return clampUiScale(parseFloat(v))
}

class SettingsStore {
  theme: ThemeId = $state(readTheme())
  /**
   * Bumped on EVERY theme application, including re-applying the SAME id.
   * Svelte skips equal writes to `theme`, so saving edits to the ACTIVE
   * custom theme (same id, new values) changes no reactive id — yet effects
   * that re-read computed theme colours (chat name contrast) must re-run.
   * They key on this counter instead of the id.
   */
  themeRev: number = $state(0)
  chatVisible: boolean = $state(readChatVisible())
  chatTimestamps: boolean = $state(readChatTimestamps())
  mentionUsername: string = $state(readMentionUsername())
  volume: number = $state(readVolume())
  muted: boolean = $state(readMuted())
  /**
   * Last volume above 0 seen this session (in-memory, NOT persisted — no
   * storage key): "unmute" at volume 0 restores this instead of flipping a
   * flag that changes nothing audible. Falls back to half when the session
   * started at 0 and nothing louder was ever set.
   */
  private lastNonZeroVolume: number = 0.5
  sortMode: SortMode = $state(readSortMode())
  uiScale: number = $state(readUiScale())
  /**
   * The out-of-the-box scale for the RUNNING platform — what the Settings
   * reset button and resetUiScale() target. Starts at the cross-platform
   * default because the store is constructed at module load, before the
   * authoritative `target_os` round-trip resolves; notePlatformOs() moves
   * it to the platform value once known. Reactive so the Settings UI
   * follows it live.
   */
  uiScaleDefault: number = $state(UI_SCALE_DEFAULT)
  lowLatency: boolean = $state(readLowLatency())
  keepAwake: boolean = $state(readKeepAwake())
  mpvEngine: boolean = $state(readMpvEngine())
  mpvHwdec: MpvHwdec = $state(readMpvHwdec())
  closeToTray: boolean = $state(readCloseToTray())
  trayIcon: TrayIcon = $state(readTrayIcon())
  /** Whether the system's media controls name the channel. */
  mediaChannel: boolean = $state(readMediaChannel())
  checkUpdates: boolean = $state(readCheckUpdates())
  chatNoticesSub: boolean = $state(readChatNoticesSub())
  chatNoticesGift: boolean = $state(readChatNoticesGift())
  chatNoticesRaid: boolean = $state(readChatNoticesRaid())
  chatNoticesAnnouncement: boolean = $state(readChatNoticesAnnouncement())
  chatNoticesStreak: boolean = $state(readChatNoticesStreak())
  chatRoomstate: boolean = $state(readChatRoomstate())
  chatModeration: boolean = $state(readChatModeration())
  chatBits: boolean = $state(readChatBits())
  chatPinned: boolean = $state(readChatPinned())
  kickEnabled: boolean = $state(readKickEnabled())
  platformRings: boolean = $state(readPlatformRings())
  /** Languages the stream lists in Browse are narrowed to; empty = all. */
  browseLanguages: ContentLanguage[] = $state.raw(parseContentLanguages(safeRead(STORAGE_KEYS.browseLanguages)))
  mvStatusBarHidden: boolean = $state(readMvStatusBarHidden())
  // Client-side chat mute list (logins). Reactive so adding/removing an entry
  // re-renders messages already in the buffer — same "gate presentation, not
  // parsing" architecture as the Tier 2 toggles.
  mutedUsers: string[] = $state(readMutedUsers())
  themeFrame: ThemeFrameSize = $state(readThemeFrame())
  themeFrameMotion: boolean = $state(readThemeFrameMotion())
  mvFrames: MvFrames = $state(readMvFrames())
  /** A moving frame's speed, in percent of its own. */
  themeFrameSpeed: number = $state(readFrameSpeed())
  /** The glass bars' opacity in percent; null leaves it to the theme. */
  glassOpacity: number | null = $state(readGlassOpacity())
  barLines: BarLines = $state(readBarLines())
  barLinesMotion: boolean = $state(readBarLinesMotion())
  /** The extras' values per theme that has its own. While such a theme is on,
   *  changing them leaves both its preset and the shared values alone. */
  themePresets: ThemePresets = $state.raw(readThemePresets())
  private sharedLook: ThemeLook = this.look
  theaterMode: boolean = $state(false)

  constructor() {
    if (this.volume > 0) this.lastNonZeroVolume = this.volume
    safeRemove(STORAGE_KEYS.legacyTheater)
    // The floating window reads settings as well, but it is laid out in the
    // pixels of its window: scaled up, its controls would be below the edge.
    if (isPipWindow()) return
    this.applyTheme(this.theme)
    this.applyUiScale(this.uiScale)
    this.applyLook(this.themePreset ?? this.sharedLook)
  }

  /**
   * Apply a theme id: sets data-theme (built-ins match their compile-time CSS
   * block; a custom id matches none, so the `:root` defaults hold underneath),
   * the gradient/motion effect attributes (theme-fx.ts — set only for
   * gradient and animated built-ins) and — for a custom theme ONLY — writes
   * the 20 validated properties onto the document root as inline style.
   * Switching to any built-in removes every inline property again, so
   * built-in themes stay byte-identical.
   */
  private applyTheme(id: ThemeId): void {
    // Every application bumps the revision, even when the id (and with it
    // the reactive `theme` field) is unchanged — see themeRev.
    this.themeRev++
    if (typeof document === 'undefined') return
    document.documentElement.dataset.theme = id
    applyThemeFx(THEMES.find((t) => t.id === id))
    if (id.startsWith('custom-')) {
      const theme = getCustomTheme(id)
      if (theme) applyThemeProperties(theme.values)
      else clearThemeProperties()
    } else {
      clearThemeProperties()
    }
  }

  private applyExtras(): void {
    applyThemeExtras(this.themeFrame, this.barLines, this.barLinesMotion)
  }

  /** The extras' current values. */
  get look(): ThemeLook {
    return {
      frame: this.themeFrame,
      mvFrames: this.mvFrames,
      frameMotion: this.themeFrameMotion,
      frameSpeed: this.themeFrameSpeed,
      glass: this.glassOpacity,
      lines: this.barLines,
      linesMotion: this.barLinesMotion,
    }
  }

  private applyLook(look: ThemeLook): void {
    this.themeFrame = look.frame
    this.mvFrames = look.mvFrames
    this.themeFrameMotion = look.frameMotion
    this.themeFrameSpeed = look.frameSpeed
    this.glassOpacity = look.glass
    this.barLines = look.lines
    this.barLinesMotion = look.linesMotion
    this.applyExtras()
    this.applyGlass()
  }

  /** The bars' opacity on the page, against the current theme's own. */
  private applyGlass(): void {
    applyGlassOpacity(this.glassOpacity, glassOpacityOf(THEMES.find((t) => t.id === this.theme)))
  }

  /** Keep a change, unless the theme's preset is what it changed. */
  private keepLook(key: StorageKey, value: string | null): void {
    if (this.themePreset) return
    this.sharedLook = this.look
    if (value === null) safeRemove(key)
    else safeWrite(key, value)
  }

  /** The current theme's preset, if it has one. */
  get themePreset(): ThemeLook | undefined {
    return Object.hasOwn(this.themePresets, this.theme) ? this.themePresets[this.theme] : undefined
  }

  /** Whether the extras were changed since the theme's preset was saved. */
  get themePresetChanged(): boolean {
    const preset = this.themePreset
    return preset !== undefined && !sameLook(preset, this.look)
  }

  saveThemePreset(): void {
    if (THEMES.find((t) => t.id === this.theme)?.frameArt === undefined) return
    this.storePresets({ ...this.themePresets, [this.theme]: this.look })
  }

  restoreThemePreset(): void {
    if (this.themePreset) this.applyLook(this.themePreset)
  }

  /** Drop the theme's preset and go back to the shared values. */
  removeThemePreset(): void {
    if (!this.themePreset) return
    const rest: Record<string, ThemeLook> = { ...this.themePresets }
    delete rest[this.theme]
    this.storePresets(rest)
    this.applyLook(this.sharedLook)
  }

  private storePresets(presets: ThemePresets): void {
    this.themePresets = presets
    if (Object.keys(presets).length === 0) safeRemove(STORAGE_KEYS.themePresets)
    else safeWrite(STORAGE_KEYS.themePresets, JSON.stringify(presets))
  }

  setThemeFrame(v: ThemeFrameSize): void {
    this.themeFrame = v
    this.keepLook(STORAGE_KEYS.themeFrame, v)
    this.applyExtras()
  }

  setMvFrames(v: MvFrames): void {
    this.mvFrames = v
    this.keepLook(STORAGE_KEYS.mvFrames, v)
  }

  toggleThemeFrameMotion(): void {
    this.themeFrameMotion = !this.themeFrameMotion
    this.keepLook(STORAGE_KEYS.themeFrameMotion, this.themeFrameMotion ? 'true' : 'false')
  }

  setThemeFrameSpeed(percent: number): void {
    if (!Number.isFinite(percent)) return
    this.themeFrameSpeed = clampFrameSpeed(percent)
    this.keepLook(STORAGE_KEYS.themeFrameSpeed, String(this.themeFrameSpeed))
  }

  setGlassOpacity(percent: number): void {
    if (!Number.isFinite(percent)) return
    this.glassOpacity = clampGlassOpacity(percent)
    this.keepLook(STORAGE_KEYS.glassOpacity, String(this.glassOpacity))
    this.applyGlass()
  }

  /** Hand the bars' opacity back to the theme. */
  resetGlassOpacity(): void {
    this.glassOpacity = null
    this.keepLook(STORAGE_KEYS.glassOpacity, null)
    this.applyGlass()
  }

  /** The bars' opacity on screen, in percent. */
  get shownGlassOpacity(): number {
    return this.glassOpacity ?? glassOpacityOf(THEMES.find((t) => t.id === this.theme))
  }

  setBarLines(v: BarLines): void {
    this.barLines = v
    this.keepLook(STORAGE_KEYS.barLines, v)
    this.applyExtras()
  }

  toggleBarLinesMotion(): void {
    this.barLinesMotion = !this.barLinesMotion
    this.keepLook(STORAGE_KEYS.barLinesMotion, this.barLinesMotion ? 'true' : 'false')
    this.applyExtras()
  }

  /** The backdrop motion on screen; undefined unless an animated theme shows. */
  get themeMotion(): ThemeMotion | undefined {
    return appliedMotion()
  }

  /** The motion whose video frame the theme on screen wears, if it has one. */
  get themeFrameArt(): ThemeMotion | undefined {
    return appliedFrameArt()
  }

  /** Re-apply the current theme (used after a live-preview editor closes). */
  reapplyTheme(): void {
    this.applyTheme(this.theme)
  }

  private applyUiScale(v: number): void {
    if (typeof document !== 'undefined') {
      document.documentElement.style.zoom = String(v)
    }
  }

  setTheme(id: ThemeId): void {
    const switched = id !== this.theme
    this.theme = id
    safeWrite(STORAGE_KEYS.theme, id)
    this.applyTheme(id)
    // Picking the theme that is on keeps what was changed in its preset.
    if (switched) this.applyLook(this.themePreset ?? this.sharedLook)
  }

  setChatVisible(v: boolean): void {
    this.chatVisible = v
    safeWrite(STORAGE_KEYS.chatVisible, v ? 'true' : 'false')
  }

  toggleChatVisible(): void {
    this.setChatVisible(!this.chatVisible)
  }

  setChatTimestamps(v: boolean): void {
    this.chatTimestamps = v
    safeWrite(STORAGE_KEYS.chatTimestamps, v ? 'true' : 'false')
  }

  toggleChatTimestamps(): void {
    this.setChatTimestamps(!this.chatTimestamps)
  }

  setMentionUsername(v: string): void {
    const cleaned = v
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 25)
    if (cleaned === this.mentionUsername) return
    this.mentionUsername = cleaned
    safeWrite(STORAGE_KEYS.mentionUsername, cleaned)
  }

  setVolume(v: number): void {
    const clamped = Math.max(0, Math.min(1, v))
    this.volume = clamped
    if (clamped > 0) this.lastNonZeroVolume = clamped
    safeWrite(STORAGE_KEYS.volume, String(clamped))
    if (clamped > 0 && this.muted) {
      this.muted = false
      safeWrite(STORAGE_KEYS.muted, 'false')
    }
  }

  /** The volume an "unmute" at volume 0 should restore to (see the field). */
  restoreVolume(): number {
    return this.lastNonZeroVolume > 0 ? this.lastNonZeroVolume : 0.5
  }

  setMuted(m: boolean): void {
    this.muted = m
    safeWrite(STORAGE_KEYS.muted, m ? 'true' : 'false')
  }

  toggleMuted(): void {
    this.setMuted(!this.muted)
  }

  setLowLatency(v: boolean): void {
    this.lowLatency = v
    safeWrite(STORAGE_KEYS.lowLatency, v ? 'true' : 'false')
  }

  toggleLowLatency(): void {
    this.setLowLatency(!this.lowLatency)
  }

  toggleKeepAwake(): void {
    this.keepAwake = !this.keepAwake
    safeWrite(STORAGE_KEYS.keepAwake, this.keepAwake ? 'true' : 'false')
  }

  setMpvEngine(v: boolean): void {
    this.mpvEngine = v
    safeWrite(STORAGE_KEYS.mpvEngine, v ? 'true' : 'false')
  }

  toggleMpvEngine(): void {
    this.setMpvEngine(!this.mpvEngine)
  }

  setMpvHwdec(v: MpvHwdec): void {
    this.mpvHwdec = v
    safeWrite(STORAGE_KEYS.mpvHwdec, v)
  }

  setCloseToTray(v: boolean): void {
    this.closeToTray = v
    safeWrite(STORAGE_KEYS.closeToTray, v ? 'true' : 'false')
  }

  toggleCloseToTray(): void {
    this.setCloseToTray(!this.closeToTray)
  }

  setTrayIcon(v: TrayIcon): void {
    this.trayIcon = v
    safeWrite(STORAGE_KEYS.trayIcon, v)
  }

  toggleMediaChannel(): void {
    this.mediaChannel = !this.mediaChannel
    safeWrite(STORAGE_KEYS.mediaChannel, this.mediaChannel ? 'true' : 'false')
  }

  setCheckUpdates(v: boolean): void {
    this.checkUpdates = v
    safeWrite(STORAGE_KEYS.checkUpdates, v ? 'true' : 'false')
  }

  toggleCheckUpdates(): void {
    this.setCheckUpdates(!this.checkUpdates)
  }

  setChatNoticesSub(v: boolean): void {
    this.chatNoticesSub = v
    safeWrite(STORAGE_KEYS.chatNoticesSub, v ? 'true' : 'false')
  }

  toggleChatNoticesSub(): void {
    this.setChatNoticesSub(!this.chatNoticesSub)
  }

  setChatNoticesGift(v: boolean): void {
    this.chatNoticesGift = v
    safeWrite(STORAGE_KEYS.chatNoticesGift, v ? 'true' : 'false')
  }

  toggleChatNoticesGift(): void {
    this.setChatNoticesGift(!this.chatNoticesGift)
  }

  setChatNoticesRaid(v: boolean): void {
    this.chatNoticesRaid = v
    safeWrite(STORAGE_KEYS.chatNoticesRaid, v ? 'true' : 'false')
  }

  toggleChatNoticesRaid(): void {
    this.setChatNoticesRaid(!this.chatNoticesRaid)
  }

  setChatNoticesAnnouncement(v: boolean): void {
    this.chatNoticesAnnouncement = v
    safeWrite(STORAGE_KEYS.chatNoticesAnnouncement, v ? 'true' : 'false')
  }

  toggleChatNoticesAnnouncement(): void {
    this.setChatNoticesAnnouncement(!this.chatNoticesAnnouncement)
  }

  setChatNoticesStreak(v: boolean): void {
    this.chatNoticesStreak = v
    safeWrite(STORAGE_KEYS.chatNoticesStreak, v ? 'true' : 'false')
  }

  toggleChatNoticesStreak(): void {
    this.setChatNoticesStreak(!this.chatNoticesStreak)
  }

  setChatRoomstate(v: boolean): void {
    this.chatRoomstate = v
    safeWrite(STORAGE_KEYS.chatRoomstate, v ? 'true' : 'false')
  }

  toggleChatRoomstate(): void {
    this.setChatRoomstate(!this.chatRoomstate)
  }

  setChatModeration(v: boolean): void {
    this.chatModeration = v
    safeWrite(STORAGE_KEYS.chatModeration, v ? 'true' : 'false')
  }

  toggleChatModeration(): void {
    this.setChatModeration(!this.chatModeration)
  }

  setChatBits(v: boolean): void {
    this.chatBits = v
    safeWrite(STORAGE_KEYS.chatBits, v ? 'true' : 'false')
  }

  toggleChatBits(): void {
    this.setChatBits(!this.chatBits)
  }

  setChatPinned(v: boolean): void {
    this.chatPinned = v
    safeWrite(STORAGE_KEYS.chatPinned, v ? 'true' : 'false')
  }

  toggleChatPinned(): void {
    this.setChatPinned(!this.chatPinned)
  }

  setKickEnabled(v: boolean): void {
    this.kickEnabled = v
    safeWrite(STORAGE_KEYS.kickEnabled, v ? 'true' : 'false')
  }

  toggleKickEnabled(): void {
    this.setKickEnabled(!this.kickEnabled)
  }

  setPlatformRings(v: boolean): void {
    this.platformRings = v
    safeWrite(STORAGE_KEYS.platformRings, v ? 'true' : 'false')
  }

  togglePlatformRings(): void {
    this.setPlatformRings(!this.platformRings)
  }

  setBrowseLanguages(v: ContentLanguage[]): void {
    this.browseLanguages = v
    safeWrite(STORAGE_KEYS.browseLanguages, JSON.stringify(v))
  }

  setMvStatusBarHidden(v: boolean): void {
    this.mvStatusBarHidden = v
    safeWrite(STORAGE_KEYS.mvStatusBarHidden, v ? 'true' : 'false')
  }

  toggleMvStatusBarHidden(): void {
    this.setMvStatusBarHidden(!this.mvStatusBarHidden)
  }

  // ---- Chat mute list -----------------------------------------------------
  // Add a login to the mute list. Returns the normalized login actually added
  // (null if the input was empty/whitespace or already present). A login past
  // the cap is rejected with the list unchanged so the caller can surface it.
  addMutedUser(raw: string): string | null {
    const n = normalizeMutedName(raw)
    if (!n) return null
    if (this.mutedUsers.includes(n)) return null
    if (this.mutedUsers.length >= MAX_MUTED_USERS) return null
    this.mutedUsers = [...this.mutedUsers, n]
    safeWrite(STORAGE_KEYS.chatMutedUsers, JSON.stringify(this.mutedUsers))
    return n
  }

  removeMutedUser(raw: string): void {
    const n = normalizeMutedName(raw)
    if (!n) return
    if (!this.mutedUsers.includes(n)) return
    this.mutedUsers = this.mutedUsers.filter((u) => u !== n)
    safeWrite(STORAGE_KEYS.chatMutedUsers, JSON.stringify(this.mutedUsers))
  }

  // True if `login` is in the mute list. `login` is the PRIVMSG sender's login
  // (lowercased IRC nick) — the stable identity. An empty/null login (e.g. an
  // anon USERNOTICE) never matches, so it is shown (safe fallback: we cannot
  // identify it to hide it).
  isMuted(login: string | null | undefined): boolean {
    if (!login) return false
    const n = normalizeMutedName(login)
    if (!n) return false
    return this.mutedUsers.includes(n)
  }

  setSortMode(m: SortMode): void {
    this.sortMode = m
    safeWrite(STORAGE_KEYS.favSortMode, m)
  }

  toggleSortMode(): void {
    this.setSortMode(this.sortMode === 'auto' ? 'manual' : 'auto')
  }

  setTheaterMode(v: boolean): void {
    this.theaterMode = v
  }

  setUiScale(v: number): void {
    const clamped = clampUiScale(v)
    if (clamped === this.uiScale) return
    this.uiScale = clamped
    safeWrite(STORAGE_KEYS.uiScale, String(clamped))
    this.applyUiScale(clamped)
  }

  /**
   * Record the authoritative platform (the Rust `target_os` string, fed by
   * App.svelte once its round-trip resolves). Windows is the one platform
   * whose out-of-the-box UI scale differs (1× — see
   * UI_SCALE_DEFAULT_WINDOWS): users with NO saved scale adopt it here, and
   * the adoption is PERSISTED so every later launch constructs the store at
   * 1× synchronously. Without that write, each Windows launch would paint
   * its first frame at the cross-platform 1.25× (the constructor applies
   * the zoom long before this call can) and visibly snap. A saved scale —
   * deliberate or a prior adoption — is never overridden.
   */
  notePlatformOs(os: string): void {
    this.uiScaleDefault = os === 'windows' ? UI_SCALE_DEFAULT_WINDOWS : UI_SCALE_DEFAULT
    if (os === 'windows' && safeRead(STORAGE_KEYS.uiScale) === null) {
      this.setUiScale(this.uiScaleDefault)
    }
  }

  resetUiScale(): void {
    this.setUiScale(this.uiScaleDefault)
  }

  toggleTheaterMode(): void {
    this.setTheaterMode(!this.theaterMode)
  }

  getQualityFor(channel: string): string | null {
    const key: StorageKeyArg = `${STORAGE_KEYS.qualityPrefix}${channel.toLowerCase()}`
    const v = safeRead(key)
    return v
  }

  setQualityFor(channel: string, quality: string): void {
    const key: StorageKeyArg = `${STORAGE_KEYS.qualityPrefix}${channel.toLowerCase()}`
    safeWrite(key, quality)
  }
}

export const settings = new SettingsStore()
