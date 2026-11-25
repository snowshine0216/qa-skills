// The delivery PR search (SPEC-feature-delivery §4, plan D7). Pure. Defect keys are searched in PR titles
// with up to 5 keys ORed per query (GitHub's limit on OR terms), across every configured owner, read-only
// `gh search prs`. GitHub search also returns near misses (BCIN-108640 for BCIN-10864), so each hit is
// kept for a key only when its title carries that key as a whole token. A hit is normalized to a record:
// { repo (owner/name), number, url, author, state open | closed | merged, createdAt, closedAt, labels }.
import { chunk, KEY_RE } from '../jira/query.mjs'

export const SEARCH_BATCH = 5
export const SEARCH_LIMIT = 100
const SEARCH_FIELDS = 'repository,number,title,author,state,createdAt,closedAt,labels,url'
const STATES = new Set(['open', 'closed', 'merged'])
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/
export const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const uniqueKeys = (keys) => [...new Set(keys.filter((key) => typeof key === 'string' && KEY_RE.test(key)))].sort(byKey)

export const searchBatches = (keys) => chunk(uniqueKeys(keys), SEARCH_BATCH)

export const prSearchArgs = (batch, owners) => [
  'search', 'prs', `${batch.join(' OR ')} in:title`, ...owners.flatMap((owner) => ['--owner', owner]),
  '--json', SEARCH_FIELDS, '--limit', String(SEARCH_LIMIT),
]

// The key is not preceded by a letter or digit and not followed by a digit (BCIN-1086 ≠ BCIN-10864).
export const titleHasKey = (title, key) =>
  typeof title === 'string' && new RegExp(`(?<![A-Za-z0-9])${key.replace(/[-]/g, '\\-')}(?!\\d)`).test(title)

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isInstant = (value) => typeof value === 'string' && ISO.test(value)
const labelNames = (labels) => (Array.isArray(labels) ? labels : []).map((l) => l?.name).filter((n) => typeof n === 'string').sort()

const wellFormed = (hit) => isObject(hit) && Number.isInteger(hit.number) && hit.number > 0
  && REPO_RE.test(hit.repository?.nameWithOwner ?? '') && STATES.has(String(hit.state).toLowerCase())
  && isInstant(hit.createdAt) && (hit.closedAt == null || isInstant(hit.closedAt)) && typeof hit.title === 'string'

// A gh search hit → a record, or null when it is malformed. A deleted author is GitHub's "ghost".
export const prRecord = (hit) => {
  if (!wellFormed(hit)) return null
  const repo = hit.repository.nameWithOwner
  return {
    repo, number: hit.number, url: typeof hit.url === 'string' ? hit.url : `https://github.com/${repo}/pull/${hit.number}`,
    author: typeof hit.author?.login === 'string' ? hit.author.login : 'ghost', state: hit.state.toLowerCase(),
    createdAt: hit.createdAt, closedAt: hit.closedAt ?? null, labels: labelNames(hit.labels),
  }
}

const badHit = (hit) => ({ ref: `github:${hit?.repository?.nameWithOwner ?? 'unknown'}#${Number.isInteger(hit?.number) ? hit.number : '?'}`, reason: 'BAD_PR', detail: null })
const ownedBy = (owners) => (record) => owners.includes(record.repo.split('/')[0])
const byPr = (a, b) => a.repo.localeCompare(b.repo) || a.number - b.number

// hits: one search's results; batch: its keys → { byKey: Map key → [record] (every key, [] when none), quarantine }.
export const hitsByKey = (hits, batch, owners) => {
  const parsed = hits.map((hit) => ({ hit, record: prRecord(hit) }))
  const kept = parsed.filter((p) => p.record && ownedBy(owners)(p.record))
  return {
    byKey: new Map(batch.map((key) => [key, kept.filter((p) => titleHasKey(p.hit.title, key)).map((p) => p.record).sort(byPr)])),
    quarantine: parsed.filter((p) => !p.record).map((p) => badHit(p.hit)),
  }
}
