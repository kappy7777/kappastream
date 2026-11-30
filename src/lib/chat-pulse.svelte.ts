// What the chat is doing, for the video frame of the animated themes
// (ThemeFrame.svelte): how fast messages arrive and when a raid lands. Every
// ChatSession reports here; nothing is stored beyond one counter per channel.

import { SvelteMap } from 'svelte/reactivity'

// Plain on purpose: a reactive write per chat message would re-run whatever
// reads it hundreds of times a minute. The frame samples the total instead.
const totals = new Map<string, number>()
const raids = new SvelteMap<string, number>()

export function noteChatMessage(channel: string): void {
  totals.set(channel, (totals.get(channel) ?? 0) + 1)
}

/** Messages seen for a channel since the app started. */
export function chatMessageTotal(channel: string): number {
  return totals.get(channel) ?? 0
}

export function noteChatRaid(channel: string): void {
  raids.set(channel, (raids.get(channel) ?? 0) + 1)
}

/** Raids seen for a channel since the app started (reactive). */
export function chatRaidCount(channel: string): number {
  return raids.get(channel) ?? 0
}

/**
 * The frame's playback rate for a chat speed: a quiet chat lets it idle
 * slightly below its own pace, a fast one speeds it up, and it levels off so
 * the busiest chats do not turn it into a strobe.
 */
export function frameRateFor(messagesPerSecond: number): number {
  if (!(messagesPerSecond > 0)) return 0.85
  return Math.min(2.2, 0.85 + 0.45 * Math.log2(1 + messagesPerSecond))
}
