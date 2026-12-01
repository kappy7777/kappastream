// What this window plays, reported to the sleep inhibitor (keep_awake.rs).
// The inhibitor follows the setting; this only says whether anything plays.

import { invoke, isTauri } from '@tauri-apps/api/core'
import type { VideoBackend, VideoBackendEvent } from './video-backend'

/** Rides out a stall or a stream change instead of letting go in between. */
export const RELEASE_DELAY_MS = 5_000

// `paused` alone would count a player that never starts, as play() does on an
// empty element, and one that failed.
const PROGRESS: readonly VideoBackendEvent[] = ['playing', 'timeupdate']
const STOP: readonly VideoBackendEvent[] = ['pause', 'ended', 'error', 'emptied']

const playing = new Set<symbol>()
let reported = false
let release: ReturnType<typeof setTimeout> | null = null

function report(value: boolean): void {
  reported = value
  if (isTauri()) void invoke('note_playing', { playing: value }).catch(() => {})
}

function sync(): void {
  if (playing.size > 0) {
    if (release) clearTimeout(release)
    release = null
    if (!reported) report(true)
  } else if (reported && !release) {
    release = setTimeout(() => {
      release = null
      report(false)
    }, RELEASE_DELAY_MS)
  }
}

/** Follow one player until the returned function is called. */
export function trackPlayback(backend: VideoBackend): () => void {
  const key = Symbol()
  const progress = (): void => {
    if (backend.paused) return
    playing.add(key)
    sync()
  }
  const stop = (): void => {
    playing.delete(key)
    sync()
  }
  const unsubs = [...PROGRESS.map((e) => backend.on(e, progress)), ...STOP.map((e) => backend.on(e, stop))]
  return () => {
    for (const un of unsubs) un()
    stop()
  }
}
