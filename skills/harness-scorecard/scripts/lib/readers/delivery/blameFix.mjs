// I/O: the blame of one merged fix PR (SPEC-feature-delivery § 15.3, § 15.4). Read-only gh calls through `run`:
// the PR (base, head, base branch), its merge base (compare), its files, a GraphQL blame per kept file at the
// merge base, and one GraphQL lookup per 50 blamed commits. Never throws:
// → { ok: true, value: { repo, number, url, mergedAt, base, files, lines, skipped, changes } }
// | { ok: false, error, transient, rateLimited }: the PR is not cached; a rate limit stops the release's blame read.
// pace: awaited before every GraphQL call (the blame pacer, pacer.mjs BLAME_GAP_MS).
// A file GitHub cannot blame is left out as 'not-blamed'; a blame that times out (502 / 504, a file too big to
// blame in time, 2026-11-26) is tried once more and then left out as 'blame-timeout'. A compare that is refused
// falls back to the PR's base.
import { callJson, prFiles } from '../github/fetch.mjs'
import { chunk } from '../jira/query.mjs'
import { blameRanges, changesOf, commitInfos, linesByOid } from './blame.mjs'
import { blameTargets } from './blameLines.mjs'
import { blameArgs, COMMITS_PER_QUERY, commitsArgs, compareArgs, fixPrArgs, isRateLimit, isTimeout, isTransient } from './blameQueries.mjs'

const SHA_RE = /^[0-9a-f]{40}$/
const detailOf = (issue) => issue?.detail ?? issue?.reason ?? 'GH_FAILED'
const failed = (issue) => ({ ok: false, error: detailOf(issue), transient: isTransient(detailOf(issue)), rateLimited: isRateLimit(detailOf(issue)) })
const refOf = (pr) => `${pr.repo}#${pr.number}`

const readPr = async (run, pr) => {
  const result = await callJson(run, fixPrArgs(pr), `fix-pr:${refOf(pr)}`)
  if (!result.ok) return failed(result.issue)
  const v = result.value
  return SHA_RE.test(v?.base ?? '') && SHA_RE.test(v?.head ?? '') ? { ok: true, value: v } : { ok: false, error: 'MALFORMED_PR', transient: false, rateLimited: false }
}

const mergeBaseOf = async (run, pr, info) => {
  const result = await callJson(run, compareArgs({ repo: pr.repo, base: info.base, head: info.head }), `compare:${refOf(pr)}`)
  if (!result.ok) return isTransient(detailOf(result.issue)) ? failed(result.issue) : { ok: true, value: info.base }
  return { ok: true, value: SHA_RE.test(result.value?.mergeBase ?? '') ? result.value.mergeBase : info.base }
}

// One blame call, tried once more when it times out.
const blameOnce = async (run, pace, repo, sha, path) => {
  await pace()
  return callJson(run, blameArgs({ repo, sha, path }), `blame:${repo}:${path}`)
}
const blameCall = async (run, pace, repo, sha, path) => {
  const first = await blameOnce(run, pace, repo, sha, path)
  return !first.ok && isTimeout(detailOf(first.issue)) ? blameOnce(run, pace, repo, sha, path) : first
}

const bumpSkipped = (acc, reason) => ({ ...acc.skipped, [reason]: (acc.skipped[reason] ?? 0) + 1 })

// Kept files one after another: a timeout twice → 'blame-timeout', another transient failure stops the PR,
// anything else (or a malformed answer) → 'not-blamed'.
const blameFiles = (run, pace, repo, sha, targets) => targets.reduce(async (prev, target) => {
  const acc = await prev
  if (acc.failure) return acc
  const result = await blameCall(run, pace, repo, sha, target.path)
  const detail = result.ok ? null : detailOf(result.issue)
  if (detail && isTimeout(detail)) return { ...acc, skipped: bumpSkipped(acc, 'blame-timeout') }
  if (detail && isTransient(detail)) return { ...acc, failure: result.issue }
  const ranges = result.ok ? blameRanges(result.value) : null
  if (!ranges) return { ...acc, skipped: bumpSkipped(acc, 'not-blamed') }
  return { ...acc, files: acc.files + 1, counts: [...acc.counts, linesByOid(ranges, target.lines)] }
}, Promise.resolve({ files: 0, skipped: {}, counts: [], failure: null }))

const sumCounts = (maps) => maps.reduce((acc, map) => [...map].reduce((m, [oid, n]) => new Map(m).set(oid, (m.get(oid) ?? 0) + n), acc), new Map())

const lookUpCommits = (run, pace, repo, oids) => chunk(oids, COMMITS_PER_QUERY).reduce(async (prev, part) => {
  const acc = await prev
  if (acc.failure) return acc
  await pace()
  const result = await callJson(run, commitsArgs({ repo, oids: part }), `commits:${repo}`)
  if (!result.ok) return { ...acc, failure: result.issue } // never cache a PR whose changes lack their keys
  return { ...acc, infos: new Map([...acc.infos, ...commitInfos(result.value, part)]) }
}, Promise.resolve({ infos: new Map(), failure: null }))

const addSkipped = (a, b) => Object.entries(b).reduce((acc, [k, n]) => ({ ...acc, [k]: (acc[k] ?? 0) + n }), a)

const blameAt = async (run, pace, pr, info, base) => {
  const files = await prFiles(run, pr)
  if (!files.ok) return failed(files.issue)
  const { targets, skipped } = blameTargets(files.value)
  const blamed = await blameFiles(run, pace, pr.repo, base, targets)
  if (blamed.failure) return failed(blamed.failure)
  const counts = sumCounts(blamed.counts)
  const commits = await lookUpCommits(run, pace, pr.repo, [...counts.keys()])
  if (commits.failure) return failed(commits.failure)
  return { ok: true, value: {
    repo: pr.repo, number: pr.number, url: pr.url, mergedAt: pr.closedAt ?? info.mergedAt ?? null, base,
    files: blamed.files, lines: [...counts.values()].reduce((a, b) => a + b, 0), skipped: addSkipped(skipped, blamed.skipped),
    changes: changesOf({ repo: pr.repo, baseRef: info.ref ?? null, counts, infos: commits.infos }),
  } }
}

// pr: a merged PR record of the delivery PR search ({ repo, number, url, closedAt, … }).
const noPace = async () => {}

export const blameFix = async (run, pr, pace = noPace) => {
  const info = await readPr(run, pr)
  if (!info.ok) return info
  const base = await mergeBaseOf(run, pr, info.value)
  if (!base.ok) return base
  return blameAt(run, pace, pr, info.value, base.value)
}
