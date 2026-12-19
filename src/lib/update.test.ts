import { describe, it, expect, beforeEach, vi } from 'vitest'

/*
 * Unit tests for src/lib/update.svelte.ts, the in-app updater store.
 *
 * The host is the only thing mocked: `checkImpl` answers update_check,
 * `installImpl` update_install. Each test re-imports the module
 * (vi.resetModules) so the exported singleton starts clean.
 *
 * The load-bearing contract is the header's silence rule: a FAILED check must
 * never surface UI. The one path allowed to show an error is the one after the
 * user clicked.
 */

type Progress = { downloaded: number; total: number }

const updater = vi.hoisted(() => ({
  checkImpl: async (): Promise<unknown> => null,
  installImpl: async (_report: (p: { downloaded: number; total: number }) => void): Promise<void> => {},
  relaunchCalls: 0,
  // Swapped per test; rejects to simulate a failed relaunch.
  relaunchImpl: (): Promise<void> => Promise.resolve(),
  tauriEnabled: true,
  // Every other command.
  invokeImpl: (_cmd: string): Promise<unknown> => Promise.resolve(null),
  invokeCalls: [] as string[],
}))

vi.mock('@tauri-apps/plugin-process', () => ({
  relaunch: (): Promise<void> => {
    updater.relaunchCalls++
    return updater.relaunchImpl()
  },
}))
vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {
    onmessage: (p: { downloaded: number; total: number }) => void = () => {}
  },
  isTauri: () => updater.tauriEnabled,
  invoke: (cmd: string, args?: { onProgress: { onmessage: (p: Progress) => void } }): Promise<unknown> => {
    updater.invokeCalls.push(cmd)
    if (cmd === 'update_check') return updater.checkImpl()
    if (cmd === 'update_install') return updater.installImpl((p) => args?.onProgress.onmessage(p))
    return updater.invokeImpl(cmd)
  },
}))

type UpdateMod = typeof import('./update.svelte')
let U: UpdateMod
let store: UpdateMod['updateStore']

/** What the host found. */
function release(over: Record<string, unknown> = {}) {
  return {
    version: '1.0.5',
    currentVersion: '1.0.4',
    notes: 'Release notes for 1.0.5.',
    pubDate: '2026-09-15T00:00:00Z',
    installable: true,
    ...over,
  }
}

beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  updater.relaunchCalls = 0
  updater.relaunchImpl = () => Promise.resolve()
  updater.tauriEnabled = true
  updater.checkImpl = async () => null
  updater.installImpl = async () => {}
  updater.invokeCalls = []
  updater.invokeImpl = () => Promise.resolve(null)
  // The store logs failures to the console by design; keep test output clean.
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  U = await import('./update.svelte')
  store = U.updateStore
})

describe('silent-failure contract (the header rule)', () => {
  it('a network-style check rejection stays fully silent', async () => {
    updater.checkImpl = async () => {
      throw new Error('network error: failed to fetch latest.json')
    }
    await store.check()
    expect(store.status).toBe('idle')
    expect(store.visible).toBe(false)
    expect(store.errorMsg).toBeNull()
  })

  it('no update (and the answer of an AUR build) stays idle with no UI', async () => {
    updater.checkImpl = async () => null
    await store.check()
    expect(store.status).toBe('idle')
    expect(store.visible).toBe(false)
    expect(store.errorMsg).toBeNull()
    expect(store.version).toBeNull()
  })
})

describe('environment gating', () => {
  it('isTauri() false: check() returns without asking the host', async () => {
    updater.tauriEnabled = false
    await store.check()
    expect(updater.invokeCalls).toHaveLength(0)
    expect(store.status).toBe('idle')
    expect(store.visible).toBe(false)
  })
})

describe('the isVersionNewer gate', () => {
  it('an EQUAL version does not produce a banner', async () => {
    updater.checkImpl = async () => release({ version: '1.0.4' })
    await store.check()
    expect(store.status).toBe('idle')
    expect(store.visible).toBe(false)
    expect(store.version).toBeNull()
  })

  it('an OLDER version does not produce a banner (downgrade guard)', async () => {
    updater.checkImpl = async () => release({ version: '1.0.3' })
    await store.check()
    expect(store.status).toBe('idle')
    expect(store.visible).toBe(false)
    expect(store.version).toBeNull()
  })
})

describe('a genuine update', () => {
  it('sets status available with metadata, and downloads/installs NOTHING without a click', async () => {
    updater.checkImpl = async () => release()
    await store.check()
    expect(store.status).toBe('available')
    expect(store.visible).toBe(true)
    expect(store.version).toBe('1.0.5')
    expect(store.currentVersion).toBe('1.0.4')
    expect(store.notes).toBe('Release notes for 1.0.5.')
    expect(store.pubDate).toBe('2026-09-15T00:00:00Z')
    // No download, no install, no relaunch until the user clicks Update.
    expect(updater.invokeCalls).toEqual(['update_check'])
    expect(updater.relaunchCalls).toBe(0)
  })

  it('missing notes and date surface as null (not undefined, not a placeholder)', async () => {
    updater.checkImpl = async () => release({ notes: null, pubDate: null })
    await store.check()
    expect(store.status).toBe('available')
    expect(store.notes).toBeNull()
    expect(store.pubDate).toBeNull()
  })
})

describe('getters', () => {
  it('visible is false only for idle, and a dismissed banner stays hidden', async () => {
    expect(store.visible).toBe(false) // idle

    updater.checkImpl = async () => release()
    await store.check()
    expect(store.visible).toBe(true) // available

    store.dismiss()
    expect(store.dismissed).toBe(true)
    expect(store.visible).toBe(false) // dismissed pins it off
  })

  it('visible stays true through the busy statuses, the restart status, and the error status', async () => {
    for (const status of ['downloading', 'installing', 'restart', 'error'] as const) {
      store.status = status
      expect(store.visible, status).toBe(true)
    }
  })

  it('busy is true only while downloading or installing', () => {
    expect(store.busy).toBe(false) // idle
    store.status = 'available'
    expect(store.busy).toBe(false)
    store.status = 'downloading'
    expect(store.busy).toBe(true)
    store.status = 'installing'
    expect(store.busy).toBe(true)
    store.status = 'restart'
    expect(store.busy).toBe(false) // dismissable: the install is done
    store.status = 'error'
    expect(store.busy).toBe(false)
  })

  it('fraction is null without a contentLength, exact in between, clamped to 1 past it', () => {
    store.downloaded = 50
    store.contentLength = 0
    expect(store.fraction).toBeNull() // unknown total → no progress bar

    store.contentLength = 200
    expect(store.fraction).toBe(0.25)

    store.downloaded = 999
    expect(store.fraction).toBe(1) // never > 1 on a lying contentLength
  })
})

describe('updateErrorReason (the banner error classification)', () => {
  const reason = (raw: string | null) => U.updateErrorReason(raw)

  it('null input stays null (nothing to explain)', () => {
    expect(reason(null)).toBeNull()
  })

  it('matches the real plugin error strings (tauri-plugin-updater 2.11 / reqwest 0.13)', () => {
    // Dead connection while fetching — reqwest Kind::Request says no network words.
    expect(
      reason(
        'error sending request for url (https://github.com/kappy7777/kappastream/releases/download/v1.0.6/latest.json)',
      ),
    ).toBe('update_network')
    // Download stream died mid-body — reqwest Kind::Body.
    expect(reason('request or response body error: connection closed')).toBe('update_network')
    // The pkexec/zenity/sudo install of the downloaded deb/rpm failed.
    expect(reason('Failed to install package')).toBe('update_pkgInstall')
    expect(reason('Failed to install .deb package')).toBe('update_pkgInstall')
    // Every password prompt for that install was dismissed or unavailable.
    expect(reason('Authentication failed or was cancelled')).toBe('update_authCancelled')
  })

  it('keeps the pre-existing mappings', () => {
    expect(reason('invalid minisign signature')).toBe('update_sigError')
    expect(reason('dependency problems (exit 1)')).toBe('update_pkgDeps')
    expect(reason('request timed out')).toBe('update_timeout')
    expect(reason('HTTP status 404')).toBe('update_downloadFailed')
    expect(reason('No space left on device (os error 28)')).toBe('update_diskSpace')
    expect(reason('permission denied (os error 13)')).toBe('update_permissions')
  })

  it('an unknown failure falls back to the generic install message', () => {
    expect(reason('something novel went wrong')).toBe('update_installFailed')
  })
})

describe('displayUpdateNotes (the banner one-line filter)', () => {
  const display = (raw: string | null, version: string | null = '1.0.5'): string | null =>
    U.displayUpdateNotes(raw, version)

  it('null/blank bodies stay hidden', () => {
    expect(display(null)).toBeNull()
    expect(display('')).toBeNull()
    expect(display('   \n\t  ')).toBeNull()
  })

  it('the workflow default "kappastream <version>" stays hidden', () => {
    expect(display('kappastream 1.0.5')).toBeNull()
    expect(display('kappastream 1.0.5', '1.0.5')).toBeNull()
  })

  it('a real note renders trimmed with whitespace collapsed to one line', () => {
    expect(display('  Breaking: the deb now needs libmpv2.\n  Update via your package manager.  ')).toBe(
      'Breaking: the deb now needs libmpv2. Update via your package manager.',
    )
  })

  it('caps at ~300 characters with an ellipsis', () => {
    const long = 'x'.repeat(400)
    const out = display(long)
    expect(out).not.toBeNull()
    expect(out!.length).toBe(301) // 300 chars + the ellipsis
    expect(out!.endsWith('…')).toBe(true)
  })
})

describe('apply() — the explicit-click path', () => {
  async function makeAvailable(install: typeof updater.installImpl): Promise<void> {
    updater.checkImpl = async () => release()
    updater.installImpl = install
    await store.check()
  }

  it('apply() without a pending update is a no-op', async () => {
    await store.apply()
    expect(store.status).toBe('idle')
    expect(updater.relaunchCalls).toBe(0)
  })

  it('shows the progress, then the installation, then relaunches', async () => {
    const seen: [string, number | null][] = []
    await makeAvailable(async (report) => {
      for (const downloaded of [40, 100]) {
        report({ downloaded, total: 100 })
        seen.push([store.status, store.fraction])
      }
    })
    await store.apply()
    expect(seen).toEqual([
      ['downloading', 0.4],
      ['installing', 1],
    ])
    expect(store.status).toBe('installing')
    expect(updater.relaunchCalls).toBe(1)
  })

  it('a second click while it is downloading does nothing', async () => {
    let finish!: () => void
    await makeAvailable(() => new Promise<void>((resolve) => (finish = resolve)))
    const applying = store.apply()
    await store.apply()
    expect(updater.invokeCalls.filter((c) => c === 'update_install')).toHaveLength(1)
    finish()
    await applying
  })

  it('dismiss() is ignored while busy (the × control is hidden by contract)', async () => {
    let finish!: () => void
    await makeAvailable(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const applying = store.apply()
    expect(store.status).toBe('downloading')
    store.dismiss()
    expect(store.dismissed).toBe(false)
    expect(store.visible).toBe(true)
    finish()
    await applying
  })

  it('a failed relaunch after a successful install lands in restart (dismissable, not busy)', async () => {
    // The Linux path: the installation went through, so the update IS on disk,
    // but the automatic relaunch threw — the user must restart manually.
    updater.relaunchImpl = () => Promise.reject(new Error('spawn failed'))
    await makeAvailable(async () => {})
    await store.apply()
    expect(store.status).toBe('restart')
    expect(store.visible).toBe(true)
    expect(store.busy).toBe(false)
    store.dismiss()
    expect(store.dismissed).toBe(true)
    expect(store.visible).toBe(false)
  })

  it('a failed download sets status error and populates errorMsg (UI allowed: user clicked)', async () => {
    await makeAvailable(async () => {
      throw new Error('invalid minisign signature')
    })
    await store.apply()
    expect(store.status).toBe('error')
    expect(store.errorMsg).toBe('invalid minisign signature')
    expect(store.visible).toBe(true)
    expect(updater.relaunchCalls).toBe(0)
  })

  it('a non-Error rejection stringifies into errorMsg', async () => {
    await makeAvailable(async () => {
      throw 'plain string failure'
    })
    await store.apply()
    expect(store.status).toBe('error')
    expect(store.errorMsg).toBe('plain string failure')
  })
})

const toaster = vi.hoisted(() => ({ calls: [] as string[] }))
vi.mock('./toast.svelte', () => ({
  toast: (msg: string) => {
    toaster.calls.push(msg)
  },
}))

describe('a release the app cannot install itself (flatpak)', () => {
  it('becomes a notice, and apply() stays a no-op', async () => {
    updater.checkImpl = async () => release({ installable: false })
    await store.check()
    expect(store.status).toBe('notice')
    expect(store.visible).toBe(true)
    expect(store.version).toBe('1.0.5')
    expect(store.busy).toBe(false)
    await store.apply()
    expect(store.status).toBe('notice')
    expect(updater.invokeCalls).toEqual(['update_check'])
    store.dismiss()
    expect(store.visible).toBe(false)
  })

  it('an older or equal version stays idle', async () => {
    for (const version of ['1.0.4', '1.0.3']) {
      updater.checkImpl = async () => release({ version, installable: false })
      await store.check()
      expect(store.status).toBe('idle')
      expect(store.version).toBeNull()
    }
  })
})

describe('openDownloadPage (the notice button)', () => {
  it('invokes open_release_page and stays silent on ok', async () => {
    toaster.calls.length = 0
    updater.invokeImpl = (cmd) => (cmd === 'open_release_page' ? Promise.resolve({ ok: true }) : Promise.resolve(null))
    store.openDownloadPage()
    await new Promise((r) => setTimeout(r, 0))
    expect(updater.invokeCalls).toContain('open_release_page')
    expect(toaster.calls).toHaveLength(0)
  })

  it('toasts on an ok:false result', async () => {
    toaster.calls.length = 0
    updater.invokeImpl = (cmd) => (cmd === 'open_release_page' ? Promise.resolve({ ok: false }) : Promise.resolve(null))
    store.openDownloadPage()
    await new Promise((r) => setTimeout(r, 0))
    expect(toaster.calls).toHaveLength(1)
  })

  it('toasts on a rejection', async () => {
    toaster.calls.length = 0
    updater.invokeImpl = () => Promise.reject(new Error('no opener'))
    store.openDownloadPage()
    await new Promise((r) => setTimeout(r, 0))
    expect(toaster.calls).toHaveLength(1)
  })

  it('does nothing outside tauri', async () => {
    toaster.calls.length = 0
    updater.tauriEnabled = false
    store.openDownloadPage()
    await new Promise((r) => setTimeout(r, 0))
    expect(updater.invokeCalls).toHaveLength(0)
    expect(toaster.calls).toHaveLength(0)
  })
})
