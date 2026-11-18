// The wdio-jenkins adapter object (checked by assertAdapter) and its run-level helpers.
import { extract } from './extract.mjs'
import { coveredByOthers, gatherJob, gatherRun, selectJobs, snapshotViews } from './gather.mjs'

export { coveredByOthers, extract, gatherJob, gatherRun, selectJobs, snapshotViews }

// Minimal bounded prompt sections until the judge context lands (T11).
const judgeContext = (kase) => [{ title: 'Console excerpt', body: kase.excerpt }]

const gather = async (snapshot, profile, io, runDir) => [
  await gatherJob({ job: snapshot.job, source: snapshot.source, parent: null, build: snapshot.assessedBuild }, io, runDir),
]

export const adapter = Object.freeze({
  id: 'wdio-jenkins',
  snapshot: snapshotViews,
  gather,
  extract,
  rulePack: 'rules/wdio-jenkins.json',
  judgeContext,
})
