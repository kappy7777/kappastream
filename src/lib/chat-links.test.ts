import { describe, it, expect } from 'vitest'

/*
 * Unit tests for the shared twitch-link handling (src/lib/chat-links.ts) used
 * by BOTH the chat renderer and the pinned-message banner.
 *
 * Core rules:
 *   - only https://(*.)twitch.tv URLs ever linkify (the exact set the
 *     open_url_robust Rust validator accepts — no second opener exists);
 *   - javascript:/data:/other hosts are impossible to produce as links;
 *   - credentials, ports and backslash tricks are rejected;
 *   - trailing sentence punctuation stays out of the link;
 *   - clip URLs (both Twitch shapes) resolve to a validated slug so the
 *     single-stream view can play them in-app.
 */

import { parseClipUrl, splitSiteLinks, parseTwitchClipUrl } from './chat-links'

describe('chat links: allowlist', () => {
  it('linkifies only https twitch.tv URLs — javascript:/data:/other hosts stay text', () => {
    const chunks = splitSiteLinks(
      'see https://www.twitch.tv/chan9 and https://twitch.tv/videos/1 not javascript:alert(1) or data:text/html,x or https://bit.ly/x or http://twitch.tv/x',
    )
    const links = chunks.filter((c) => c.url)
    expect(links).toHaveLength(2)
    expect(links[0].url).toBe('https://www.twitch.tv/chan9')
    expect(links[1].url).toBe('https://twitch.tv/videos/1')
    // Every emitted URL parses as an https://(*.)twitch.tv link — a
    // whitelist, so no scheme or host denylist can miss a case.
    for (const link of links) {
      const u = new URL(link.url!)
      expect(u.protocol).toBe('https:')
      expect(u.hostname === 'twitch.tv' || u.hostname.endsWith('.twitch.tv')).toBe(true)
    }
    // The dangerous tokens survive as plain text, never as links.
    const plain = chunks
      .filter((c) => !c.url)
      .map((c) => c.text)
      .join(' ')
    expect(plain).toMatch(/javascript:alert\(1\)/)
    expect(plain).toMatch(/data:text\/html,x/)
    expect(plain).toMatch(/https:\/\/bit\.ly\/x/)
  })

  it('rejects twitch URLs with credentials, ports, or backslash tricks', () => {
    expect(splitSiteLinks('https://user@twitch.tv/x').every((c) => c.url === null)).toBe(true)
    expect(splitSiteLinks('https://twitch.tv:444/x').every((c) => c.url === null)).toBe(true)
    // The bare port shape dies at the host-prefix scan before the explicit
    // no-port rule ever runs — this one (the path re-mentions twitch.tv/) is
    // the shape only the no-port rule rejects, mirroring the Rust validator.
    expect(splitSiteLinks('https://twitch.tv:444/twitch.tv/x').every((c) => c.url === null)).toBe(true)
    expect(splitSiteLinks('https://evil.example\\twitch.tv/').every((c) => c.url === null)).toBe(true)
    expect(splitSiteLinks('https://notwitch.tv/channel').every((c) => c.url === null)).toBe(true)
  })

  it('clip URLs (both shapes) are clickable twitch links', () => {
    expect(splitSiteLinks('watch https://clips.twitch.tv/HappySunnyOtter-x1')[1].url).toBe(
      'https://clips.twitch.tv/HappySunnyOtter-x1',
    )
    expect(splitSiteLinks('watch https://www.twitch.tv/chan9/clip/HappySunnyOtter-x1')[1].url).toBe(
      'https://www.twitch.tv/chan9/clip/HappySunnyOtter-x1',
    )
  })

  it('plain text without URLs passes through unchanged', () => {
    expect(splitSiteLinks('no links here')).toEqual([{ text: 'no links here', url: null }])
    expect(splitSiteLinks('')).toEqual([])
  })

  it('trailing sentence punctuation stays out of the link', () => {
    expect(splitSiteLinks('go https://www.twitch.tv/x. now')).toEqual([
      { text: 'go ', url: null },
      { text: 'https://www.twitch.tv/x', url: 'https://www.twitch.tv/x' },
      { text: '.', url: null },
      { text: ' now', url: null },
    ])
  })

  it('a twitch URL containing & in the query still linkifies (feature preservation)', () => {
    const chunks = splitSiteLinks('see https://www.twitch.tv/videos/123?t=1h2m3s&foo=bar now')
    const link = chunks.find((c) => c.url !== null)
    expect(link?.text).toBe('https://www.twitch.tv/videos/123?t=1h2m3s&foo=bar')
    expect(link?.url).toBe('https://www.twitch.tv/videos/123?t=1h2m3s&foo=bar')
  })
})

describe('chat links: clip URL parsing', () => {
  it('recognizes clips.twitch.tv/<slug>', () => {
    expect(parseTwitchClipUrl('https://clips.twitch.tv/HappySunnyOtterRabbitTacos-aB3xKQ9vZRtM5cWf')).toBe(
      'HappySunnyOtterRabbitTacos-aB3xKQ9vZRtM5cWf',
    )
  })

  it('recognizes twitch.tv/<channel>/clip/<slug> (incl. www/m subdomains)', () => {
    expect(parseTwitchClipUrl('https://www.twitch.tv/chan9/clip/MellowBraveWombats-qR7_NDU8WQkc3mLz')).toBe(
      'MellowBraveWombats-qR7_NDU8WQkc3mLz',
    )
    expect(parseTwitchClipUrl('https://m.twitch.tv/chan9/clip/CozyBrightLlamaTheMuffin')).toBe(
      'CozyBrightLlamaTheMuffin',
    )
  })

  it('non-clip twitch pages return null', () => {
    expect(parseTwitchClipUrl('https://www.twitch.tv/chan9')).toBeNull()
    expect(parseTwitchClipUrl('https://www.twitch.tv/videos/12345')).toBeNull()
    expect(parseTwitchClipUrl('https://clips.twitch.tv/')).toBeNull()
    // A bare "clip" path without a channel segment is not the canonical shape.
    expect(parseTwitchClipUrl('https://www.twitch.tv/clip/SomeSlug-1')).toBeNull()
  })

  it('rejects malformed slugs and non-twitch hosts', () => {
    expect(parseTwitchClipUrl('https://clips.twitch.tv/bad slug!')).toBeNull()
    expect(parseTwitchClipUrl('https://clips.twitch.tv/' + 'a'.repeat(101))).toBeNull()
    expect(parseTwitchClipUrl('https://evil.example/chan9/clip/SomeSlug-1')).toBeNull()
    expect(parseTwitchClipUrl('https://twitch.tv.example/chan/clip/SomeSlug-1')).toBeNull()
    expect(parseTwitchClipUrl('not a url')).toBeNull()
  })

  it('both clip URL shapes still resolve to the slug (feature preservation)', () => {
    expect(parseTwitchClipUrl('https://clips.twitch.tv/HappySunnyOtter-x1')).toBe('HappySunnyOtter-x1')
    expect(parseTwitchClipUrl('https://www.twitch.tv/chan9/clip/HappySunnyOtter-x1')).toBe('HappySunnyOtter-x1')
  })
})

describe('chat links: malformed percent sequences', () => {
  it('a "%zz" slug rejects instead of throwing URIError out of the click path', () => {
    // The WHATWG URL parser keeps invalid percent sequences verbatim, and a
    // bare decodeURIComponent on them throws — synchronously out of
    // openChatLink, so the click did nothing. Both clip shapes must reject.
    expect(() => parseTwitchClipUrl('https://clips.twitch.tv/%zz')).not.toThrow()
    expect(parseTwitchClipUrl('https://clips.twitch.tv/%zz')).toBeNull()
    expect(parseTwitchClipUrl('https://www.twitch.tv/chan9/clip/%zz')).toBeNull()
    // A malformed CHANNEL segment rejects too, valid slug or not.
    expect(parseTwitchClipUrl('https://www.twitch.tv/%zz/clip/HappySunnyOtter-x1')).toBeNull()
  })

  it('legitimately percent-encoded slugs still decode', () => {
    // A decode that actually OBSERVABLY happens: %41 is 'A', so the slug
    // must come back decoded (a parser that skips decodeURIComponent
    // rejects '%' as a slug character and returns null instead).
    expect(parseTwitchClipUrl('https://clips.twitch.tv/%41bc-x1')).toBe('Abc-x1')
    expect(parseTwitchClipUrl('https://www.twitch.tv/chan9/clip/%41bc-x1')).toBe('Abc-x1')
    expect(parseTwitchClipUrl('https://clips.twitch.tv/Happy%2FSunny-x1')).toBeNull() // '/' is not a valid slug char after decode
    expect(parseTwitchClipUrl('https://clips.twitch.tv/HappySunnyOtter-x1')).toBe('HappySunnyOtter-x1')
  })
})

describe('chat links: kick.com', () => {
  const links = (text: string, kick: boolean) => splitSiteLinks(text, kick).flatMap((c) => c.url ?? [])

  it('linkifies kick.com only while Kick is on', () => {
    expect(links('see https://kick.com/chan1 now', true)).toEqual(['https://kick.com/chan1'])
    expect(links('see https://kick.com/chan1 now', false)).toEqual([])
  })

  it('keeps every other address plain text', () => {
    const text = [
      'http://kick.com/a',
      'https://kick.com.example/a',
      'https://notkick.com/a',
      'https://user@kick.com/a',
      'https://kick.com:8443/a',
      'https://bit.ly/a',
      'https://example.com/https://kick.com/a',
    ].join(' ')
    expect(links(text, true)).toEqual([])
  })

  it('recognizes both clip address shapes', () => {
    expect(parseClipUrl('https://kick.com/Chan1/clips/clip_01ABC')).toBe('kick:chan1/clip_01ABC')
    expect(parseClipUrl('https://www.kick.com/chan-1?clip=clip_01ABC&x=1')).toBe('kick:chan-1/clip_01ABC')
    expect(parseClipUrl('https://clips.twitch.tv/HappySunnyOtter-x1')).toBe('HappySunnyOtter-x1')
  })

  it('treats every other kick.com page as no clip', () => {
    for (const url of [
      'https://kick.com/chan1',
      'https://kick.com/chan1/clips',
      'https://kick.com/chan1/videos/clip_01ABC',
      'https://kick.com/chan1/clips/clip_01..%2F',
      'https://kick.com/chan1/clips/other',
      'https://kick.com/ba%20d/clips/clip_01ABC',
      'https://dashboard.kick.com/chan1/clips/clip_01ABC',
    ]) {
      expect(parseClipUrl(url), url).toBeNull()
    }
  })
})
