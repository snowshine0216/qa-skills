import { presentSync, replaceById, selectCurrentRetrievalRun } from './dashboardJobState.js'
import { SOURCES } from './dashboardJobSources.js'

const loadEvaluationResults = async api => {
  const inventory = await api.evalRuns()
  return {
    evalRuns: inventory.runs, evalState: inventory.state, evalDiagnostics: inventory.diagnostics,
    retrievalRun: selectCurrentRetrievalRun(inventory.runs)?.run_id ?? '',
  }
}

export const createDashboardPolling = ({ api, getState, effects, setTimer = setTimeout, clearTimer = clearTimeout }) => {
  let syncTimer
  let evaluationTimer
  const pollSync = () => {
    clearTimer(syncTimer)
    const current = getState().sync
    if (!current || !['queued', 'running'].includes(current.status)) return
    syncTimer = setTimer(() => effects.attempt(SOURCES.syncPoll, async () => {
      const sync = presentSync(await api.syncRun(getState().sync.run_id))
      if (['queued', 'running'].includes(sync.status)) { effects.succeed(SOURCES.syncPoll, { ...getState(), sync }); pollSync(); return }
      const [syncRuns, summary] = await Promise.all([api.syncRuns(), api.summary()])
      effects.succeed(SOURCES.syncPoll, { ...getState(), sync, syncRuns: syncRuns.runs, selectedSync: syncRuns.runs.find(run => run.run_id === sync.run_id) ?? sync, summary, message: `Sync ${sync.status}; release-gate blockers remain a separate decision.` })
    }), 100)
  }
  const pollEvaluation = () => {
    clearTimer(evaluationTimer)
    const current = getState().evaluationJob
    if (!current || !['queued', 'running'].includes(current.status)) return
    evaluationTimer = setTimer(() => effects.attempt(SOURCES.evaluationPoll, async () => {
      const evaluationJob = await api.evaluationJob(getState().evaluationJob.run_id)
      const results = evaluationJob.status === 'completed' ? await loadEvaluationResults(api) : {}
      const state = getState()
      effects.succeed(SOURCES.evaluationPoll, { ...state, ...results, evaluationJob, evaluationJobs: replaceById(state.evaluationJobs, evaluationJob) })
      if (['queued', 'running'].includes(evaluationJob.status)) pollEvaluation()
    }), 100)
  }
  return Object.freeze({ pollSync, pollEvaluation, loadEvaluationResults: () => loadEvaluationResults(api) })
}
