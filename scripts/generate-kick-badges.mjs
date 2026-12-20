#!/usr/bin/env node
// Regenerates public/kick-badges/ — Kick's own drawings of its standard chat
// badges (moderator, VIP, gift tiers, …).
//
// WHY A SNAPSHOT: a Kick message names a standard badge only by its kind, and
// no Kick route lists the artwork; the drawings are part of the website's
// code. Badges that do have an address (levels, events, a channel's own
// subscriber badges) are not here: the app takes those from the message or the
// channel, so they are always current.
//
// WHEN TO RUN: manually, by a developer, before a release. Output is
// committed; never run at build time or in CI, which must not depend on
// kick.com being reachable. DO NOT HAND-EDIT the output — re-run:
//   node scripts/generate-kick-badges.mjs
//
// The website's code is searched as text and never executed. Each drawing is
// checked against a list of plain shape elements and attributes, so a file
// written here cannot hold script or load anything.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:http2'

const PAGE_HOST = 'https://kick.com'
const CODE_HOST = 'https://assets.kick.com'
const OUT_DIR = new URL('../public/kick-badges/', import.meta.url)
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'
const PARALLEL = 4

// Name in Kick's code → file name, which is the badge kind in a message.
const BADGES = {
  HostBadge: 'broadcaster',
  ModeratorBadge: 'moderator',
  VIPBadge: 'vip',
  OGBadge: 'og',
  FounderBadge: 'founder',
  SubscriberBadge: 'subscriber',
  VerifiedBadge: 'verified',
  StaffBadge: 'staff',
  SidekickBadge: 'sidekick',
  BotBadge: 'bot',
}
// The gifter badge changes with the number of gifts: Gift1, Gift5, …
const GIFT_TIERS = [
  1, 5, 10, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000,
  2000, 3000, 4000, 5000,
]
for (const n of GIFT_TIERS) BADGES[`Gift${n}`] = `sub_gifter-${n}`

const TAGS = new Set(
  'path rect circle ellipse polygon g defs use clipPath mask linearGradient radialGradient stop image pattern'.split(
    ' ',
  ),
)
const ATTRIBUTE =
  /^(?:id|d|fill|stroke|opacity|transform|offset|points|preserveAspectRatio|gradientUnits|gradientTransform|clipPathUnits|clipPath|maskUnits|patternUnits|patternContentUnits|patternTransform|spreadMethod|viewBox|width|height|x|y|[xy][12]|r|[rfc][xy]|fr|(?:fill|stroke|stop|clip|mask)-[a-z-]+|mask|style)$/

/** Throws unless the markup is nothing but shapes. */
function checkDrawing(name, body) {
  const tags = [...body.matchAll(/<\/?([\w:-]+)([^>]*)>/g)]
  // Text, a comment or a tag this pattern does not know would be missing here.
  if (tags.map(([text]) => text).join('') !== body) throw new Error(`${name}: more than plain tags`)
  for (const [, tag, attributes] of tags) {
    if (!TAGS.has(tag)) throw new Error(`${name}: unexpected <${tag}>`)
    for (const [, key, value] of attributes.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      const local = key === 'xlink:href' || key === 'href'
      if (local ? !/^(?:#[\w-]+|data:image\/(?:png|jpeg|webp);base64,[\w+/=]+)$/.test(value) : !ATTRIBUTE.test(key)) {
        throw new Error(`${name}: unexpected ${key}="${value.slice(0, 60)}"`)
      }
      if (!local && /&|url\((?!#)/i.test(value)) throw new Error(`${name}: outside reference in ${key}`)
    }
    if (attributes.replace(/[\w:-]+="[^"]*"/g, '').replace(/[\s/]/g, '')) throw new Error(`${name}: malformed <${tag}>`)
  }
}

/** GET over HTTP/2, the only version kick.com answers. */
function get(session, path) {
  return new Promise((resolve, reject) => {
    const req = session.request({ ':path': path, 'user-agent': USER_AGENT, accept: '*/*' })
    const chunks = []
    let status = 0
    req.setTimeout(20_000, () => req.destroy(new Error(`timeout: ${path}`)))
    req.on('response', (headers) => (status = headers[':status'] ?? 0))
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('error', reject)
    req.on('end', () => {
      if (status === 200) resolve(Buffer.concat(chunks).toString('utf8'))
      else reject(new Error(`HTTP ${status}: ${path}`))
    })
    req.end()
  })
}

function open(host) {
  const session = connect(host)
  session.on('error', () => {}) // surfaces on the requests
  return session
}

const site = open(PAGE_HOST)
const page = await get(site, '/browse').finally(() => site.close())
const queue = [...new Set(page.match(/\/main\/_next\/static\/chunks\/[\w.-]+\.js/g) ?? [])]
if (queue.length === 0) throw new Error('no code files found on the page')

const found = new Map()
const code = open(CODE_HOST)
try {
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
        if (found.size === Object.keys(BADGES).length) return
        const text = await get(code, path)
        for (const [, name, viewBox, body] of text.matchAll(/\{name:"(\w+)",viewBox:"([\d .-]+)",body:'([^'\\]*)'/g)) {
          if (Object.hasOwn(BADGES, name)) found.set(name, { viewBox, body })
        }
      }
    }),
  )
} finally {
  code.close()
}

const missing = Object.keys(BADGES).filter((name) => !found.has(name))
if (missing.length > 0) throw new Error(`not found, nothing written: ${missing.join(', ')}`)
for (const [name, { body }] of found) checkDrawing(name, body)

mkdirSync(OUT_DIR, { recursive: true })
for (const file of readdirSync(OUT_DIR)) rmSync(new URL(file, OUT_DIR))
for (const [name, { viewBox, body }] of found) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${viewBox}">${body}</svg>\n`
  writeFileSync(new URL(`${BADGES[name]}.svg`, OUT_DIR), svg)
}
console.log(`wrote ${found.size} badges`)
