import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'
import { isAggregatePlaceholder, measureDeliveredChurn } from '../delivery/churn.mjs'

const DIFF_CONCURRENCY = 1
const SEARCH_RESULT_LIMIT = 1000
const GH = { timeout: 30_000, encoding: 'utf8' }
export const asSourceFile = (file) => ({
  path: file.filename ?? file.path, previousPath: file.previous_filename ?? file.previousPath ?? null,
  status: file.status ?? null, sha: file.sha ?? null, kind: 'source',
  additions: file.additions, deletions: file.deletions, changes: file.changes ?? null,
})
export const fileInventory = (status, reason, extra = {}) => ({
  status, reason, scope: 'pr-files', pageCount: extra.pageCount ?? 0, itemCount: extra.itemCount ?? 0,
  serverHasMore: extra.serverHasMore ?? null, continuation: extra.continuation ?? null,
})
export function asPullRequestDiff({ parsed, files, completeness, fileInventoryStatus, url, changedFiles, revisions }) {
  const completeEmpty = fileInventoryStatus.status === 'complete' && files.length === 0
  return {
    additions: parsed?.additions, deletions: parsed?.deletions, files, completeness, fileInventoryStatus,
    changed_files: changedFiles ?? parsed?.changed_files ?? parsed?.changedFiles ?? null,
    url: url ?? parsed?.url ?? null,
    revisions: revisions ?? {
      base: parsed?.baseRefOid ?? parsed?.base?.sha ?? null, head: parsed?.headRefOid ?? parsed?.head?.sha ?? null,
      merge: parsed?.mergeCommit?.oid ?? parsed?.merge_commit_sha ?? null,
      mergedAt: parsed?.mergedAt ?? parsed?.merged_at ?? null, state: parsed?.state ?? null,
    },
    measurementKind: files.length > 0 || completeEmpty ? 'captured-file-sum' : 'captured-pr-sum',
  }
}
export async function searchGhPullRequests(exec, { query, owner }) {
  const { stdout } = await exec('gh', [
    'search', 'prs', query, '--owner', owner, '--limit', String(SEARCH_RESULT_LIMIT),
    '--json', 'url,title,number,repository',
  ], GH)
  const parsed = JSON.parse(stdout)
  if (!Array.isArray(parsed)) throw new Error('GitHub PR search returned a non-array result')
  if (parsed.length === SEARCH_RESULT_LIMIT) {
    throw new Error(`GitHub PR search reached the ${SEARCH_RESULT_LIMIT}-result ceiling; narrow the query before certifying inventory`)
  }
  return parsed
}
const asChurnFile = (file) => ({
  ...file, path: file.path ?? 'file', kind: file.kind ?? 'source',
  added: Number(file.additions ?? file.added) || 0, deleted: Number(file.deletions ?? file.deleted) || 0,
})

export function filesFromDiff(diff) {
  if (diff == null || typeof diff !== 'object') return null
  if (Array.isArray(diff.files)) {
    return diff.files.map(asChurnFile).filter((file) => !isAggregatePlaceholder(file))
  }
  if (!Number.isFinite(diff.additions) && !Number.isFinite(diff.deletions)) return null
  return []
}

function locFromDiff(diff) {
  const files = filesFromDiff(diff)
  if (files == null) return undefined
  if (files.length > 0) return measureDeliveredChurn({ predecessor: [], delivered: files }).churn
  const added = Number(diff.additions)
  const deleted = Number(diff.deletions)
  if (Number.isFinite(added) || Number.isFinite(deleted)) {
    return (Number.isFinite(added) ? added : 0) + (Number.isFinite(deleted) ? deleted : 0)
  }
  if (diff.fileInventoryStatus?.status === 'complete' || diff.completeness?.status === 'complete') return 0
  return undefined
}

function measurementKindOf(diff, files) {
  if (diff?.measurementKind) return diff.measurementKind
  if (files.length > 0) return 'captured-file-sum'
  if (diff?.fileInventoryStatus?.status === 'complete' || diff?.completeness?.status === 'complete') {
    return 'captured-file-sum'
  }
  return 'captured-pr-sum'
}

function inventoryOf(diff, files, error) {
  if (diff?.fileInventoryStatus) return diff.fileInventoryStatus
  if (error) {
    return {
      status: 'unknown', reason: 'diff-fetch-failed', scope: 'pr-files',
      pageCount: 0, itemCount: 0, serverHasMore: null, continuation: null,
    }
  }
  if (diff?.completeness?.status === 'complete') {
    return {
      status: 'complete', reason: null, scope: 'pr-files',
      pageCount: diff.completeness.pageCount ?? null, itemCount: files.length,
      serverHasMore: false, continuation: null,
    }
  }
  return {
    status: 'unknown',
    reason: diff?.completeness?.reason ?? 'file-completeness-not-captured',
    scope: 'pr-files', pageCount: diff?.completeness?.pageCount ?? null,
    itemCount: files.length, serverHasMore: null, continuation: null,
  }
}

const copyPr = (pr, loc) => {
  const { loc: _ignored, ...rest } = pr
  return Number.isFinite(loc) ? { ...rest, loc } : rest
}

const jobsOf = (features) => features.flatMap((feature, featureIndex) => (
  (Array.isArray(feature.prs) ? feature.prs : []).map((pr, prIndex) => ({
    featureIndex, prIndex, pr,
  }))
))

async function measureJob(github, job, cache) {
  try {
    const key = `${job.pr.host ?? 'github.com'}/${job.pr.owner}/${job.pr.repo}#${job.pr.number}`
    const diff = await (cache.get(key) ?? (() => {
      const pending = github.fetchPullRequestDiff({
        owner: job.pr.owner, repo: job.pr.repo, number: job.pr.number,
      })
      cache.set(key, pending)
      return pending
    })())
    return { ...job, loc: locFromDiff(diff), diff, error: false }
  } catch (error) {
    return { ...job, loc: undefined, error: true, failure: error?.code ?? error?.name ?? 'diff-fetch-failed' }
  }
}

const receiptKey = (pr) => `${pr.host ?? 'github.com'}/${pr.owner}/${pr.repo}#${pr.number}`

const receiptFor = ({ pr, diff, error, failure }, retrievedAt) => {
  const files = error ? [] : (filesFromDiff(diff) ?? [])
  return Object.freeze({
    pr: Object.freeze({ owner: pr.owner, repo: pr.repo, number: pr.number, url: pr.url ?? diff?.url ?? null }),
    retrievedAt: retrievedAt ?? null,
    capture: Object.freeze(error
      ? { status: 'failed', reason: 'diff-fetch-failed', failure: failure ?? 'diff-fetch-failed', additions: null, deletions: null, files: [] }
      : {
        status: diff == null ? 'unavailable' : 'captured',
        reason: diff == null ? 'diff-not-found' : null,
        additions: Number.isFinite(diff?.additions) ? diff.additions : null,
        deletions: Number.isFinite(diff?.deletions) ? diff.deletions : null,
        files,
      }),
    revisions: Object.freeze(diff?.revisions?.base || diff?.revisions?.head || diff?.revisions?.merge
      ? { status: 'captured', reason: null, ...diff.revisions }
      : { status: 'unknown', reason: 'revision-not-captured', base: null, head: null, merge: null }),
    completeness: Object.freeze(diff?.completeness ?? {
      status: error ? 'failed' : 'unknown',
      reason: error ? 'diff-fetch-failed' : 'file-completeness-not-captured',
      pagination: null,
    }),
    measurementKind: error ? 'captured-pr-sum' : measurementKindOf(diff, files),
    fileInventoryStatus: Object.freeze(inventoryOf(diff, files, error)),
    role: Object.freeze({ role: 'unknown', reason: 'role-not-captured' }),
    artifact: Object.freeze({ status: 'unknown', reason: 'artifact-not-captured' }),
    predecessor: Object.freeze({ status: 'unknown', reason: 'predecessor-not-captured' }),
  })
}

const evidenceReceipts = (results, retrievedAt) => {
  const byKey = new Map()
  for (const result of results) {
    const key = receiptKey(result.pr)
    if (!byKey.has(key)) byKey.set(key, receiptFor(result, retrievedAt))
  }
  return [...byKey.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, receipt]) => receipt)
}

const locAt = (results, featureIndex, prIndex) => (
  results.find((row) => row.featureIndex === featureIndex && row.prIndex === prIndex)?.loc
)

function applyLocs(sidecar, features, results) {
  return {
    ...sidecar,
    features: features.map((feature, featureIndex) => ({
      ...feature,
      storyKeys: [...(feature.storyKeys ?? [])],
      prs: (Array.isArray(feature.prs) ? feature.prs : []).map((pr, prIndex) => (
        copyPr(pr, locAt(results, featureIndex, prIndex))
      )),
    })),
  }
}

export async function harvestReleaseDiffs({ github, sidecar, retrievedAt } = {}) {
  if (typeof github?.fetchPullRequestDiff !== 'function') return sidecar
  const features = Array.isArray(sidecar?.features) ? sidecar.features : []
  const jobs = jobsOf(features)
  if (jobs.length === 0) return { ...applyLocs(sidecar, features, []), evidenceReceipts: [] }
  const cache = new Map()
  const results = await runWithSlidingWindow(
    jobs.map((job) => async () => measureJob(github, job, cache)),
    DIFF_CONCURRENCY,
  )
  return { ...applyLocs(sidecar, features, results), evidenceReceipts: evidenceReceipts(results, retrievedAt) }
}
