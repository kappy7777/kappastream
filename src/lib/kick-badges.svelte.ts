/*
 * Kick's drawings of its standard chat badges (moderator, VIP, gift tiers, …).
 *
 * A message names these only by their kind, and no Kick route has the pictures.
 * The host finds them in the code of Kick's website (net/kick_badges.rs); this
 * module keeps them in localStorage and has the host look again once a week.
 * That is one page while the files they came from are still the current ones.
 *
 * Opening a Kick chat asks for them, so nobody else loads them. Without
 * drawings the badges are left out, and appear in the messages already there
 * as soon as the drawings arrive.
 */

import { fetchKickBadgeArt } from './kick'
import { STORAGE_KEYS } from './storage-keys'

const CACHE_VERSION = 1
export const KICK_BADGE_CHECK_MS = 7 * 24 * 60 * 60 * 1000
export const KICK_BADGE_RETRY_MS = 60 * 60 * 1000

interface Cache {
  v: number
  /** When to look again. */
  next: number
  /** The code files the drawings came from. */
  files: string[]
  /** Badge kind → SVG. */
  drawings: Record<string, string>
}

const EMPTY: Cache = { v: CACHE_VERSION, next: 0, files: [], drawings: {} }

function isCache(c: unknown): c is Cache {
  if (!c || typeof c !== 'object') return false
  const { v, next, files, drawings } = c as Partial<Cache>
  return (
    v === CACHE_VERSION &&
    typeof next === 'number' &&
    Array.isArray(files) &&
    files.every((file) => typeof file === 'string') &&
    !!drawings &&
    typeof drawings === 'object' &&
    Object.values(drawings).every((svg) => typeof svg === 'string')
  )
}

function read(): Cache {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.kickBadgeCache) ?? 'null')
    return isCache(parsed) ? parsed : EMPTY
  } catch {
    return EMPTY
  }
}

/** An SVG shown as a picture runs no script and loads nothing. */
function addresses(drawings: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(drawings).map(([kind, svg]) => [kind, 'data:image/svg+xml,' + encodeURIComponent(svg)]))
}

let cache = read()
let pictures = $state.raw(addresses(cache.drawings))
let running = false

/** The picture for a badge's `art` (see BadgeInfo), once there is one. */
export function kickBadgePicture(art: string | undefined): string | null {
  return (art && pictures.get(art)) || null
}

function keep(next: Cache): void {
  cache = next
  try {
    localStorage.setItem(STORAGE_KEYS.kickBadgeCache, JSON.stringify(next))
  } catch {
    // Full or blocked: they last until the app is closed.
  }
}

/** Get the drawings if there are none yet or the last look is a week ago. */
export async function refreshKickBadges(): Promise<void> {
  const wait = cache.next - Date.now()
  // A clock that was set back must not put the next look off for years.
  if (running || (wait > 0 && wait <= KICK_BADGE_CHECK_MS)) return
  running = true
  try {
    const found = await fetchKickBadgeArt(cache.files)
    const next = Date.now() + KICK_BADGE_CHECK_MS
    if (found) {
      // What Kick's site no longer has, an older message may still name.
      const drawings = { ...cache.drawings, ...found.drawings }
      pictures = addresses(drawings)
      keep({ v: CACHE_VERSION, next, files: found.files, drawings })
    } else {
      keep({ ...cache, next })
    }
  } catch (err) {
    console.warn('[kick] badge drawings not loaded', err)
    keep({ ...cache, next: Date.now() + KICK_BADGE_RETRY_MS })
  } finally {
    running = false
  }
}

/** For tests: start over from what is stored. */
export function resetKickBadges(): void {
  cache = read()
  pictures = addresses(cache.drawings)
  running = false
}
