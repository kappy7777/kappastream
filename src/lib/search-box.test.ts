// The choice between Twitch and Kick in the search dropdown.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, unmount } from 'svelte'

const host = vi.hoisted(() => ({ asked: [] as string[] }))

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  convertFileSrc: (path: string, scheme: string) => `${scheme}://localhost/${path}`,
  invoke: (cmd: string): Promise<string> => {
    host.asked.push(cmd)
    const node = { id: '1', login: 'chan1', displayName: 'Chan1', stream: null }
    return Promise.resolve(
      JSON.stringify(
        cmd === 'kick_fetch'
          ? { channels: [{ slug: 'chan2', user: { username: 'Chan2' } }] }
          : { data: { searchUsers: { edges: [{ node }] } } },
      ),
    )
  },
}))

const SearchBox = (await import('./SearchBox.svelte')).default
const { settings } = await import('./settings.svelte.ts')

let view: ReturnType<typeof mount>
let input: HTMLInputElement
let opened: string[]

beforeEach(() => {
  vi.useFakeTimers()
  settings.setKickEnabled(true)
  host.asked = []
  opened = []
  view = mount(SearchBox, { target: document.body, props: { onselect: (login: string) => opened.push(login) } })
  input = document.querySelector('input')!
  input.focus()
})

afterEach(() => {
  void unmount(view)
  vi.useRealTimers()
})

async function type(text: string): Promise<void> {
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await vi.advanceTimersByTimeAsync(1000)
}

const choices = () => [...document.querySelectorAll<HTMLButtonElement>('[aria-pressed]')]
const list = () => [...document.querySelector('[role="listbox"]')!.children].map((row) => row.textContent.trim())

async function choose(name: string): Promise<void> {
  const button = choices().find((b) => b.textContent === name)!
  // The panel closes when the input loses the focus, which a press would do.
  expect(button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false)
  button.click()
  await vi.advanceTimersByTimeAsync(1000)
}

describe('searching with Kick switched on', () => {
  it('asks Twitch until Kick is chosen, and only ever one of them', async () => {
    await type('chan')
    expect(list()).toEqual(['Chan1'])
    expect(host.asked).toEqual(['gql_fetch'])
    await choose('Kick')
    expect(list()).toEqual(['Chan2'])
    expect(host.asked).toEqual(['gql_fetch', 'kick_fetch'])
  })

  it('opens a typed name on the chosen platform', async () => {
    const enter = () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await type('Some_Channel')
    enter()
    await type('Some_Channel')
    await choose('Kick')
    enter()
    expect(opened).toEqual(['some_channel', 'kick:some-channel'])
  })

  it('does not send Kick what it would refuse', async () => {
    await type('ch')
    await choose('Kick')
    expect(list()).toEqual(['Type at least three letters to search Kick.'])
    expect(host.asked).toEqual(['gql_fetch'])
  })

  it('stays open while Tab moves on to the choice', async () => {
    await type('chan')
    choices()[0].focus()
    await vi.advanceTimersByTimeAsync(0)
    expect(list()).toEqual(['Chan1'])
    choices()[0].blur()
    await vi.advanceTimersByTimeAsync(0)
    expect(choices()).toEqual([])
  })

  it('goes back to Twitch when Kick is switched off', async () => {
    await type('chan')
    await choose('Kick')
    settings.setKickEnabled(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(choices()).toEqual([])
    expect(list()).toEqual(['Chan1'])
  })
})
