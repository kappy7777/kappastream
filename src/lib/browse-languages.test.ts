// The language filter of BrowseView: what it asks for, what it remembers, and
// that an answer for an earlier choice never shows under the current one.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

interface Ask {
  list: string
  languages: string[]
  answer: (titles: string[]) => void
}
const asked = vi.hoisted(() => [] as Ask[])

vi.mock('./channel-data', () => {
  const ask = (list: string, languages: string[]): Promise<unknown[]> =>
    new Promise((resolve) => {
      asked.push({
        list,
        languages,
        answer: (titles) => resolve(titles.map((title) => ({ id: title, login: 'chan1', title, viewersCount: 1 }))),
      })
    })
  return {
    fetchTopStreams: (_platform: string, languages: string[]) => ask('top', languages),
    fetchTopCategories: async () => [{ id: '1', name: 'gamea', displayName: 'Game A', boxArtUrl: '' }],
    fetchCategoryStreams: (_platform: string, category: { name: string }, languages: string[]) =>
      ask(category.name, languages),
  }
})

const BrowseView = (await import('./BrowseView.svelte')).default
const { settings } = await import('./settings.svelte')
const { setLocale } = await import('./i18n/index.svelte')

const KEY = 'app-browse-languages-v1'
const onclose = vi.fn()
let view: ReturnType<typeof mount> | null = null

const settle = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 0))
  flushSync()
}
const button = (text: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)
  if (!found) throw new Error('no button ' + text)
  return found
}
const click = async (text: string): Promise<void> => {
  button(text).click()
  await settle()
}
const page = (): string => document.querySelector('.browse-body')?.textContent ?? ''

beforeEach(async () => {
  localStorage.clear()
  asked.length = 0
  onclose.mockClear()
  setLocale('en')
  settings.setBrowseLanguages([])
  view = mount(BrowseView, { target: document.body, props: { onselect: () => {}, onclose } })
  await settle()
})

afterEach(() => {
  if (view) void unmount(view)
  view = null
})

describe('BrowseView language filter', () => {
  it('asks for every language until some are picked, and remembers the choice', async () => {
    expect(asked.map((a) => a.languages)).toEqual([[]])

    await click('All languages')
    await click('German')
    await click('French')
    expect(asked.map((a) => a.languages)).toEqual([[], ['de'], ['de', 'fr']])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['de', 'fr'])
    expect(button('French, German').getAttribute('aria-label')).toBe('Stream language: French, German')

    await click('German')
    await click('All languages')
    expect(asked.slice(3).map((a) => a.languages)).toEqual([['fr'], []])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([])
  })

  it('drops a late answer for an earlier choice', async () => {
    await click('All languages')
    await click('German')
    asked[1]!.answer(['German stream'])
    asked[0]!.answer(['Any stream'])
    await settle()
    expect(page()).toContain('German stream')
    expect(page()).not.toContain('Any stream')
  })

  it('narrows an open category and the overview behind it', async () => {
    await click('Game A')
    asked.at(-1)!.answer(['Any stream'])
    await settle()
    expect(page()).toContain('Any stream')

    await click('All languages')
    await click('German')
    expect(page()).not.toContain('Any stream')
    expect(
      asked
        .slice(-2)
        .map((a) => [a.list, a.languages])
        .sort(),
    ).toEqual([
      ['gamea', ['de']],
      ['top', ['de']],
    ])
    asked.at(-1)!.answer([])
    await settle()
    expect(page()).toContain('No live channels in the selected languages')
  })

  it('closes the menu when focus moves out of it', async () => {
    await click('All languages')
    button('German').focus()
    button('French').focus()
    // Where a press inside the menu puts the focus if its target takes none.
    button('French').closest<HTMLElement>('[tabindex]')!.focus()
    await settle()
    expect(document.querySelector('.lang-menu')).not.toBeNull()
    document.querySelector<HTMLElement>('.browse-close')!.focus()
    await settle()
    expect(document.querySelector('.lang-menu')).toBeNull()
  })

  it('closes only the menu on Escape', async () => {
    await click('All languages')
    const escape = (): boolean =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    escape()
    await settle()
    expect(document.querySelector('.lang-menu')).toBeNull()
    expect(onclose).not.toHaveBeenCalled()
    escape()
    expect(onclose).toHaveBeenCalledOnce()
  })
})
