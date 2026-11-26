// Pure: what a selectRound result (round.mjs) means for a run (SPEC D2). No I/O.
//   toReview       the round jobs whose build failed, was unstable or was aborted: the only ones reviewed
//   roundOutcome   'review' | 'clean' | 'pending' | 'already-reviewed' | 'no-round'
//                  clean = the round finished green and no earlier run recorded it: still a run (no cases), so the
//                  round counts as reviewed (TC fail frequency's denominator); its passed builds go to round.passed
//   roundRecord    the run.json `round` (no console text, no secrets)
//   reviewRefs     the gather refs for toReview, each with its build record
//   roundSnapshots the run's JobSnapshots: every round job at its round build, pending ones as running
// A multijob, a straggler and an excluded job are never in these lists: they are round metadata only.
const REVIEWED_STATES = Object.freeze(['failed', 'unstable', 'aborted'])
const CHILD_RESULTS = Object.freeze({ failed: 'FAILURE', unstable: 'UNSTABLE', aborted: 'ABORTED', passed: 'SUCCESS' })

export const toReview = (round) => round.jobs.filter((j) => REVIEWED_STATES.includes(j.state))

const passedJobs = (round) => round.jobs.filter((j) => j.state === 'passed')
const isFreshGreen = (round) => passedJobs(round).length > 0 && round.alreadyReviewed.length === 0

export const roundOutcome = (round) => {
  if (round.roundId === null || (Array.isArray(round.parents) && round.parents.length === 0)) return 'no-round'
  if (toReview(round).length > 0) return 'review'
  if (round.pending.length > 0) return 'pending'
  return isFreshGreen(round) ? 'clean' : 'already-reviewed'
}

export const roundRecord = (round) => ({
  roundId: round.roundId,
  platformVersion: round.platformVersion,
  parents: round.parents,
  reviewed: toReview(round).map((j) => ({ job: j.job, build: j.build })),
  passed: passedJobs(round).map((j) => ({ job: j.job, build: j.build })),
  pending: round.pending,
  stragglers: round.stragglers,
  excluded: round.excluded,
})

/** builds: Map job → { number, url, timestamp, result }. A round job is a view job here: parent null, roundParent kept. */
export const reviewRefs = (round, builds) =>
  toReview(round).map((j) => ({ job: j.job, source: j.source, parent: null, roundParent: j.parent, build: builds.get(j.job) }))

const roundSnapshot = (job, snap, build) => ({
  ...snap,
  state: job.state,
  lastBuild: { number: build.number, url: build.url, timestamp: build.timestamp, building: false, result: build.result, causes: snap.lastBuild?.causes ?? [] },
  assessedBuild: { number: build.number, url: build.url, timestamp: build.timestamp, result: build.result },
  olderCompleted: false,
  notAssessedReason: null,
})

const pendingSnapshot = (p, snap) => ({
  ...snap,
  state: 'running',
  lastBuild: { number: p.build, url: null, timestamp: p.startedAt, building: true, result: null, causes: snap.lastBuild?.causes ?? [] },
  assessedBuild: null,
  olderCompleted: false,
  notAssessedReason: 'no completed build',
})

export const roundSnapshots = (round, snapshots, builds) => {
  const snapOf = (job) => snapshots.find((s) => s.job === job)
  const finished = round.jobs.filter((j) => snapOf(j.job) && builds.get(j.job)).map((j) => roundSnapshot(j, snapOf(j.job), builds.get(j.job)))
  const pending = round.pending.filter((p) => snapOf(p.job)).map((p) => pendingSnapshot(p, snapOf(p.job)))
  return [...finished, ...pending]
}

export { CHILD_RESULTS }
