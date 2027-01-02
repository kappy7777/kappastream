/*
 * Languages a stream list can be narrowed to (BrowseView). Only languages that
 * BOTH platforms accept are listed: one unknown code makes Twitch or Kick
 * refuse the whole request, and one choice serves both.
 *
 * Codes are ISO 639 and double as Kick's own. An empty list means every
 * language.
 */

export const CONTENT_LANGUAGES = [
  'ar',
  'bg',
  'ca',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'es',
  'fi',
  'fil',
  'fr',
  'hi',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'ms',
  'nl',
  'no',
  'pl',
  'pt',
  'ro',
  'ru',
  'sk',
  'sv',
  'th',
  'tr',
  'uk',
  'vi',
  'zh',
] as const

export type ContentLanguage = (typeof CONTENT_LANGUAGES)[number]

/** The member of Twitch's `Language` enum. Filipino is filed under Tagalog. */
export function twitchLanguage(code: ContentLanguage): string {
  return code === 'fil' ? 'TL' : code.toUpperCase()
}

/** A stored choice, without duplicates and anything that is not on the list. */
export function parseContentLanguages(raw: string | null): ContentLanguage[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return CONTENT_LANGUAGES.filter((code) => parsed.includes(code))
  } catch {
    return []
  }
}

export interface ContentLanguageOption {
  code: ContentLanguage
  name: string
}

/** Every language with its name in the app's language, sorted by that name. */
export function contentLanguageOptions(locale: string): ContentLanguageOption[] {
  const names = new Intl.DisplayNames(locale, { type: 'language' })
  return CONTENT_LANGUAGES.map((code) => {
    const name = names.of(code) ?? code
    // Spanish, French and Portuguese write language names in lower case.
    return { code, name: name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) }
  }).sort((a, b) => a.name.localeCompare(b.name, locale))
}
