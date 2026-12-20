import type { HlsConfig } from 'hls.js'
import { stream } from './outside'

// hls.js's documented default for liveSyncDurationCount (start ~3 segments
// behind the live edge in normal live mode). Mirrored here as a named constant
// so the config and its tests reference the same value instead of a magic 3.
export const LIVE_SYNC_DURATION_COUNT_DEFAULT = 3
export const BACK_BUFFER_LENGTH = 30

/**
 * Time-to-first-byte budget for segments. The host answers only once it has
 * the whole segment, so hls.js measures the full download here. On a slow line
 * that exceeds its default of 10 s, and every segment would time out and start
 * over. The budget sits just above the host's own limit of 30 s (net/media.rs).
 */
export const FRAG_TTFB_MS = 32_000

/**
 * Build the hls.js constructor config for a live Twitch stream.
 *
 * `lowLatency` is the user's Low Latency setting. It MUST drive BOTH the
 * streamlink side (resolve.rs passes `--twitch-low-latency` to fetch the LL-HLS
 * playlist) AND `lowLatencyMode` here. The two have to agree: `lowLatencyMode`
 * tells hls.js to parse LL-HLS partial segments and chase the live edge, which
 * only an actual low-latency playlist provides. Pointing `lowLatencyMode` at a
 * regular playlist makes hls.js run in tiny-buffer latency-chasing mode with no
 * partial segments to load — constant micro-underruns (micro-stutter) and, in
 * webkit2gtk, decoder stalls that freeze the picture while audio keeps going.
 *
 * Two correctness rules baked in (see hls-config.test.ts):
 *  1. `lowLatencyMode` is never hardcoded — it tracks `lowLatency` exactly.
 *  2. `liveSyncDurationCount` is always a real number, never `undefined`.
 *     hls.js merges user config over its defaults with a shallow object spread
 *     (`{...defaults, ...userConfig}`) which does NOT skip `undefined` — an
 *     explicit `undefined` overwrites the default instead of inheriting it.
 */
export function buildHlsConfig(lowLatency: boolean): Partial<HlsConfig> {
  return {
    enableWorker: true,
    backBufferLength: BACK_BUFFER_LENGTH,
    lowLatencyMode: lowLatency,
    // 1 segment behind the edge when chasing latency; hls.js's own default (3)
    // in normal mode so the player has a comfortable buffer to smooth over
    // segment-load hiccups.
    liveSyncDurationCount: lowLatency ? 1 : LIVE_SYNC_DURATION_COUNT_DEFAULT,
    // Both policies are written COMPLETE (hls.js merges user config over its
    // defaults with a shallow spread): every field below mirrors the library
    // default except the TTFB budget of the segments and the number of error
    // retries of the playlist. By default hls.js gives up on a playlist after
    // three seconds without a network, while the segments get half a minute. An
    // ended broadcast answers 404, which is never retried.
    playlistLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: 10_000,
        maxLoadTimeMs: 20_000,
        timeoutRetry: { maxNumRetry: 2, retryDelayMs: 0, maxRetryDelayMs: 0 },
        errorRetry: { maxNumRetry: 6, retryDelayMs: 1000, maxRetryDelayMs: 8000 },
      },
    },
    fragLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: FRAG_TTFB_MS,
        maxLoadTimeMs: 120_000,
        timeoutRetry: { maxNumRetry: 4, retryDelayMs: 0, maxRetryDelayMs: 0 },
        errorRetry: { maxNumRetry: 6, retryDelayMs: 1000, maxRetryDelayMs: 8000 },
      },
    },
    // Every playlist, segment and key goes through the host. hls.js opens the
    // request itself only when this has not.
    xhrSetup: (xhr, url) => xhr.open('GET', stream(url), true),
  }
}
