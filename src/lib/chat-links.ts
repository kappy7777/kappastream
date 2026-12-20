// Site-link handling shared by the chat renderer and the pinned-message
// banner. Remote text (chat messages, pinned messages) can contain arbitrary
// URLs; only twitch.tv URLs, and kick.com ones while Kick is on, are ever made
// interactive. The open_url_robust Rust validator accepts exactly those:
// HTTPS, one of the two hosts or a subdomain, no credentials, no port. No
// second opener may be added. javascript: and data: links are impossible to
// produce, since only an https URL on one of those hosts ever linkifies;
// everything else stays plain text.
//
// Clip links are special-cased: parseClipUrl recognizes each site's two clip
// URL shapes so a caller that can play clips in-app (the single-stream
// view) can hand the slug to its player instead of opening a browser.

import { kickKey, kickSlug } from './channel-name'
import { isValidClipSlug } from './gql'

export interface TextLinkChunk {
  text: string
  /** Non-null only for https://(*.)twitch.tv and https://(*.)kick.com URLs. */
  url: string | null
}

// Mirrors the Rust open_url_robust validator: HTTPS, twitch.tv or a
// *.twitch.tv subdomain, no credentials, no port, no backslash tricks.
function matchSiteLink(token: string, kick: boolean): string | null {
  if (!/^https:\/\/[^\s@]*(?:twitch\.tv|kick\.com)\//i.test(token)) return null
  if (/[@\\]/.test(token)) return null
  if (/^https:\/\/[a-z0-9.-]+:\d+/i.test(token)) return null
  try {
    const u = new URL(token)
    const host = u.hostname.toLowerCase()
    const allowed =
      host === 'twitch.tv' ||
      host.endsWith('.twitch.tv') ||
      (kick && (host === 'kick.com' || host.endsWith('.kick.com')))
    return allowed ? u.href : null
  } catch {
    return null
  }
}

/** Split a text run into plain chunks and openable link chunks. */
export function splitSiteLinks(text: string, kick = false): TextLinkChunk[] {
  const out: TextLinkChunk[] = []
  let rest = text
  for (;;) {
    const m = /(https?:\/\/[^\s]+)/.exec(rest)
    if (!m || m.index === undefined) break
    if (m.index > 0) out.push({ text: rest.slice(0, m.index), url: null })
    // Sentence punctuation after a URL is not part of it — keep it out of the
    // href (and out of the link label).
    const raw = m[0]
    const trimmed = raw.replace(/[.,;:!?)\]'">]+$/, '')
    const url = trimmed ? matchSiteLink(trimmed, kick) : null
    if (trimmed) out.push({ text: trimmed, url })
    const trail = raw.slice(trimmed.length)
    if (trail) out.push({ text: trail, url: null })
    rest = rest.slice(m.index + raw.length)
  }
  if (rest.length > 0) out.push({ text: rest, url: null })
  return out
}

// decodeURIComponent throws URIError on malformed percent sequences
// ("%zz"), and the WHATWG URL parser deliberately keeps such sequences
// verbatim in the pathname — so a path segment with one must be REJECTED,
// not thrown out of this synchronous click path (the click would silently
// do nothing).
function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

/**
 * The clip slug for a Twitch clip URL, or null for anything else. Both
 * canonical shapes are recognized:
 *   https://clips.twitch.tv/<slug>
 *   https://(www|m).twitch.tv/<channel>/clip/<slug>
 * The slug is validated (isValidClipSlug) so a malformed path can never reach
 * the player or the resolve_clip command.
 */
export function parseTwitchClipUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase()
  if (host !== 'twitch.tv' && !host.endsWith('.twitch.tv')) return null
  const segments = u.pathname.split('/').filter(Boolean)
  // clips.twitch.tv/<slug>
  if (host === 'clips.twitch.tv') {
    const slug = safeDecode(segments[0] ?? '')
    return slug !== null && isValidClipSlug(slug) ? slug : null
  }
  // twitch.tv/<channel>/clip/<slug>
  if (segments.length === 3 && segments[1] === 'clip') {
    const channel = safeDecode(segments[0])
    const slug = safeDecode(segments[2])
    if (channel === null || !/^[a-zA-Z0-9_]{1,25}$/.test(channel)) return null
    return slug !== null && isValidClipSlug(slug) ? slug : null
  }
  return null
}

/**
 * The clip key (`kick:<channel>/<clip>`) for a Kick clip URL, or null:
 *   https://kick.com/<channel>/clips/<clip>
 *   https://kick.com/<channel>?clip=<clip>
 */
function parseKickClipUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.hostname !== 'kick.com' && u.hostname !== 'www.kick.com') return null
  const segments = u.pathname.split('/').filter(Boolean)
  let clip: string | null = null
  if (segments.length === 1) clip = u.searchParams.get('clip')
  else if (segments.length === 3 && segments[1] === 'clips') clip = segments[2]
  const channel = kickKey(segments[0] ?? '')
  if (kickSlug(channel) === null || !/^clip_[A-Za-z0-9]{1,40}$/.test(clip ?? '')) return null
  return `${channel}/${clip}`
}

/** What the player needs to play a clip link; null for any other link. */
export function parseClipUrl(url: string): string | null {
  return parseTwitchClipUrl(url) ?? parseKickClipUrl(url)
}
