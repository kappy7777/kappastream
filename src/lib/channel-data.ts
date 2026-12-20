/*
 * Channel data for either platform. Views import from here; the channel,
 * video or clip key decides who answers (see channel-name.ts). Twitch-only
 * features (collaboration rosters, global badges) stay in gql.ts.
 */

import { platformOf, type Platform } from './channel-name'
import * as gql from './gql'
import * as kick from './kick'
import { settings } from './settings.svelte.ts'

export async function fetchChannelStatuses(channels: string[], signal?: AbortSignal): Promise<gql.ChannelStatus[]> {
  const onKick = channels.filter((c) => platformOf(c) === 'kick')
  if (onKick.length === 0) return gql.fetchChannelStatuses(channels, signal)
  if (onKick.length === channels.length) return kick.fetchKickStatuses(channels, signal)
  const onTwitch = channels.filter((c) => platformOf(c) === 'twitch')
  const [a, b] = await Promise.all([gql.fetchChannelStatuses(onTwitch, signal), kick.fetchKickStatuses(onKick, signal)])
  return [...a, ...b]
}

export function fetchChannelInfo(channel: string, signal?: AbortSignal): Promise<gql.ChannelInfo | null> {
  return platformOf(channel) === 'kick'
    ? kick.fetchKickChannelInfo(channel, signal)
    : gql.fetchChannelInfo(channel, signal)
}

export function fetchChannelVideos(
  channel: string,
  type: gql.VideoBroadcastType,
  signal?: AbortSignal,
): Promise<gql.ChannelVideo[]> {
  if (platformOf(channel) !== 'kick') return gql.fetchChannelVideos(channel, type, signal)
  // Kick has no highlights.
  return type === 'ARCHIVE' ? kick.fetchKickVideos(channel, signal) : Promise.resolve([])
}

export function fetchChannelClips(
  channel: string,
  period: gql.ClipsPeriod,
  signal?: AbortSignal,
): Promise<gql.ChannelClip[]> {
  return platformOf(channel) === 'kick'
    ? kick.fetchKickClips(channel, period, signal)
    : gql.fetchChannelClips(channel, period, signal)
}

export function fetchClipInfo(clip: string, signal?: AbortSignal): Promise<gql.ChannelClip | null> {
  return platformOf(clip) === 'kick' ? kick.fetchKickClip(clip, signal) : gql.fetchClipInfo(clip, signal)
}

export function fetchChannelBadges(channel: string): Promise<Record<string, Record<string, string>> | null> {
  return platformOf(channel) === 'kick' ? kick.fetchKickBadges(channel) : gql.fetchChannelBadges(channel)
}

/** Chapters, muted parts and seek previews. Kick publishes none of them. */
export function fetchVideoExtras(videoId: string, signal?: AbortSignal): Promise<gql.VideoExtras> {
  return platformOf(videoId) === 'kick'
    ? Promise.resolve({ chapters: [], mutedSpans: [], seekPreviewsUrl: null })
    : gql.fetchVideoExtras(videoId, signal)
}

export function fetchPinnedChatMessages(channel: string, channelId: string): Promise<gql.PinnedChatMessageData[]> {
  return platformOf(channel) === 'kick' ? kick.fetchKickPin(channel) : gql.fetchPinnedChatMessages(channelId)
}

const STREAMS_LIMIT = 100

export async function fetchTopStreams(platform: Platform): Promise<gql.BrowseStream[]> {
  return platform === 'kick' ? kick.fetchKickStreams(30) : (await gql.fetchTopStreams()).streams
}

export async function fetchTopCategories(platform: Platform): Promise<gql.BrowseCategory[]> {
  return platform === 'kick' ? kick.fetchKickCategories() : (await gql.fetchTopCategories()).categories
}

export async function fetchCategoryStreams(
  platform: Platform,
  category: gql.BrowseCategory,
): Promise<gql.BrowseStream[]> {
  return platform === 'kick'
    ? kick.fetchKickStreams(STREAMS_LIMIT, category.id)
    : (await gql.fetchGameStreams(category.name)).streams
}

// Kick answers shorter queries with an error.
const KICK_SEARCH_MIN = 3
const KICK_SEARCH_MAX = 8

export interface ChannelSearch {
  results: gql.SearchChannelResult[]
  /** Platforms that did not answer; the others' results still stand. */
  failed: Platform[]
}

/** Channel search on every platform in use; Twitch first. */
export async function searchAllChannels(query: string, signal?: AbortSignal): Promise<ChannelSearch> {
  if (!settings.kickEnabled || query.length < KICK_SEARCH_MIN) {
    return { results: await gql.searchChannels(query, signal), failed: [] }
  }
  const [twitch, onKick] = await Promise.allSettled([
    gql.searchChannels(query, signal),
    kick.searchKickChannels(query, signal),
  ])
  if (twitch.status === 'rejected' && onKick.status === 'rejected') throw twitch.reason
  const out: ChannelSearch = { results: [], failed: [] }
  if (twitch.status === 'fulfilled') out.results.push(...twitch.value)
  else out.failed.push('twitch')
  if (onKick.status === 'fulfilled') out.results.push(...onKick.value.slice(0, KICK_SEARCH_MAX))
  else out.failed.push('kick')
  return out
}
