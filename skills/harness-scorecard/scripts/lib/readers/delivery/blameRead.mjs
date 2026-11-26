// I/O: the delivery-blame rows of one release (SPEC-feature-delivery § 15, attribution method 3). Population: the
// release's customer defects with a resolution that are not family defects. Their keys go through the delivery PR
// search and cache (prsRead.mjs: paced, 5 keys a search, settled keys reused); each merged fix PR (at most 5 a
// defect, oldest merge first) is blamed once (blameFix.mjs, cached per PR in delivery-blame.json). Never throws:
// - a failed search or a failed fix PR is one GITHUB_BLAME_FAILED warning; the defects it touches keep their
//   stored rows; a rate limit stops the PRs not started yet (counted as fixPrsNotRead);
// - a partial Jira read also carries the stored rows of defects this read did not cover.
import { blameRow } from './blame.mjs'
import { cachedFix, fixRef, withFixes } from './blameCache.mjs'
import { blameFix } from './blameFix.mjs'
import { splitKeys } from './prCache.mjs'
import { searchAll, updatedCache } from './prsRead.mjs'
import { searchBatches } from './prSearch.mjs'

// One fix PR at a time, each GraphQL call through the blame pacer (2026-11-26: 2 at once with no gap hit
// GitHub's secondary rate limit after ~60 PRs).
export const BLAME_CONCURRENCY = 1
export const MAX_FIX_PRS = 5

const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const withoutRevision = ({ revision: _revision, ...row }) => row

export const blamePopulation = (customerRows, familyDefectKeys) =>
  [...new Map(customerRows.filter((r) => r.lane === 'delivery-customer' && r.facts?.resolution && !familyDefectKeys.has(r.facts.key))
    .map((r) => [r.facts.key, { key: r.facts.key, created: r.facts.created ?? null, resolution: r.facts.resolution, resolutiondate: r.facts.resolutiondate ?? null }])).values()]
    .sort((a, b) => byKey(a.key, b.key))

const mergedAt = (pr) => Date.parse(pr.closedAt ?? '') || 0
export const fixPrsOf = (prs) => prs.filter((p) => p.state === 'merged').sort((a, b) => mergedAt(a) - mergedAt(b) || fixRef(a).localeCompare(fixRef(b))).slice(0, MAX_FIX_PRS)

// A chunk at a time; after a rate limit the PRs not started yet are not read.
const blameAll = (run, blamePace, prs, concurrency) => Array.from({ length: Math.ceil(prs.length / concurrency) }, (_, i) => prs.slice(i * concurrency, (i + 1) * concurrency))
  .reduce(async (prev, part) => {
    const acc = await prev
    if (acc.stopped) return acc
    const results = await Promise.all(part.map(async (pr) => [fixRef(pr), await blameFix(run, pr, blamePace)]))
    return { stopped: results.some(([, r]) => !r.ok && r.rateLimited), results: new Map([...acc.results, ...results]) }
  }, Promise.resolve({ stopped: false, results: new Map() }))

const failureWarning = ({ defectsNotBlamed, fixPrsFailed, fixPrsNotRead, error }) =>
  (defectsNotBlamed || fixPrsFailed ? [{ code: 'GITHUB_BLAME_FAILED', defectsNotBlamed, fixPrsFailed, ...(fixPrsNotRead ? { fixPrsNotRead } : {}), error }] : [])

// Settled cache entries and this read's searches only. A key a failed search did not reach has no PRs here, so it
// keeps its stored row: an unsettled cache entry (searched before the resolution, or with an open PR) is never
// used to rebuild a row (review H1, 2026-11-26). Records outside githubOwners are dropped.
const knownPrs = (cached, outcome, owners) => new Map([...cached.map((e) => [e.key, e.prs]), ...outcome.found]
  .map(([key, prs]) => [key, prs.filter((p) => owners.includes(String(p.repo).split('/')[0]))]))

const storedOf = (storedBlameRows, release) => new Map(storedBlameRows.filter((r) => r.facts?.release === release).map((r) => [r.facts.defectKey, withoutRevision(r)]))

const noPace = async () => {}

// One defect → its fresh row, or null when a search or a fix PR it needs failed.
const freshRow = ({ defect, prs, resultOf, release, readAt }) => {
  if (!prs) return null
  const fixes = fixPrsOf(prs).map(resultOf)
  return fixes.every(Boolean) ? blameRow({ defect, release, fixes, readAt }) : null
}

const NO_SEARCH = Object.freeze({ found: new Map(), searches: 0, failure: null, warnings: [], quarantine: [], truncated: [] })

// The defects' PR records: settled keys from the cache, the rest searched (a key not searched falls back to its cache).
const findPrs = async ({ run, pace, defects, prCache, config, readAt }) => {
  const { search, cached } = splitKeys(defects, prCache)
  const outcome = search.length ? await searchAll(run, pace, searchBatches(search), config.githubOwners) : NO_SEARCH
  const found = [...outcome.found].map(([key, prs]) => ({ key, prs }))
  return {
    outcome, cached: cached.length, prsByKey: knownPrs(cached, outcome, config.githubOwners),
    prCache: updatedCache(prCache, found, outcome.found, new Set(outcome.truncated), readAt),
  }
}

// Fresh rows, then the stored rows of defects whose search or fix PR failed (and, after a partial Jira read,
// of defects this read did not cover).
const assembleRows = ({ defects, prsByKey, resultOf, stored, release, readAt, jiraComplete }) => {
  const fresh = defects.map((defect) => ({ defect, row: freshRow({ defect, prs: prsByKey.get(defect.key), resultOf, release, readAt }) }))
  const carriedFailed = fresh.filter((f) => !f.row && stored.has(f.defect.key)).map((f) => stored.get(f.defect.key))
  const covered = new Set(defects.map((d) => d.key))
  const carriedPartial = jiraComplete ? [] : [...stored.values()].filter((r) => !covered.has(r.facts.defectKey))
  const rows = [...fresh.map((f) => f.row).filter(Boolean), ...carriedFailed, ...carriedPartial].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
  return { rows, notBlamed: fresh.filter((f) => !f.row).length, carried: carriedFailed.length + carriedPartial.length }
}

// blamePace: awaited before every GraphQL call (index.mjs: a pacer with BLAME_GAP_MS); none in pure tests.
export const readReleaseBlame = async ({ run, pace, blamePace = noPace, customerRows, familyDefectKeys, storedBlameRows = [], prCache, blameCache, config, release, readAt, jiraComplete = true, concurrency = BLAME_CONCURRENCY }) => {
  const defects = blamePopulation(customerRows, familyDefectKeys)
  const prs = await findPrs({ run, pace, defects, prCache, config, readAt })
  const unique = [...new Map([...prs.prsByKey.values()].flatMap(fixPrsOf).map((pr) => [fixRef(pr), pr])).values()]
  const toRead = unique.filter((pr) => !cachedFix(blameCache, pr))
  const { results } = await blameAll(run, blamePace, toRead, concurrency)
  const resultOf = (pr) => cachedFix(blameCache, pr) ?? (results.get(fixRef(pr))?.ok ? results.get(fixRef(pr)).value : null)
  const assembled = assembleRows({ defects, prsByKey: prs.prsByKey, resultOf, stored: storedOf(storedBlameRows, release), release, readAt, jiraComplete })
  const failedPrs = [...results.values()].filter((r) => !r.ok)
  const notRead = toRead.length - results.size
  const error = prs.outcome.failure ? (prs.outcome.failure.detail ?? prs.outcome.failure.reason) : failedPrs[0]?.error ?? null
  return {
    rows: assembled.rows, quarantine: prs.outcome.quarantine,
    warnings: [...failureWarning({ defectsNotBlamed: assembled.notBlamed, fixPrsFailed: failedPrs.length, fixPrsNotRead: notRead, error }), ...prs.outcome.warnings],
    prCache: prs.prCache,
    blameCache: withFixes(blameCache, [...results.values()].filter((r) => r.ok).map((r) => r.value), readAt),
    notes: {
      defects: defects.length, searches: prs.outcome.searches, keysFromCache: prs.cached, fixPrs: unique.length, fixPrsFromCache: unique.length - toRead.length,
      fixPrsFailed: failedPrs.length, fixPrsNotRead: notRead, rows: assembled.rows.length, carried: assembled.carried,
    },
  }
}
