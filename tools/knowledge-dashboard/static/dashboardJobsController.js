import { clearOperationError, setOperationError } from './operationState.js'

const replaceById = (items, value) => [value, ...items.filter(item => item.run_id !== value.run_id)]

export const createDashboardJobsController = ({ api, getState, setState, draw, setTimer = setTimeout, clearTimer = clearTimeout }) => {
  let syncTimer
  let evaluationTimer
  const commit = next => { setState(next); draw() }
  const succeed = next => commit(clearOperationError(next))
  const fail = error => commit(setOperationError(getState(), error))
  const attempt = async operation => { try { await operation() } catch (error) { fail(error) } }

  const refreshEvaluationResults = async state => {
    const inventory = await api.evalRuns()
    return {
      ...state, evalRuns: inventory.runs, evalState: inventory.state, evalDiagnostics: inventory.diagnostics,
      retrievalRun: inventory.runs.find(run => run.suite === 'all')?.run_id ?? inventory.runs[0]?.run_id ?? '',
    }
  }

  const pollSync = () => {
    clearTimer(syncTimer)
    const current = getState().sync
    if (!current || !['queued', 'running'].includes(current.status)) return
    syncTimer = setTimer(() => attempt(async () => {
      const sync = await api.syncRun(getState().sync.run_id)
      if (['queued', 'running'].includes(sync.status)) { succeed({ ...getState(), sync }); pollSync(); return }
      const syncRuns = (await api.syncRuns()).runs
      const summary = await api.summary()
      succeed({ ...getState(), sync, syncRuns, selectedSync: syncRuns.find(run => run.run_id === sync.run_id) ?? sync, summary, message: `Sync ${sync.status}; release-gate blockers remain a separate decision.` })
    }), 100)
  }

  const pollEvaluation = () => {
    clearTimer(evaluationTimer)
    const current = getState().evaluationJob
    if (!current || !['queued', 'running'].includes(current.status)) return
    evaluationTimer = setTimer(() => attempt(async () => {
      const evaluationJob = await api.evaluationJob(getState().evaluationJob.run_id)
      let next = { ...getState(), evaluationJob, evaluationJobs: replaceById(getState().evaluationJobs, evaluationJob) }
      if (evaluationJob.status === 'completed') next = await refreshEvaluationResults(next)
      succeed(next)
      if (['queued', 'running'].includes(evaluationJob.status)) pollEvaluation()
    }), 100)
  }

  const load = async () => {
    const [summary, releases, artifacts, evalInventory, evaluationJobs, evaluationCatalog, feedback, syncRuns, bundles, glossary, journey, syncScan] = await Promise.all([
      api.summary(), api.releases(), api.artifacts(), api.evalRuns(), api.evaluationJobs(), api.evaluationSuites(), api.feedback(), api.syncRuns(),
      api.reviewBundles(), api.glossary(), api.journey(), api.syncScan(),
    ])
    const defaultEvalRun = evalInventory.runs.find(run => run.suite === 'all') ?? evalInventory.runs[0]
    const sync = syncRuns.runs.find(run => ['queued', 'running'].includes(run.status)) ?? syncRuns.runs[0] ?? null
    const evaluationJob = evaluationJobs.jobs.find(job => ['queued', 'running'].includes(job.status)) ?? evaluationJobs.jobs[0] ?? null
    succeed({
      ...getState(), summary, release: releases.releases[0], artifacts: artifacts.artifacts, evalRuns: evalInventory.runs,
      evalState: evalInventory.state, evalDiagnostics: evalInventory.diagnostics, evaluationJobs: evaluationJobs.jobs,
      evaluationCatalog, evaluationJob, retrievalRun: defaultEvalRun?.run_id ?? '', feedback: feedback.events,
      bundles: bundles.bundles, selectedBundle: bundles.bundles[0] ?? null, glossary,
      glossaryDraft: { action: 'insert', abbreviation: '', expansion: '', reason: '', expected_digest: glossary.digest },
      journey: journey.events, syncScan, page: releases.releases[0].pages[0], syncRuns: syncRuns.runs,
      sync, selectedSync: syncRuns.runs[0] ?? null,
    })
    pollSync()
    pollEvaluation()
  }

  const startSyncOperation = method => attempt(async () => {
    const sync = await method()
    succeed({ ...getState(), sync, syncRuns: replaceById(getState().syncRuns, sync), selectedSync: sync, message: '' })
    pollSync()
  })

  return Object.freeze({
    load,
    selectEvaluationRun: id => attempt(async () => succeed({ ...getState(), evalRun: await api.evalRun(id), evalCase: null, evalArtifact: null, view: 'evaluation' })),
    selectSyncRun: id => attempt(async () => succeed({ ...getState(), selectedSync: await api.syncRun(id) })),
    scanSync: () => attempt(async () => { const syncScan = await api.syncScan(); succeed({ ...getState(), syncScan, message: `Scanned ${syncScan.configured_count} configured sources without writing knowledge.` }) }),
    startSync: () => startSyncOperation(() => api.startSync()),
    resumeSync: () => startSyncOperation(() => api.resumeSync((getState().selectedSync ?? getState().sync).run_id)),
    retrySync: () => startSyncOperation(() => api.retrySync((getState().selectedSync ?? getState().sync).run_id)),
    selectEvaluationCase: id => attempt(async () => succeed({ ...getState(), evalCase: await api.evalCase(getState().evalRun.run_id, id), evalArtifact: null })),
    selectEvaluationArtifact: kind => attempt(async () => succeed({ ...getState(), evalArtifact: await api.evalArtifact(getState().evalRun.run_id, kind), evalCase: null })),
    refreshEvaluation: () => attempt(async () => {
      const refreshed = await refreshEvaluationResults(getState())
      const summary = await api.summary()
      succeed({ ...refreshed, evalRun: null, evalCase: null, evalArtifact: null, retrieval: null, summary, message: refreshed.evalRuns.length ? `Loaded ${refreshed.evalRuns.length} evaluation runs.` : 'Evaluation has not been run yet.' })
    }),
    startEvaluation: suite => attempt(async () => {
      const evaluationJob = await api.startEvaluation(suite)
      succeed({ ...getState(), evaluationSuite: suite, evaluationJob, evaluationJobs: replaceById(getState().evaluationJobs, evaluationJob), message: `Offline ${suite} evaluation queued.` })
      pollEvaluation()
    }),
  })
}
