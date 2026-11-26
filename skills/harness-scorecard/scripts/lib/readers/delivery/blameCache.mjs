// The blame cache (SPEC-feature-delivery § 15.4): <data dir>/cache/delivery-blame.json =
// { version: 3, prs: { 'owner/repo#n': { readAt, result } } }, one entry per merged fix PR (its blame never
// changes). A failed blame is not cached, so the next collect tries again. A bad entry is dropped on load.
// The pure part decides; loadBlameCache / saveBlameCache are the I/O (a bad file is an empty cache).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { REPO_RE } from './prSearch.mjs'

// 2: SZZ lines only (removed or replaced; 2026-11-26). 3: a keyless PR title gives way to a keyed one or the
// headline. A cache of another version is dropped whole.
const VERSION = 3
export const emptyBlameCache = () => ({ version: VERSION, prs: {} })

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/
const isText = (v) => v === null || typeof v === 'string'
const isChange = (c) => isObject(c) && typeof c.repo === 'string' && typeof c.commit === 'string' && Number.isInteger(c.lines)
  && (c.number === null || (Number.isInteger(c.number) && c.number > 0)) && isText(c.title) && isText(c.committedAt)
  && Array.isArray(c.keys) && c.keys.every((k) => typeof k === 'string' && KEY_RE.test(k))
const isResult = (r) => isObject(r) && REPO_RE.test(r.repo ?? '') && Number.isInteger(r.number) && r.number > 0
  && typeof r.base === 'string' && Number.isInteger(r.files) && Number.isInteger(r.lines) && isObject(r.skipped)
  && Array.isArray(r.changes) && r.changes.every(isChange)
const isEntry = (entry) => isObject(entry) && isResult(entry.result)
export const fixRef = ({ repo, number }) => `${repo}#${number}`

export const cachedFix = (cache, pr) => (Object.hasOwn(cache.prs, fixRef(pr)) ? cache.prs[fixRef(pr)].result : null)

// results: complete fix PR results. A new cache; the input is not changed.
export const withFixes = (cache, results, readAt) => ({
  version: VERSION,
  prs: { ...cache.prs, ...Object.fromEntries(results.map((result) => [fixRef(result), { readAt, result }])) },
})

const sanitized = (raw) => (isObject(raw) && raw.version === VERSION && isObject(raw.prs)
  ? { version: VERSION, prs: Object.fromEntries(Object.entries(raw.prs).filter(([key, entry]) => isEntry(entry) && fixRef(entry.result) === key)) }
  : emptyBlameCache())

export const loadBlameCache = (path) => {
  if (!path || !existsSync(path)) return emptyBlameCache()
  try { return sanitized(JSON.parse(readFileSync(path, 'utf8'))) } catch { return emptyBlameCache() }
}

export const saveBlameCache = (path, cache) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, `${JSON.stringify(cache)}\n`)
  renameSync(`${path}.tmp`, path)
}
