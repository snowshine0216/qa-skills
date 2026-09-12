import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'
import { measureDeliveredChurn } from '../delivery/churn.mjs'

const DIFF_CONCURRENCY = 1

const addedOf = (file) => file.additions ?? file.added
const deletedOf = (file) => file.deletions ?? file.deleted

const asChurnFile = (file) => ({
  ...file,
  path: file.path ?? 'file',
  kind: file.kind ?? 'source',
  added: Number(addedOf(file)) || 0,
  deleted: Number(deletedOf(file)) || 0,
})

function filesFromDiff(diff) {
  if (diff == null || typeof diff !== 'object') return null
  const listed = Array.isArray(diff.files) ? diff.files.map(asChurnFile) : []
  if (listed.length > 0) return listed
  if (!Number.isFinite(diff.additions) && !Number.isFinite(diff.deletions)) return null
  return [asChurnFile({ path: 'pr', kind: 'source', additions: diff.additions, deletions: diff.deletions })]
}

function locFromDiff(diff) {
  const files = filesFromDiff(diff)
  if (files == null) return undefined
  return measureDeliveredChurn({ predecessor: [], delivered: files }).churn
}

const copyPr = (pr, loc) => {
  const { loc: _ignored, ...rest } = pr
  return Number.isFinite(loc) ? { ...rest, loc } : rest
}

const jobsOf = (features) => features.flatMap((feature, featureIndex) => (
  (Array.isArray(feature.prs) ? feature.prs : []).map((pr, prIndex) => ({
    featureIndex,
    prIndex,
    pr,
  }))
))

async function measureJob(github, job, cache) {
  try {
    const key = `${job.pr.owner}/${job.pr.repo}#${job.pr.number}`
    const diff = await (cache.get(key) ?? (() => {
      const pending = github.fetchPullRequestDiff({ owner: job.pr.owner, repo: job.pr.repo, number: job.pr.number })
      cache.set(key, pending)
      return pending
    })())
    return { ...job, loc: locFromDiff(diff), diff, error: false }
  } catch (error) {
    return { ...job, loc: undefined, error: true, failure: error?.code ?? error?.name ?? 'diff-fetch-failed' }
  }
}

const receiptKey = (pr) => `${pr.owner}/${pr.repo}#${pr.number}`

const receiptFor = ({ pr, diff, error, failure }, retrievedAt) => Object.freeze({
  pr: Object.freeze({ owner: pr.owner, repo: pr.repo, number: pr.number, url: pr.url ?? diff?.url ?? null }),
  retrievedAt: retrievedAt ?? null,
  capture: Object.freeze(error
    ? { status: 'failed', reason: 'diff-fetch-failed', failure: failure ?? 'diff-fetch-failed', additions: null, deletions: null, files: [] }
    : {
      status: diff == null ? 'unavailable' : 'captured',
      reason: diff == null ? 'diff-not-found' : null,
      additions: Number.isFinite(diff?.additions) ? diff.additions : null,
      deletions: Number.isFinite(diff?.deletions) ? diff.deletions : null,
      files: filesFromDiff(diff) ?? [],
    }),
  revisions: Object.freeze(diff?.revisions?.base || diff?.revisions?.head || diff?.revisions?.merge
    ? { status: 'captured', reason: null, ...diff.revisions }
    : { status: 'unknown', reason: 'revision-not-captured', base: null, head: null, merge: null }),
  completeness: Object.freeze(diff?.completeness ?? {
    status: error ? 'failed' : 'unknown', reason: error ? 'diff-fetch-failed' : 'file-completeness-not-captured', pagination: null,
  }),
  role: Object.freeze({ role: 'unknown', reason: 'role-not-captured' }),
  artifact: Object.freeze({ status: 'unknown', reason: 'artifact-not-captured' }),
  predecessor: Object.freeze({ status: 'unknown', reason: 'predecessor-not-captured' }),
})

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
