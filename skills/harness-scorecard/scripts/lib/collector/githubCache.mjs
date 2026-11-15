// GitHub cache between collects (output/harness-scorecard/cache/github.json). The pure part decides
// what to re-read; the I/O part loads and saves the file. Incremental reads keep every PR that the
// settle step needs, because the cache holds all PR records seen so far.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const RECENT_DAYS = 14
const OVERLAP_DAYS = 2
const ZERO_EVIDENCE_MAX_AGE_DAYS = 1
const key = (p) => `${p.repo}#${p.number}`
const daysBetween = (fromIso, toDate) => (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(fromIso)) / 86400000
const minusDays = (iso, n) => new Date(Date.parse(iso) - n * 86400000).toISOString().slice(0, 10)

export const mergePrs = (cached = [], fresh = []) => {
  const byKey = new Map([...cached, ...fresh].map((p) => [key(p), p]))
  return [...byKey.values()].sort((a, b) => key(a).localeCompare(key(b)))
}

const stillMoving = (p, asOf) => !p.mergedAt ? p.state === 'OPEN' : daysBetween(p.mergedAt, asOf) < RECENT_DAYS

// Positive evidence stays; a zero result is re-checked once it is a day old (a fix PR may merge later).
const keptEvidence = (evidence, asOf) =>
  Object.fromEntries(Object.entries(evidence ?? {}).filter(([, e]) => e.mergedPrs > 0 || daysBetween(e.checkedAt, asOf) < ZERO_EVIDENCE_MAX_AGE_DAYS))

export const githubInputs = (cache, asOf) => {
  if (!cache) return { since: null, openOrRecent: [], evidenceCache: {} }
  return {
    since: cache.lastSuccessAt ? minusDays(cache.lastSuccessAt, OVERLAP_DAYS) : null,
    openOrRecent: (cache.prs ?? []).filter((p) => stillMoving(p, asOf)).map((p) => ({ repo: p.repo, number: p.number })),
    evidenceCache: keptEvidence(cache.defectEvidence, asOf),
  }
}

export const loadGithubCache = (path) => {
  if (!existsSync(path)) return null
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

export const saveGithubCache = (path, cache) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, `${JSON.stringify(cache)}\n`)
  renameSync(`${path}.tmp`, path)
}
