import { describe, expect, it } from 'vitest'
import { CONTENT_LANGUAGES, contentLanguageOptions, parseContentLanguages, twitchLanguage } from './content-languages'
import { LOCALES } from './i18n/index.svelte'

describe('content languages', () => {
  it('translates codes into members of the Twitch enum', () => {
    expect(twitchLanguage('de')).toBe('DE')
    expect(twitchLanguage('fil')).toBe('TL')
  })

  it.each([
    [null, []],
    ['', []],
    ['junk', []],
    ['{"de":true}', []],
    ['["de","fr"]', ['de', 'fr']],
    ['["de","xx",3,"de"]', ['de']],
  ])('reads a stored %s as %j', (stored, expected) => {
    expect(parseContentLanguages(stored)).toEqual(expected)
  })

  it.each(LOCALES.map((l) => l.id))('names every language in %s', (locale) => {
    const options = contentLanguageOptions(locale)
    expect(options.map((o) => o.code).sort()).toEqual([...CONTENT_LANGUAGES].sort())
    for (const { code, name } of options) {
      expect(name.toLowerCase(), code).not.toBe(code)
      expect(name.charAt(0), name).toBe(name.charAt(0).toLocaleUpperCase(locale))
    }
  })

  it('sorts by the name shown, not by the code', () => {
    const names = contentLanguageOptions('de').map((o) => o.name)
    expect(names.indexOf('Dänisch')).toBeLessThan(names.indexOf('Deutsch'))
    expect(names.indexOf('Ungarisch')).toBeGreaterThan(names.indexOf('Spanisch'))
  })
})
