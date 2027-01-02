/*
 * Channel data for either platform. Views import from here; the channel,
 * video or clip key decides who answers (see channel-name.ts). Twitch-only
 * features (collaboration rosters, global badges) stay in gql.ts.
 */

import { platformOf, type Platform } from './channel-name'
import type { ContentLanguage } from './content-languages'
import * as gql from './gql'
import * as kick from './kick'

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

/** No languages means every language, here and for a category's streams. */
export async function fetchTopStreams(
  platform: Platform,
  languages: ContentLanguage[] = [],
): Promise<gql.BrowseStream[]> {
  return platform === 'kick' ? kick.fetchKickStreams(30, { languages }) : (await gql.fetchTopStreams(languages)).streams
}

export async function fetchTopCategories(platform: Platform): Promise<gql.BrowseCategory[]> {
  return platform === 'kick' ? kick.fetchKickCategories() : (await gql.fetchTopCategories()).categories
}

export async function fetchCategoryStreams(
  platform: Platform,
  category: gql.BrowseCategory,
  languages: ContentLanguage[] = [],
): Promise<gql.BrowseStream[]> {
  return platform === 'kick'
    ? kick.fetchKickStreams(STREAMS_LIMIT, { categoryId: category.id, languages })
    : (await gql.fetchGameStreams(category.name, languages)).streams
}

/** Kick refuses shorter queries. */
export const KICK_SEARCH_MIN = 3
// Common groups of three letters keep Kick's server busy for seconds and then
// fail, and after three such failures it refuses every request for a while. So
// with three letters the search waits whether more follow.
const KICK_SEARCH_WAIT_MS = 500

export async function searchChannels(
  platform: Platform,
  query: string,
  signal?: AbortSignal,
): Promise<gql.SearchChannelResult[]> {
  if (platform === 'twitch') return gql.searchChannels(query, signal)
  if (query.length === KICK_SEARCH_MIN) await new Promise((done) => setTimeout(done, KICK_SEARCH_WAIT_MS))
  return kick.searchKickChannels(query, signal)
}
