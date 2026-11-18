// Summary jobs (view snapshots + gathered MultiJob children) and the job counts,
// per the contract's counts semantics. Pure.
//   failed / unstable: a job with at least one TC-level case, or an ENV job-level case (its failure
//     was read: a pipeline failure on the job itself)
//   notAssessed: only a NOT ASSESSED or undecided job-level case, or not-built / disabled / aborted without TCs
//   running: running with no earlier completed build
import { isJobLevelTcId } from '../../../../../lib/qa-review/index.mjs'

const CHILD_STATES = Object.freeze({ FAILURE: 'failed', UNSTABLE: 'unstable', ABORTED: 'aborted', SUCCESS: 'passed' })

const isoOf = (t) => (typeof t === 'number' ? new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z') : t)
const withIso = (build) => (build ? { ...build, timestamp: isoOf(build.timestamp) } : build)
const jobUrlOf = (buildUrl) => String(buildUrl).replace(/\d+\/?$/, '')

/** A gathered child (run.json gather.childBuilds) as a JobSnapshot; source = the parent job. */
export const childSnapshot = (child) => {
  const { number, url, timestamp, result } = child.build
  const build = { number, url, timestamp: isoOf(timestamp), result }
  return {
    kind: 'JobSnapshot', source: child.parent.replace(/#\d+$/, ''), job: child.job, url: jobUrlOf(url),
    state: CHILD_STATES[result] ?? 'failed',
    lastBuild: { ...build, building: false }, assessedBuild: build,
    olderCompleted: false, notAssessedReason: null,
  }
}

const snapshotEntry = (s) => ({ ...s, lastBuild: withIso(s.lastBuild), assessedBuild: withIso(s.assessedBuild) })

/** View snapshots (a job in two views once, first wins) + gathered children not already listed. */
export const summaryJobs = (snapshots, childBuilds = []) => {
  const views = snapshots.filter((s, i) => snapshots.findIndex((t) => t.job === s.job) === i).map(snapshotEntry)
  const listed = new Set(views.map((j) => j.job))
  const children = childBuilds.filter((c, i) => !listed.has(c.job) && childBuilds.findIndex((d) => d.job === c.job) === i)
  return [...views, ...children.map(childSnapshot)]
}

const isTcLevel = (kase) => !isJobLevelTcId(kase.tcId, kase.job)
const isUnderstood = (kase) => isTcLevel(kase) || kase.decision?.class === 'ENV'

/** Pure index of which jobs have a read failure (TC-level or ENV job-level case) / other job-level cases. */
export const caseIndex = (cases) => ({
  tc: new Set(cases.filter(isUnderstood).map((c) => c.job)),
  jobLevel: new Set(cases.filter((c) => !isTcLevel(c)).map((c) => c.job)),
})

const isUnstable = (job) => job.state === 'unstable' || job.assessedBuild?.result === 'UNSTABLE'

const runningBucket = (job) => {
  if (!job.assessedBuild) return 'running'
  return job.assessedBuild.result === 'SUCCESS' ? 'passed' : 'notAssessed'
}

/** The count bucket of one job. */
export const jobBucket = (job, index) => {
  if (index.tc.has(job.job)) return isUnstable(job) ? 'unstable' : 'failed'
  if (index.jobLevel.has(job.job)) return 'notAssessed'
  if (job.state === 'passed') return 'passed'
  if (job.state === 'running') return runningBucket(job)
  return 'notAssessed'
}

const ZERO = Object.freeze({ passed: 0, failed: 0, unstable: 0, notAssessed: 0, running: 0 })

export const countJobs = (jobs, cases) => {
  const index = caseIndex(cases)
  const tally = jobs.reduce((acc, job) => {
    const bucket = jobBucket(job, index)
    return { ...acc, [bucket]: acc[bucket] + 1 }
  }, ZERO)
  return { overall: jobs.length, ...tally }
}

const pill = (label, n, suffix = '') => `<div class="pill">${label} <b>${n}</b>${suffix}</div>`

export const renderCounts = (counts) => [
  '<div class="counts">',
  pill('Overall', counts.overall, ' jobs'),
  pill('Passed', counts.passed),
  pill('Failed', counts.failed),
  pill('Unstable', counts.unstable),
  pill('Not assessed', counts.notAssessed),
  ...(counts.running > 0 ? [pill('Running', counts.running)] : []),
  '</div>',
].join('\n')
