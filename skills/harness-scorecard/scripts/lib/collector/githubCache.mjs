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

// Backfill: a cached PR whose first CI run was never read (a head-commit value from before first-run
// reads, or commits unreadable) is re-read until it has one. A pending first run is re-read only
// while the PR is still moving, so an old PR with no checks at all is not scanned every collect.
const needsFirstCi = (p) => p.firstCiFrom !== 'first-run'

// Positive evidence stays; a zero result is re-checked once it is a day old (a fix PR may merge later).
const keptEvidence = (evidence, asOf) =>
  Object.fromEntries(Object.entries(evidence ?? {}).filter(([, e]) => e.mergedPrs > 0 || daysBetween(e.checkedAt, asOf) < ZERO_EVIDENCE_MAX_AGE_DAYS))

// A settled first-run verdict (true / false) never changes for the same first commit, so it is
// reused; head-commit values (before first-run reads) and pending ones are read again.
const knownFirstCi = (prs) => prs.filter((p) => p.firstCiFrom === 'first-run' && typeof p.firstCiGreen === 'boolean' && p.firstCommit)
  .map((p) => ({ repo: p.repo, number: p.number, firstCommit: p.firstCommit, firstCiGreen: p.firstCiGreen }))

// The PRs author runs recorded (pr.json / task.pr_url / record-pr): fetched even when the author
// listing misses them (code review 2026-11-18; SPEC-unit-details §2.5 "the scorecard fetches that PR").
export const recordedPrTargets = (rows) => rows
  .filter((r) => r.lane === 'author-pr' && typeof r.facts?.repo === 'string' && r.facts.repo && Number.isInteger(r.facts.prNumber))
  .map((r) => ({ repo: r.facts.repo, number: r.facts.prNumber }))
const uniqueTargets = (targets) => [...new Map(targets.map((t) => [key(t), t])).values()]

export const githubInputs = (cache, asOf, recorded = []) => {
  if (!cache) return { since: null, openOrRecent: uniqueTargets(recorded), evidenceCache: {}, knownFirstCi: [] }
  return {
    since: cache.lastSuccessAt ? minusDays(cache.lastSuccessAt, OVERLAP_DAYS) : null,
    openOrRecent: uniqueTargets([...(cache.prs ?? []).filter((p) => stillMoving(p, asOf) || needsFirstCi(p)).map((p) => ({ repo: p.repo, number: p.number })), ...recorded]),
    evidenceCache: keptEvidence(cache.defectEvidence, asOf),
    knownFirstCi: knownFirstCi(cache.prs ?? []),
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
