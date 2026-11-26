// I/O: the delivery-pr rows of one release (SPEC-feature-delivery §3, §4, plan D7). After the release's
// defect rows, its defect keys are searched in PR titles: settled defects come from the cache, the rest
// in batches of 5, one paced `gh search prs` at a time. Never throws:
// - a gh failure (403, 429, timeout, anything) stops further searches for this read: one warning names
//   how many keys were not searched; rows found so far are kept;
// - a key not searched emits its cached PRs, else its stored ledger rows, so a partial read never
//   retires the PR rows of a key it did not search;
// - when the read is partial (a key not searched, or the Jira part partial), stored PR rows of keys this
//   read did not cover are carried too. A complete read carries nothing, so it retires what it no
//   longer sees.
// - T5: then the comments of the closed MOSS PRs not read yet (closeCommentsRead.mjs); a failed read is a
//   warning too, and that PR's closeComment is null until a later read succeeds.
import { callJson } from '../github/fetch.mjs'
import { withKnownComments } from './closeComments.mjs'
import { readCloseComments } from './closeCommentsRead.mjs'
import { cachedPrs, splitKeys, withPrs, withSearched } from './prCache.mjs'
import { prRowsOf } from './prs.mjs'
import { hitsByKey, prSearchArgs, SEARCH_LIMIT, searchBatches } from './prSearch.mjs'

const uniqueDefects = (defectRows) =>
  [...new Map(defectRows.map((r) => [r.facts.key, { key: r.facts.key, resolution: r.facts.resolution ?? null, resolutiondate: r.facts.resolutiondate ?? null }])).values()]

const START = Object.freeze({ found: new Map(), searches: 0, failure: null, warnings: [], quarantine: [], truncated: [] })

const searchOne = (run, owners) => async (acc, batch) => {
  const result = await callJson(run, prSearchArgs(batch, owners), `pr-search:${batch.join(',')}`)
  const searches = acc.searches + 1
  if (!result.ok && result.failed) return { ...acc, searches, failure: result.issue }
  if (!result.ok || !Array.isArray(result.value)) {
    return { ...acc, searches, warnings: [...acc.warnings, { code: 'GITHUB_SEARCH_MALFORMED', keys: batch.length }] }
  }
  const { byKey, quarantine } = hitsByKey(result.value, batch, owners)
  const hitLimit = result.value.length >= SEARCH_LIMIT
  const limit = hitLimit ? [{ code: 'GITHUB_SEARCH_LIMIT', keys: batch.length }] : []
  return {
    ...acc, searches, found: new Map([...acc.found, ...byKey]), warnings: [...acc.warnings, ...limit],
    quarantine: [...acc.quarantine, ...quarantine], truncated: [...acc.truncated, ...(hitLimit ? batch : [])],
  }
}

// One paced search after another; after a failure the rest are skipped. T8: the blame read reuses it.
export const searchAll = (run, pace, batches, owners) => batches.reduce(async (prev, batch) => {
  const acc = await prev
  if (acc.failure) return acc
  await pace()
  return searchOne(run, owners)(acc, batch)
}, Promise.resolve(START))

const byId = (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })
const withoutRevision = ({ revision: _revision, ...row }) => row

// Stored rows of the keys nobody covered: kept as they are (an unchanged digest writes nothing).
const carriedRows = (storedPrRows, release, covered) =>
  storedPrRows.filter((r) => r.facts?.release === release && !covered.has(r.facts?.key)).map(withoutRevision)

const failureWarning = (failure, notSearched) => (failure
  ? [{ code: 'GITHUB_SEARCH_FAILED', error: failure.detail ?? failure.reason, keysNotSearched: notSearched.length }]
  : [])

// defectRows: the release's delivery-defect rows; storedPrRows: its stored delivery-pr rows (ledger);
// cache: the PR cache; jiraComplete: the Jira part had no warning → { rows, quarantine, warnings, cache, notes }.
// The searched keys' entries go in fresh; every other key in the cache keeps its searchedAt (T5: the
// comments read now ride along with the PRs, so a closed PR's comments are read once). M1: a key whose
// search hit GITHUB_SEARCH_LIMIT may be missing PRs, so it is not cached and is searched again next read.
export const updatedCache = (cache, entries, found, truncated, readAt) => {
  const searched = new Map(entries.filter((e) => found.has(e.key) && !truncated.has(e.key)).map((e) => [e.key, e.prs]))
  return withPrs(withSearched(cache, searched, readAt), entries.filter((e) => !found.has(e.key)))
}

export const readReleasePrs = async ({ run, pace, defectRows, storedPrRows = [], cache, config, release, readAt, jiraComplete = true }) => {
  const { search, cached } = splitKeys(uniqueDefects(defectRows), cache)
  const outcome = await searchAll(run, pace, searchBatches(search), config.githubOwners)
  const notSearched = search.filter((key) => !outcome.found.has(key))
  const fallback = notSearched.map((key) => ({ key, prs: cachedPrs(cache, key) })).filter((e) => e.prs)
  const found = [...withKnownComments(outcome.found, cache)].map(([key, prs]) => ({ key, prs }))
  const comments = await readCloseComments({ run, entries: [...found, ...cached, ...fallback], mossLogin: config.mossLogin })
  const { entries } = comments
  const fresh = prRowsOf(entries, { release, config, readAt })
  const partial = notSearched.length > 0 || !jiraComplete
  const carried = partial ? carriedRows(storedPrRows, release, new Set(entries.map((e) => e.key))) : []
  const rows = [...fresh, ...carried].sort(byId)
  return {
    rows,
    quarantine: outcome.quarantine,
    warnings: [...failureWarning(outcome.failure, notSearched), ...outcome.warnings, ...comments.warnings],
    cache: updatedCache(cache, entries, outcome.found, new Set(outcome.truncated), readAt),
    notes: {
      searches: outcome.searches, keysSearched: outcome.found.size, keysFromCache: cached.length, keysNotSearched: notSearched.length,
      prRows: rows.length, carried: carried.length, commentsRead: comments.read, commentsFailed: comments.failed,
    },
  }
}
