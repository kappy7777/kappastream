// On a case-insensitive file system (Windows, macOS) './settings.svelte' is the
// file Settings.svelte, not the module settings.svelte.ts, and the build there
// fails while it passes here. Such an import has to spell out the extension.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

const SRC = resolve(process.cwd(), 'src')
const FILES = filesUnder(SRC)
const EXACT = new Set(FILES)
const ANY_CASE = new Map(FILES.map((f) => [f.toLowerCase(), f]))

// `import type` is gone before anything resolves it, an inline `type` is not.
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]/g

/** The imports of one file that mean another file where case does not count. */
function clashes(file: string, text: string): string[] {
  return [...text.matchAll(IMPORT)]
    .map((m) => m[1] ?? m[2])
    .filter((spec) => {
      const path = resolve(dirname(file), spec)
      return !EXACT.has(path) && ANY_CASE.has(path.toLowerCase())
    })
    .map((spec) => `${basename(file)}: ${spec}`)
}

describe('imports on a case-insensitive file system', () => {
  it('finds the ones that would hit another file', () => {
    const at = join(SRC, 'lib', 'Any.svelte')
    expect(clashes(at, "import { settings } from './settings.svelte'")).toHaveLength(1)
    expect(clashes(at, "import { settings, type ThemeMotion } from './settings.svelte'")).toHaveLength(1)
    expect(clashes(at, "const m = await import('./settings.svelte')")).toHaveLength(1)
    expect(clashes(at, "import type { ThemeMotion } from './settings.svelte'")).toEqual([])
    expect(clashes(at, "import { settings } from './settings.svelte.ts'")).toEqual([])
  })

  it('has none in the app', () => {
    const app = FILES.filter((f) => /\.(?:ts|svelte)$/.test(f) && !/\.test\.ts$/.test(f))
    expect(app.flatMap((f) => clashes(f, readFileSync(f, 'utf8')))).toEqual([])
  })
})
