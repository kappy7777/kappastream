/*
 * Addresses of pictures and video outside the app. The page cannot load them
 * itself: its content policy names no outside host. The app fetches them
 * (src-tauri/src/net) and serves them under two schemes of its own.
 */

import { convertFileSrc, invoke } from '@tauri-apps/api/core'

function through(scheme: 'ksimg' | 'ksvod', url: string): string {
  if (!url.startsWith('https://')) return url
  return schemeBase(scheme) + url.slice('https://'.length)
}

/** WebView2 spells custom schemes differently; Tauri knows which form this
 *  webview needs. */
export function schemeBase(scheme: 'ksimg' | 'ksvod'): string {
  try {
    return convertFileSrc('', scheme)
  } catch {
    return `${scheme}://localhost/` // outside Tauri
  }
}

/** For `<img>` and CSS. Addresses inside the app stay as they are. */
export function picture(url: string | null | undefined): string {
  return url ? through('ksimg', url) : ''
}

/** A picture as a data: address, for whoever cannot ask the app for it. */
export async function pictureData(url: string): Promise<string> {
  const response = await fetch(picture(url))
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const blob = await response.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('unreadable picture'))
    reader.readAsDataURL(blob)
  })
}

/** For what the page reads with a request: playlists, segments, storyboards. */
export function stream(url: string): string {
  return through('ksvod', url)
}

/** For a `<video>` that plays a file. */
export function videoFile(url: string): Promise<string> {
  return invoke<string>('video_source', { url })
}
