// The PR title cache of the causation reader (SPEC-feature-delivery §5.3 method 1): <data dir>/cache/
// delivery-pr-titles.json = { version: 1, prs: { 'owner/repo#n': { title, readAt } } }, next to the delivery
// PR cache. A title is read once; a failed read is not cached, so the next collect tries again.
// The pure part decides; loadTitleCache / saveTitleCache are the I/O (a bad file is an empty cache).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const VERSION = 1
export const emptyTitles = () => ({ version: VERSION, prs: {} })

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isEntry = (entry) => isObject(entry) && typeof entry.title === 'string'

export const titleRef = ({ repo, number }) => `${repo}#${number}`
export const cachedTitle = (cache, pr) => (Object.hasOwn(cache.prs, titleRef(pr)) ? cache.prs[titleRef(pr)].title : null)

// read: Map ref → title (successful reads only). A new cache; the input is not changed.
export const withTitles = (cache, read, readAt) => ({
  version: VERSION,
  prs: { ...cache.prs, ...Object.fromEntries([...read].map(([ref, title]) => [ref, { title, readAt }])) },
})

const sanitized = (raw) => (isObject(raw) && isObject(raw.prs)
  ? { version: VERSION, prs: Object.fromEntries(Object.entries(raw.prs).filter(([, entry]) => isEntry(entry))) }
  : emptyTitles())

export const loadTitleCache = (path) => {
  if (!path || !existsSync(path)) return emptyTitles()
  try { return sanitized(JSON.parse(readFileSync(path, 'utf8'))) } catch { return emptyTitles() }
}

export const saveTitleCache = (path, cache) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, `${JSON.stringify(cache)}\n`)
  renameSync(`${path}.tmp`, path)
}
