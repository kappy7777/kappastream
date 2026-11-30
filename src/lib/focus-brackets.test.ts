// The keyboard focus brackets replace the engine's focus ring only while they
// are on screen, and only for keyboard focus under an animated theme.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import FocusBrackets from './FocusBrackets.svelte'
import { settings } from './settings.svelte'

const root = document.documentElement
let app: Record<string, unknown>
let button: HTMLButtonElement

function press(key: string): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
}
function brackets(): HTMLElement | null {
  flushSync()
  return document.querySelector<HTMLElement>('.focus-brackets')
}

beforeEach(() => {
  settings.setTheme('neon-skyline')
  button = document.createElement('button')
  document.body.append(button)
  button.getBoundingClientRect = () => new DOMRect(100, 50, 80, 40)
  app = mount(FocusBrackets, { target: document.body, props: { zoomK: 1.25 } })
  flushSync()
})
afterEach(() => {
  void unmount(app)
  button.remove()
  settings.setTheme('amethyst')
  root.classList.remove('ks-focus-brackets')
})

describe('FocusBrackets', () => {
  it('frames the control a Tab press focused, in zoom-divided px', () => {
    press('Tab')
    button.focus()
    const el = brackets()
    expect(el?.style.transform).toBe('translate(77px, 37px)')
    expect([el?.style.width, el?.style.height]).toEqual(['70px', '38px'])
    expect(root.classList.contains('ks-focus-brackets')).toBe(true)
  })

  it('ignores focus that came from the pointer, and goes away on a click', () => {
    button.focus()
    expect(brackets()).toBeNull()
    button.blur()
    press('Tab')
    button.focus()
    expect(brackets()).not.toBeNull()
    document.dispatchEvent(new Event('pointerdown'))
    expect(brackets()).toBeNull()
    expect(root.classList.contains('ks-focus-brackets')).toBe(false)
  })

  it('stays out of the other themes', () => {
    settings.setTheme('midnight')
    press('Tab')
    button.focus()
    expect(brackets()).toBeNull()
    expect(root.classList.contains('ks-focus-brackets')).toBe(false)
  })
})
