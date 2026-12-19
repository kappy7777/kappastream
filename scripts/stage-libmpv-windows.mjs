#!/usr/bin/env node
// Stages libmpv for a Windows build in src-tauri/mpv-staging/ (gitignored):
//
//   libmpv-2.dll  shipped next to the app's executable by
//                 tauri.windows.conf.json
//   mpv.lib       the import library the linker resolves libmpv2-sys against
//                 (src-tauri/build.rs)
//
//   node scripts/stage-libmpv-windows.mjs
//
// Windows has no system libmpv, so the build takes the one pinned in
// packaging/windows/libmpv.json, with FFmpeg and everything else linked in.
// Old builds are removed upstream after a while. When the download answers
// 404, move the pin to a newer release, its hash included.
//
// The archive only has an import library for GCC. The one for MSVC is made
// from the DLL's own export list with dumpbin and lib, which come with the
// Visual Studio C++ build tools like the linker itself.
//
// No dependencies: plain Node (>=20), run from anywhere in the repo.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DLL = 'libmpv-2.dll'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const pin = JSON.parse(readFileSync(join(repo, 'packaging/windows/libmpv.json'), 'utf8'))
const staging = join(repo, 'src-tauri/mpv-staging')
// Written last, so a copy that was cut short never counts as staged.
const stamp = join(staging, 'sha256')

function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

/** The folder of the newest installed x64 MSVC tools. */
function msvcBin() {
  const vswhere = join(
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
    'Microsoft Visual Studio/Installer/vswhere.exe',
  )
  const found = run(vswhere, [
    '-latest',
    '-products',
    '*',
    '-find',
    'VC\\Tools\\MSVC\\*\\bin\\Hostx64\\x64\\dumpbin.exe',
  ])
  const newest = found.trim().split(/\r?\n/).at(-1)
  if (!newest) throw new Error('no Visual Studio C++ build tools found')
  return dirname(newest)
}

/** The names in a `dumpbin /exports` listing: rows of ordinal, hint, RVA, name. */
function exportedNames(listing) {
  return [...listing.matchAll(/^\s+\d+\s+[0-9A-F]+\s+[0-9A-F]{8}\s+(mpv_\w+)/gim)].map((row) => row[1])
}

async function main() {
  if (process.platform !== 'win32') throw new Error('only Windows builds need a staged libmpv')
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === pin.sha256) {
    console.log(`libmpv is already staged (${pin.archive})`)
    return
  }

  const response = await fetch(pin.url)
  if (!response.ok) throw new Error(`${pin.url}: HTTP ${response.status}`)
  const archive = Buffer.from(await response.arrayBuffer())
  const sha256 = createHash('sha256').update(archive).digest('hex')
  if (sha256 !== pin.sha256) throw new Error(`${pin.archive} has sha256 ${sha256}, pinned is ${pin.sha256}`)

  const work = mkdtempSync(join(tmpdir(), 'libmpv-'))
  try {
    const archivePath = join(work, pin.archive)
    writeFileSync(archivePath, archive)
    // Windows' own tar reads 7z. By full path: under Git's shell a GNU tar
    // comes first, which does not.
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe')
    run(tar, ['-xf', archivePath, '-C', work, DLL])

    const bin = msvcBin()
    const names = exportedNames(run(join(bin, 'dumpbin.exe'), ['/exports', join(work, DLL)]))
    if (!names.includes('mpv_create')) throw new Error(`no mpv functions found in the export list of ${DLL}`)
    const definition = join(work, 'mpv.def')
    writeFileSync(definition, [`LIBRARY ${DLL}`, 'EXPORTS', ...names, ''].join('\r\n'))
    run(join(bin, 'lib.exe'), [`/def:${definition}`, '/machine:x64', `/out:${join(work, 'mpv.lib')}`])

    rmSync(staging, { recursive: true, force: true })
    mkdirSync(staging, { recursive: true })
    for (const name of [DLL, 'mpv.lib']) copyFileSync(join(work, name), join(staging, name))
    writeFileSync(stamp, pin.sha256)
    console.log(`staged libmpv (${pin.archive}, ${names.length} functions)`)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(`stage-libmpv-windows: ${error.message}${error.cause ? ` (${error.cause.message})` : ''}`)
  process.exit(1)
})
