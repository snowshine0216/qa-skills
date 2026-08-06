import { clearOperationError, setOperationError } from './operationState.js'

const replaceById = (items, value) => [value, ...items.filter(item => item.run_id !== value.run_id)]
export const selectCurrentRetrievalRun = runs => runs.find(run => run.current_retrieval === true && run.suite === 'retrieval-all')
  ?? runs.find(run => run.current_retrieval === true)
  ?? null
const SOURCES = Object.freeze({
  load: 'jobs:load', syncPoll: 'jobs:sync-poll', evaluationPoll: 'jobs:evaluation-poll',
  evaluationRun: 'jobs:evaluation-run', syncRun: 'jobs:sync-run', syncScan: 'jobs:sync-scan',
  syncStart: 'jobs:sync-start', syncResume: 'jobs:sync-resume', syncRetry: 'jobs:sync-retry',
  evaluationCase: 'jobs:evaluation-case', evaluationArtifact: 'jobs:evaluation-artifact',
  evaluationRefresh: 'jobs:evaluation-refresh', evaluationStart: 'jobs:evaluation-start',
})

const optionalJob = async (job, operation) => {
  try { return { job, value: await operation() } }
  catch (error) { return { job, diagnostic: { job, message: error instanceof Error ? error.message : String(error) } } }
}

export const createDashboardJobsController = ({ api, getState, setState, draw, setTimer = setTimeout, clearTimer = clearTimeout }) => {
  let syncTimer
  let evaluationTimer
  const commit = next => { setState(next); draw() }
  const succeed = (source, next) => commit(clearOperationError(next, source))
  const fail = (source, error) => commit(setOperationError(getState(), source, error))
  const attempt = async (source, operation) => {
    const started = clearOperationError(getState(), source)
    if (started !== getState()) commit(started)
    try { await operation() } catch (error) { fail(source, error) }
  }

  const loadEvaluationResults = async () => {
    const inventory = await api.evalRuns()
    return {
      evalRuns: inventory.runs, evalState: inventory.state, evalDiagnostics: inventory.diagnostics,
      retrievalRun: selectCurrentRetrievalRun(inventory.runs)?.run_id ?? '',
    }
  }

  const pollSync = () => {
    clearTimer(syncTimer)
    const current = getState().sync
    if (!current || !['queued', 'running'].includes(current.status)) return
    syncTimer = setTimer(() => attempt(SOURCES.syncPoll, async () => {
      const sync = await api.syncRun(getState().sync.run_id)
      if (['queued', 'running'].includes(sync.status)) { succeed(SOURCES.syncPoll, { ...getState(), sync }); pollSync(); return }
      const syncRuns = (await api.syncRuns()).runs
      const summary = await api.summary()
      succeed(SOURCES.syncPoll, { ...getState(), sync, syncRuns, selectedSync: syncRuns.find(run => run.run_id === sync.run_id) ?? sync, summary, message: `Sync ${sync.status}; release-gate blockers remain a separate decision.` })
    }), 100)
  }

  const pollEvaluation = () => {
    clearTimer(evaluationTimer)
    const current = getState().evaluationJob
    if (!current || !['queued', 'running'].includes(current.status)) return
    evaluationTimer = setTimer(() => attempt(SOURCES.evaluationPoll, async () => {
      const evaluationJob = await api.evaluationJob(getState().evaluationJob.run_id)
      const results = evaluationJob.status === 'completed' ? await loadEvaluationResults() : {}
      const current = getState()
      succeed(SOURCES.evaluationPoll, {
        ...current, ...results, evaluationJob, evaluationJobs: replaceById(current.evaluationJobs, evaluationJob),
      })
      if (['queued', 'running'].includes(evaluationJob.status)) pollEvaluation()
    }), 100)
  }

  const load = async () => {
    const [artifacts, evalInventory, evaluationJobs, evaluationCatalog, evaluationDrafts, evaluationReplays, feedback, syncRuns, bundles, glossary, journey, syncScan] = await Promise.all([
      api.artifacts(), api.evalRuns(), api.evaluationJobs(), api.evaluationSuites(), api.evaluationDrafts(),
      api.evaluationReplays(), api.feedback(), api.syncRuns(), api.reviewBundles(), api.glossary(), api.journey(), api.syncScan(),
    ])
    const optional = await Promise.all([
      optionalJob('summary', () => api.summary()), optionalJob('releases', () => api.releases()),
      optionalJob('evaluationPromotions', () => api.evaluationPromotions()),
    ])
    const optionalValues = Object.fromEntries(optional.filter(result => result.value).map(result => [result.job, result.value]))
    const diagnostics = optional.filter(result => result.diagnostic).map(result => result.diagnostic)
    const summary = optionalValues.summary ?? null
    const releases = optionalValues.releases ?? { releases: [] }
    const evaluationPromotions = optionalValues.evaluationPromotions ?? { promotions: [] }
    const release = releases.releases?.[0] ?? null
    const defaultEvalRun = selectCurrentRetrievalRun(evalInventory.runs)
    const sync = syncRuns.runs.find(run => ['queued', 'running'].includes(run.status)) ?? syncRuns.runs[0] ?? null
    const evaluationJob = evaluationJobs.jobs.find(job => ['queued', 'running'].includes(job.status)) ?? evaluationJobs.jobs[0] ?? null
    succeed(SOURCES.load, {
      ...getState(), summary, release, artifacts: artifacts.artifacts, evalRuns: evalInventory.runs,
      evalState: evalInventory.state, evalDiagnostics: evalInventory.diagnostics, evaluationJobs: evaluationJobs.jobs,
      evaluationCatalog, evaluationDrafts: evaluationDrafts.drafts, evaluationReplays: evaluationReplays.jobs,
      evaluationPromotions: evaluationPromotions.promotions, evaluationJob, retrievalRun: defaultEvalRun?.run_id ?? '', feedback: feedback.events,
      bundles: bundles.bundles, selectedBundle: bundles.bundles[0] ?? null, glossary,
      glossaryDraft: { action: 'insert', abbreviation: '', expansion: '', reason: '', expected_digest: glossary.digest },
      journey: journey.events, syncScan, page: release?.pages?.[0] ?? null, syncRuns: syncRuns.runs,
      sync, selectedSync: syncRuns.runs[0] ?? null,
      diagnostics,
      message: diagnostics.length ? `Some dashboard data is unavailable: ${diagnostics.map(({ job, message }) => `${job}: ${message}`).join('; ')}` : '',
    })
    pollSync()
    pollEvaluation()
  }

  const startSyncOperation = (source, method) => attempt(source, async () => {
    const sync = await method()
    succeed(source, { ...getState(), sync, syncRuns: replaceById(getState().syncRuns, sync), selectedSync: sync, message: '' })
    pollSync()
  })

  return Object.freeze({
    load,
    selectEvaluationRun: id => attempt(SOURCES.evaluationRun, async () => {
      const evalRun = await api.evalRun(id)
      succeed(SOURCES.evaluationRun, { ...getState(), evalRun, evalCase: null, evalArtifact: null, view: 'evaluation' })
    }),
    selectSyncRun: id => attempt(SOURCES.syncRun, async () => {
      const selectedSync = await api.syncRun(id)
      succeed(SOURCES.syncRun, { ...getState(), selectedSync })
    }),
    scanSync: () => attempt(SOURCES.syncScan, async () => { const syncScan = await api.syncScan(); succeed(SOURCES.syncScan, { ...getState(), syncScan, message: `Scanned ${syncScan.configured_count} configured sources without writing knowledge.` }) }),
    startSync: () => startSyncOperation(SOURCES.syncStart, () => api.startSync()),
    resumeSync: () => startSyncOperation(SOURCES.syncResume, () => api.resumeSync((getState().selectedSync ?? getState().sync).run_id)),
    retrySync: () => startSyncOperation(SOURCES.syncRetry, () => api.retrySync((getState().selectedSync ?? getState().sync).run_id)),
    selectEvaluationCase: id => attempt(SOURCES.evaluationCase, async () => {
      const runId = getState().evalRun.run_id
      const evalCase = await api.evalCase(runId, id)
      succeed(SOURCES.evaluationCase, { ...getState(), evalCase, evalArtifact: null })
    }),
    selectEvaluationArtifact: kind => attempt(SOURCES.evaluationArtifact, async () => {
      const runId = getState().evalRun.run_id
      const evalArtifact = await api.evalArtifact(runId, kind)
      succeed(SOURCES.evaluationArtifact, { ...getState(), evalArtifact, evalCase: null })
    }),
    refreshEvaluation: () => attempt(SOURCES.evaluationRefresh, async () => {
      const refreshed = await loadEvaluationResults()
      const summary = await api.summary()
      succeed(SOURCES.evaluationRefresh, { ...getState(), ...refreshed, evalRun: null, evalCase: null, evalArtifact: null, retrieval: null, summary, message: refreshed.evalRuns.length ? `Loaded ${refreshed.evalRuns.length} evaluation runs.` : 'Evaluation has not been run yet.' })
    }),
    startEvaluation: suite => attempt(SOURCES.evaluationStart, async () => {
      const evaluationJob = await api.startEvaluation(suite)
      succeed(SOURCES.evaluationStart, { ...getState(), evaluationSuite: suite, evaluationJob, evaluationJobs: replaceById(getState().evaluationJobs, evaluationJob), message: `Offline ${suite} evaluation queued.` })
      pollEvaluation()
    }),
  })
}
