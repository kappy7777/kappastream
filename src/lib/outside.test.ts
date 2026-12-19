import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { picture, stream } from './outside'

describe('addresses outside the app', () => {
  it('are fetched by the host', () => {
    expect(picture('https://cdn.example/a.png?b=https://c')).toBe('ksimg://localhost/cdn.example/a.png?b=https://c')
    expect(stream('https://host.example/a.m3u8')).toBe('ksvod://localhost/host.example/a.m3u8')
  })

  it('leaves what is inside the app alone', () => {
    for (const url of ['/kappa.png', 'data:image/png;base64,AA', 'ksimg://localhost/kick/badge/a.png']) {
      expect(picture(url)).toBe(url)
    }
    expect(stream('ksvod://localhost/host.example/a.m3u8')).toBe('ksvod://localhost/host.example/a.m3u8')
    expect(picture(null)).toBe('')
  })
})

/* The content policy refuses outside hosts, so code that goes around the host
 * would fail in the app and nowhere else. */
describe('the page', () => {
  const root = join(__dirname, '..')
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (f) => /\.(ts|svelte)$/.test(f) && !/\.(test|generated)\.ts$/.test(f),
  )

  it('opens no connection itself', () => {
    const found = files.flatMap((file) => {
      const calls = readFileSync(join(root, file), 'utf8').match(
        /\bnew (WebSocket|EventSource|XMLHttpRequest)\b|\bsendBeacon\(|(?<![.\w])fetch\((?!(?:stream|picture)\()/g,
      )
      return (calls ?? []).map((call) => `${file}: ${call}`)
    })
    expect(found).toEqual([])
  })

  it('shows no picture straight from outside', () => {
    const found = files.flatMap((file) => {
      const text = readFileSync(join(root, file), 'utf8')
      const tags = (text.match(/<img\s(?:[^>{]|\{[^}]*\})*>/g) ?? []).filter((tag) => /=|\{src\}/.test(tag))
      const backgrounds = text.match(/url\('\{[^}]*\}'\)/g) ?? []
      return [...tags, ...backgrounds]
        .filter((use) => !/\bsrc=(\{picture\(|"\/)|^url\('\{picture\(/.test(use))
        .map((use) => `${file}: ${use}`)
    })
    expect(found).toEqual([])
  })
})
