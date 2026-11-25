// The delivery PR cache (SPEC-feature-delivery §3 incremental GitHub reads, plan D7):
// <data dir>/cache/delivery-prs.json = { version: 1, keys: { <defect key>: { searchedAt, prs: [record] } } }.
// A defect is settled when it has a resolution, none of its cached PRs is open, and its entry was searched
// at or after the defect's resolutiondate (H1: a fix PR may come after a search that predates the
// resolution); a settled defect's PRs are reused and it is not searched again. A record is re-validated on
// load (S2: repo owner/name, a positive PR number); a bad record drops its entry, so the key is searched
// again. The pure part decides; loadPrCache / savePrCache are the I/O.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { REPO_RE } from './prSearch.mjs'

const VERSION = 1
export const emptyCache = () => ({ version: VERSION, keys: {} })

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
// T5: closeComment, when present, is null or { author, createdAt, body } (closeComments.mjs).
const isComment = (c) => c === null || (isObject(c) && typeof c.author === 'string' && typeof c.body === 'string' && (c.createdAt === null || typeof c.createdAt === 'string'))
const isRecord = (p) => isObject(p) && typeof p.repo === 'string' && REPO_RE.test(p.repo) && Number.isInteger(p.number) && p.number > 0 && typeof p.state === 'string'
  && typeof p.createdAt === 'string' && typeof p.author === 'string' && Array.isArray(p.labels)
  && (!Object.hasOwn(p, 'closeComment') || isComment(p.closeComment))
const isEntry = (entry) => isObject(entry) && Array.isArray(entry.prs) && entry.prs.every(isRecord)

const entryOf = (cache, key) => (Object.hasOwn(cache?.keys ?? {}, key) ? cache.keys[key] : null)

const instant = (value) => (typeof value === 'string' ? Date.parse(value) : Number.NaN)
const searchedSince = (entry, resolutiondate) => instant(entry.searchedAt) >= instant(resolutiondate)

export const isSettled = (resolution, entry, resolutiondate) => Boolean(resolution) && isEntry(entry)
  && searchedSince(entry, resolutiondate) && entry.prs.every((p) => p.state !== 'open')

const settled = (cache) => (d) => isSettled(d.resolution, entryOf(cache, d.key), d.resolutiondate)

// defects: [{ key, resolution, resolutiondate }] → { search: [key], cached: [{ key, prs }] }, both in input order.
export const splitKeys = (defects, cache) => ({
  search: defects.filter((d) => !settled(cache)(d)).map((d) => d.key),
  cached: defects.filter(settled(cache)).map((d) => ({ key: d.key, prs: entryOf(cache, d.key).prs })),
})

// The cached PRs of a key, or null when it has no usable entry.
export const cachedPrs = (cache, key) => {
  const entry = entryOf(cache, key)
  return isEntry(entry) ? entry.prs : null
}

// found: Map key → [record] for the keys searched now. A new cache; the input is not changed.
export const withSearched = (cache, found, searchedAt) => ({
  version: VERSION,
  keys: { ...cache.keys, ...Object.fromEntries([...found].map(([key, prs]) => [key, { searchedAt, prs }])) },
})

// entries: [{ key, prs }] of keys not searched now (T5: their PRs gained comments). Only keys already
// cached are updated, each keeping its searchedAt. A new cache; the input is not changed.
export const withPrs = (cache, entries) => ({
  version: VERSION,
  keys: { ...cache.keys, ...Object.fromEntries(entries.filter((e) => Object.hasOwn(cache.keys, e.key)).map((e) => [e.key, { ...cache.keys[e.key], prs: e.prs }])) },
})

const sanitized = (raw) => {
  if (!isObject(raw) || !isObject(raw.keys)) return emptyCache()
  return { version: VERSION, keys: Object.fromEntries(Object.entries(raw.keys).filter(([, entry]) => isEntry(entry))) }
}

export const loadPrCache = (path) => {
  if (!existsSync(path)) return emptyCache()
  try { return sanitized(JSON.parse(readFileSync(path, 'utf8'))) } catch { return emptyCache() }
}

export const savePrCache = (path, cache) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, `${JSON.stringify(cache)}\n`)
  renameSync(`${path}.tmp`, path)
}
