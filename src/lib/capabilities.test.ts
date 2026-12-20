import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Drift guards for the webview trust posture. Window capabilities: each of
// the two windows holds ONLY the APIs its own code calls, although both
// render the same app bundle. A permission silently added to one of them
// (or the pip window creeping back into default.json) widens what a
// compromised page could reach, so both lists are pinned here. Document
// posture: index.html (shared by both windows) pins the no-referrer policy.

// (node:path resolution rather than `new URL(relative, import.meta.url)`:
// the test environment's URL implementation does not resolve relative
// references against file:// bases.)
const here = dirname(fileURLToPath(import.meta.url))
const capsDir = join(here, '../../src-tauri/capabilities')

interface Capability {
  identifier: string
  windows: string[]
  permissions: string[]
}

function readCapability(name: string): Capability {
  return JSON.parse(readFileSync(join(capsDir, name), 'utf8')) as Capability
}

describe('the PiP window capability (pip.json)', () => {
  const pip = readCapability('pip.json')

  it('applies only to the pip window', () => {
    expect(pip.windows).toEqual(['pip'])
  })

  it('grants exactly the window APIs PipWindow calls', () => {
    expect([...pip.permissions].sort()).toEqual(
      [
        'core:window:allow-close',
        'core:window:allow-destroy',
        'core:window:allow-set-size',
        'core:window:allow-set-always-on-top',
        'core:window:allow-start-dragging',
        'core:window:allow-start-resize-dragging',
        'core:event:allow-emit',
        'core:event:allow-listen',
        'core:event:allow-unlisten',
      ].sort(),
    )
  })

  it('grants no plugin or webview-creation power at all', () => {
    for (const perm of pip.permissions) {
      expect(
        perm.startsWith('updater:') ||
          perm.startsWith('process:') ||
          perm.startsWith('notification:') ||
          perm.startsWith('core:webview:') ||
          perm.startsWith('core:window:allow-outer-') ||
          perm.startsWith('core:window:allow-available-monitors') ||
          perm.startsWith('core:window:allow-current-monitor'),
        `unexpected pip permission ${perm}`,
      ).toBe(false)
    }
  })
})

describe('the main window capability (default.json)', () => {
  const main = readCapability('default.json')

  it('applies only to the main window', () => {
    expect(main.windows).toEqual(['main'])
  })

  it('grants exactly what the main window calls', () => {
    expect([...main.permissions].sort()).toEqual(
      [
        'notification:allow-is-permission-granted',
        'notification:allow-request-permission',
        'notification:allow-notify',
        'core:webview:allow-create-webview-window',
        'core:window:allow-close',
        // onCloseRequested ends in destroy(), as does a floating window that
        // no longer answers.
        'core:window:allow-destroy',
        'core:window:allow-hide',
        // The title bar's data-tauri-drag-region.
        'core:window:allow-start-dragging',
        'core:window:allow-start-resize-dragging',
        'core:window:allow-minimize',
        'core:window:allow-toggle-maximize',
        'core:window:allow-is-maximized',
        'core:window:allow-set-fullscreen',
        'core:window:allow-is-fullscreen',
        // Where the floating window may open.
        'core:window:allow-current-monitor',
        'core:window:allow-available-monitors',
        'core:event:allow-emit',
        'core:event:allow-listen',
        'core:event:allow-unlisten',
        'process:allow-restart',
      ].sort(),
    )
  })
})

describe('the webview document (index.html)', () => {
  it('sends no referrer, on every window that shares the document', () => {
    // WebView2 (Windows) attaches Referer: http://tauri.localhost/ to
    // cross-origin requests from the app page by default; the WebKit
    // engines send none. The meta tag makes it none everywhere, so no
    // external service learns the local app origin.
    const html = readFileSync(join(here, '../../index.html'), 'utf8')
    expect(html).toContain('<meta name="referrer" content="no-referrer" />')
  })
})
