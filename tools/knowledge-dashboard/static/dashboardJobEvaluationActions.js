import { replaceById } from './dashboardJobState.js'
import { SOURCES } from './dashboardJobSources.js'

export const createDashboardEvaluationActions = ({ api, getState, effects, pollEvaluation, loadEvaluationResults }) => Object.freeze({
  selectEvaluationRun: id => effects.attempt(SOURCES.evaluationRun, async () => effects.succeed(SOURCES.evaluationRun, { ...getState(), evalRun: await api.evalRun(id), evalCase: null, evalArtifact: null, view: 'evaluation' })),
  selectEvaluationCase: id => effects.attempt(SOURCES.evaluationCase, async () => {
    const evalCase = await api.evalCase(getState().evalRun.run_id, id)
    effects.succeed(SOURCES.evaluationCase, { ...getState(), evalCase, evalArtifact: null })
  }),
  selectEvaluationArtifact: kind => effects.attempt(SOURCES.evaluationArtifact, async () => {
    const evalArtifact = await api.evalArtifact(getState().evalRun.run_id, kind)
    effects.succeed(SOURCES.evaluationArtifact, { ...getState(), evalArtifact, evalCase: null })
  }),
  refreshEvaluation: () => effects.attempt(SOURCES.evaluationRefresh, async () => {
    const [refreshed, summary] = await Promise.all([loadEvaluationResults(), api.summary()])
    effects.succeed(SOURCES.evaluationRefresh, { ...getState(), ...refreshed, evalRun: null, evalCase: null, evalArtifact: null, retrieval: null, summary, message: refreshed.evalRuns.length ? `Loaded ${refreshed.evalRuns.length} evaluation runs.` : 'Evaluation has not been run yet.' })
  }),
  startEvaluation: suite => effects.attempt(SOURCES.evaluationStart, async () => {
    const evaluationJob = await api.startEvaluation(suite)
    effects.succeed(SOURCES.evaluationStart, { ...getState(), evaluationSuite: suite, evaluationJob, evaluationJobs: replaceById(getState().evaluationJobs, evaluationJob), message: `Offline ${suite} evaluation queued.` })
    pollEvaluation()
  }),
})
