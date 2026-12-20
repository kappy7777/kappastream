// Canonical channel-name validation. A tiny pure module (no store, no
// localStorage) so pure-logic modules like merged-chat.ts can validate
// user-typed channel names without importing the favorites store.
//
// One string names a channel everywhere in the app. A Twitch channel is its
// bare login, as it always was in stored favorites; a Kick channel is
// `kick:<slug>`. Twitch logins cannot hold a colon, so the two never collide.

export type Platform = 'twitch' | 'kick'

/** A Twitch login. */
const CHANNEL_NAME_RE = /^[a-z0-9_]{1,25}$/
// Kick writes `-` for the `_` of a username; older channels kept the `_`.
const KICK_SLUG_RE = /^[a-z0-9_-]{1,40}$/
const KICK_PREFIX = 'kick:'

export function normalizeChannelName(raw: string): string {
  return raw.trim().replace(/^#/, '').toLowerCase()
}

export function isValidChannelName(name: string): boolean {
  return CHANNEL_NAME_RE.test(name) || kickSlug(name) !== null
}

/** The platform of a channel, VOD or clip key. */
export function platformOf(key: string): Platform {
  return key.startsWith(KICK_PREFIX) ? 'kick' : 'twitch'
}

export function kickKey(slug: string): string {
  return KICK_PREFIX + slug.toLowerCase()
}

/** The key of a channel whose name was typed for this platform. */
export function typedChannel(raw: string, platform: Platform): string {
  const name = normalizeChannelName(raw)
  if (platform === 'twitch' || platformOf(name) === 'kick') return name
  // Kick usernames are typed with the `_` their slug replaces.
  return kickKey(name.replace(/_/g, '-'))
}

/** The slug of a Kick channel key; null for a Twitch channel or junk. */
export function kickSlug(key: string): string | null {
  if (!key.startsWith(KICK_PREFIX)) return null
  const slug = key.slice(KICK_PREFIX.length)
  return KICK_SLUG_RE.test(slug) ? slug : null
}

/** The name to show for a channel key. */
export function channelLabel(key: string): string {
  return key.startsWith(KICK_PREFIX) ? key.slice(KICK_PREFIX.length) : key
}

/** The channel's page on its own site. */
export function channelPageUrl(key: string): string {
  const slug = kickSlug(key)
  return slug === null ? `https://twitch.tv/${key}` : `https://kick.com/${slug}`
}
