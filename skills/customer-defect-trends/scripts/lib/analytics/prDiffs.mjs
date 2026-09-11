import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'
import { measureDeliveredChurn } from '../delivery/churn.mjs'

const DIFF_CONCURRENCY = 1

const addedOf = (file) => file.additions ?? file.added
const deletedOf = (file) => file.deletions ?? file.deleted

const asChurnFile = (file) => ({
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

async function measureJob(github, job) {
  try {
    const diff = await github.fetchPullRequestDiff({
      owner: job.pr.owner,
      repo: job.pr.repo,
      number: job.pr.number,
    })
    return { ...job, loc: locFromDiff(diff), error: false }
  } catch {
    return { ...job, loc: undefined, error: true }
  }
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

export async function harvestReleaseDiffs({ github, sidecar } = {}) {
  if (typeof github?.fetchPullRequestDiff !== 'function') return sidecar
  const features = Array.isArray(sidecar?.features) ? sidecar.features : []
  const jobs = jobsOf(features)
  if (jobs.length === 0) return applyLocs(sidecar, features, [])
  const results = await runWithSlidingWindow(
    jobs.map((job) => async () => measureJob(github, job)),
    DIFF_CONCURRENCY,
  )
  if (results.every((row) => row.error === true)) {
    throw Object.assign(new Error('diff-harvest-failed'), { reason: 'diff-harvest-failed' })
  }
  return applyLocs(sidecar, features, results)
}
