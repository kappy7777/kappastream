// How a channel's platform shows: a label in the status bars and, unless turned
// off, a coloured ring around its avatar (`data-platform`, styled in app.css).
// Both only while Kick is on; with a single platform there is nothing to tell
// apart.

import { platformOf, type Platform } from './channel-name'
import { settings } from './settings.svelte.ts'

export const PLATFORM_NAMES: Record<Platform, string> = { twitch: 'Twitch', kick: 'Kick' }

/** The platform to label a channel with; undefined leaves the label out. */
export function platformTag(channel: string): Platform | undefined {
  return settings.kickEnabled ? platformOf(channel) : undefined
}

/** Value for an avatar's `data-platform`; undefined leaves the ring off. */
export function platformRing(channel: string): Platform | undefined {
  return settings.platformRings ? platformTag(channel) : undefined
}
