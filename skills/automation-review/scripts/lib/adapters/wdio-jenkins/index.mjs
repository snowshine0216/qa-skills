// The wdio-jenkins adapter object (checked by assertAdapter) and its run-level helpers.
import { extract, extractWithConsole } from './extract.mjs'
import { gatherJob, gatherRun, snapshotViews } from './gather.mjs'
import { judgeContext } from './judgeContext.mjs'
import { gatherSpecSources } from './specSources.mjs'

export { extract, extractWithConsole, gatherJob, gatherRun, judgeContext, snapshotViews }
export { SIGNAL_IDS, withSignals } from './signals.mjs'

const gather = async (snapshot, profile, io, runDir) => {
  const raws = [await gatherJob({ job: snapshot.job, source: snapshot.source, parent: null, build: snapshot.assessedBuild }, io, runDir)]
  return io.git ? gatherSpecSources(raws, profile, io, runDir) : raws
}

export const adapter = Object.freeze({
  id: 'wdio-jenkins',
  snapshot: snapshotViews,
  gather,
  extract,
  rulePack: 'rules/wdio-jenkins.json',
  judgeContext,
})
