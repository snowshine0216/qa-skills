// readGitHub: gh (read-only) → { prs, quarantine, receipts, notes, defectEvidence }. The I/O edge;
// everything after each gh call is pure. A failed PR listing (auth, network) gives an `error` receipt,
// never a throw; a malformed response or record is quarantined and makes the receipt `partial`.
// Joining PRs to ledger rows is the collector's settle step, not this reader's.
import { countingRunner, createGhRunner } from './ghRunner.mjs'
import { listRepo, mapLimit, prFiles, revertCandidates, searchKey, viewPr } from './fetch.mjs'
import { cachedEvidence, evidenceFor, keysToSearch } from './evidence.mjs'
import { firstCiOf, knownIndex } from './firstCi.mjs'
import { createdOnOrAfter, prFacts, validatePrRecord } from './prs.mjs'
import { AUTHOR, PRIMARY_REPO, REPOS } from './queries.mjs'
import { revertOf } from './revert.mjs'
import { scanPrFiles } from './risky.mjs'
import { buildReceipt, summarize } from './receipt.mjs'

// gh search allows 30 requests a minute; one key per 2.1 s stays under it.
const SEARCH_PAUSE_MS = 2100
const FILES_CONCURRENCY = 6
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const targetOf = (item) => (typeof item === 'number' ? { repo: PRIMARY_REPO, number: item } : { repo: item.repo, number: item.number })
const sameTarget = (a) => (b) => a.repo === b.repo && a.number === b.number

const listAll = async (run, repos, scope) => {
  const lists = []
  for (const { repo } of repos) {
    const result = await listRepo(run, { ...scope, repo })
    if (!result.ok && result.failed) return { error: result.issue }
    lists.push(result.ok ? { records: result.value.map((record) => ({ repo, record })) } : { issue: result.issue })
  }
  return { records: lists.flatMap((l) => l.records ?? []), quarantine: lists.flatMap((l) => (l.issue ? [l.issue] : [])) }
}

const rereadMissing = async (run, openOrRecent, records) => {
  const listed = records.map(({ repo, record }) => ({ repo, number: record.number }))
  const missing = openOrRecent.map(targetOf).filter((t, i, all) => !listed.some(sameTarget(t)) && all.findIndex(sameTarget(t)) === i)
  const results = await mapLimit(missing, FILES_CONCURRENCY, (target) => viewPr(run, target).then((r) => ({ target, r })))
  return {
    records: results.filter(({ r }) => r.ok).map(({ target, r }) => ({ repo: target.repo, record: r.value })),
    quarantine: results.filter(({ r }) => !r.ok).map(({ r }) => r.issue),
  }
}

const validated = (records, cutoff) => {
  const checks = records.map((item) => ({ ...item, check: validatePrRecord(item.record) }))
  return {
    valid: checks.filter((c) => c.check.ok && createdOnOrAfter(cutoff)(c.record)),
    quarantine: checks.filter((c) => !c.check.ok)
      .map((c) => ({ ref: `pr:${c.repo}#${c.record?.number ?? '?'}`, reason: c.check.reason, detail: null })),
  }
}

const revertsByRepo = async (run, repos, cutoff) => {
  const entries = await mapLimit(repos, FILES_CONCURRENCY, async (repo) => [repo, await revertCandidates(run, { repo, cutoff })])
  return {
    candidates: Object.fromEntries(entries.map(([repo, r]) => [repo, r.ok ? r.value : []])),
    warnings: entries.filter(([, r]) => !r.ok).map(([, r]) => r.issue),
  }
}

const withFiles = async (run, items) => {
  const results = await mapLimit(items, FILES_CONCURRENCY, (item) => prFiles(run, { repo: item.repo, number: item.record.number }))
  return {
    scans: results.map((r) => (r.ok ? scanPrFiles(r.value) : { files: null, risky: null })),
    quarantine: results.filter((r) => !r.ok).map((r) => r.issue),
  }
}

const searchEvidence = async (run, keys, pause, readAt) => {
  const found = []
  for (const [index, key] of keys.entries()) {
    if (index > 0) await pause()
    found.push({ key, result: await searchKey(run, key) })
  }
  return {
    evidence: Object.fromEntries(found.filter(({ result }) => result.ok).map(({ key, result }) => [key, evidenceFor(key, result.value, readAt)])),
    warnings: found.filter(({ result }) => !result.ok).map(({ result }) => result.issue),
  }
}

const withFirstCi = async (run, items, known) => {
  const results = await mapLimit(items, FILES_CONCURRENCY, (item) => firstCiOf(run, item, known))
  return { facts: results.map((r) => r.facts), warnings: results.filter((r) => r.warning).map((r) => r.warning) }
}

const assemble = (items, scans, ci, candidates) => items.map((item, index) => ({
  ...prFacts(item.record, item.repo),
  ...ci[index],
  reverted: revertOf(item.record, candidates[item.repo] ?? []),
  ...scans[index],
}))

export const readGitHub = async ({
  readAt = new Date().toISOString(), cutoff = '2026-10-01', defectKeys = [], evidenceCache = {}, since = null,
  openOrRecent = [], knownFirstCi = [], run = createGhRunner(), pause = () => sleep(SEARCH_PAUSE_MS), repos = REPOS, author = AUTHOR,
} = {}) => {
  const startedAt = new Date().toISOString()
  const gh = countingRunner(run)
  const finish = (result) => ({
    prs: result.prs, quarantine: result.quarantine, defectEvidence: result.defectEvidence,
    notes: { ...summarize(result), ghCalls: gh.count() },
    receipts: [buildReceipt({ ...result, startedAt, finishedAt: new Date().toISOString(), ghCalls: gh.count() })],
  })
  const listed = await listAll(gh.run, repos, { author, cutoff, since })
  if (listed.error) return finish({ prs: [], quarantine: [], warnings: [], defectEvidence: {}, error: listed.error.detail })
  const reread = await rereadMissing(gh.run, openOrRecent, listed.records)
  const { valid, quarantine: invalid } = validated([...listed.records, ...reread.records], cutoff)
  const reverts = await revertsByRepo(gh.run, [...new Set(valid.map((v) => v.repo))], cutoff)
  const files = await withFiles(gh.run, valid)
  const ci = await withFirstCi(gh.run, valid, knownIndex(knownFirstCi))
  const search = await searchEvidence(gh.run, keysToSearch(defectKeys, evidenceCache), pause, readAt)
  return finish({
    prs: assemble(valid, files.scans, ci.facts, reverts.candidates),
    quarantine: [...listed.quarantine, ...reread.quarantine, ...invalid, ...files.quarantine],
    warnings: [...reverts.warnings, ...ci.warnings, ...search.warnings],
    defectEvidence: { ...cachedEvidence(defectKeys, evidenceCache), ...search.evidence },
    searchedKeys: keysToSearch(defectKeys, evidenceCache).length,
    error: null,
  })
}
