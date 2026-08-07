import { clearOperationError, setOperationError } from './operationState.js'

const replaceById = (items, value) => [value, ...items.filter(item => item.run_id !== value.run_id)]
const presentSync = sync => ({
  ...sync,
  completed: sync.completed_targets ?? sync.completed_sources ?? sync.completed,
  total: sync.total_targets ?? sync.target_count ?? sync.total_sources ?? sync.total,
})
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const promotionEntries = value => Array.isArray(value) ? value : value?.promotions
const promotionDiagnostics = value => Array.isArray(value?.diagnostics) ? value.diagnostics : []
const normalizePromotions = value => {
  const promotions = promotionEntries(value)
  return Array.isArray(promotions) && promotions.every(isObject) ? promotions : []
}
const normalizeGlossary = value => isObject(value) && Array.isArray(value.entries) ? value : null
const hasValidPromotionDiagnostics = value => promotionDiagnostics(value).every(isObject)
const optionalResponseValidators = Object.freeze({
  summary: value => isObject(value) && isObject(value.roots),
  releases: value => isObject(value) && Array.isArray(value.releases),
  evaluationPromotions: value => Array.isArray(promotionEntries(value)) && promotionEntries(value).every(isObject) && hasValidPromotionDiagnostics(value),
  glossary: value => normalizeGlossary(value) !== null,
})
const OPTIONAL_JOBS = Object.freeze(['summary', 'releases', 'evaluationPromotions', 'glossary'])
const availabilityMap = states => Object.freeze(Object.fromEntries(OPTIONAL_JOBS.map(job => [job, states[job] ?? 'available'])))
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

const withinDeadline = (promise, timeoutMs, timeoutError, setTimer, clearTimer) => new Promise((resolve, reject) => {
  const timer = setTimer(() => { clearTimer(timer); reject(timeoutError) }, timeoutMs)
  Promise.resolve(promise).then(
    value => { clearTimer(timer); resolve(value) },
    error => { clearTimer(timer); reject(error) },
  )
})

const readOptionalJob = async (job, operation, timeoutMs, setTimer, clearTimer) => {
  try {
    const value = await withinDeadline(
      operation(), timeoutMs, new Error(`Optional dashboard read "${job}" timed out after ${timeoutMs}ms`), setTimer, clearTimer,
    )
    if (!optionalResponseValidators[job](value)) throw new Error(`Invalid ${job} response shape`)
    return { job, value }
  } catch (error) {
    return { job, diagnostic: { job, message: error instanceof Error ? error.message : String(error) } }
  }
}

export const createDashboardJobsController = ({
  api, getState, setState, draw, setTimer = setTimeout, clearTimer = clearTimeout,
  optionalTimeoutMs = 5_000, setOptionalTimer = setTimeout, clearOptionalTimer = clearTimeout,
}) => {
  let syncTimer
  let evaluationTimer
  let optionalDiagnosticsGeneration = 0
  const optionalOperations = Object.freeze({
    summary: () => api.summary(),
    releases: () => api.releases(),
    evaluationPromotions: () => api.evaluationPromotions(),
    glossary: () => api.glossary(),
  })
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

  const optionalState = (current, results) => {
    const values = Object.fromEntries(results.filter(result => result.value).map(result => [result.job, result.value]))
    const diagnostics = results.filter(result => result.diagnostic).map(result => result.diagnostic)
    const nextDiagnostics = [...(current.diagnostics ?? []).filter(diagnostic => !results.some(result => result.job === diagnostic.job)), ...diagnostics]
    const summary = values.summary ?? current.summary ?? null
    const releases = values.releases ?? (current.release ? { releases: [current.release] } : { releases: [] })
    const promotions = normalizePromotions(values.evaluationPromotions ?? current.evaluationPromotions ?? [])
    const evaluationPromotionDiagnostics = values.evaluationPromotions
      ? promotionDiagnostics(values.evaluationPromotions)
      : current.evaluationPromotionDiagnostics ?? []
    const glossary = normalizeGlossary(values.glossary) ?? current.glossary ?? { entries: [] }
    const availability = availabilityMap(Object.fromEntries(OPTIONAL_JOBS.map(job => {
      const result = results.find(candidate => candidate.job === job)
      const degraded = Boolean(result?.diagnostic) || (job === 'evaluationPromotions' && evaluationPromotionDiagnostics.length > 0)
      return [job, degraded ? 'degraded' : 'available']
    })))
    return {
      summary,
      release: releases.releases?.[0] ?? null,
      evaluationPromotions: promotions,
      evaluationPromotionDiagnostics,
      glossary,
      diagnostics: nextDiagnostics,
      availability,
      inventoryConfidence: 'complete',
      message: nextDiagnostics.length
        ? `Some dashboard data is unavailable: ${nextDiagnostics.map(({ job, message }) => `${job}: ${message}`).join('; ')}`
        : '',
    }
  }

  const readOptional = jobs => Promise.all(jobs.map(job => readOptionalJob(
    job, optionalOperations[job], optionalTimeoutMs, setOptionalTimer, clearOptionalTimer,
  )))

  const pollSync = () => {
    clearTimer(syncTimer)
    const current = getState().sync
    if (!current || !['queued', 'running'].includes(current.status)) return
    syncTimer = setTimer(() => attempt(SOURCES.syncPoll, async () => {
      const sync = presentSync(await api.syncRun(getState().sync.run_id))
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
    const generation = ++optionalDiagnosticsGeneration
    const [artifacts, evalInventory, evaluationJobs, evaluationCatalog, evaluationDrafts, evaluationReplays, feedback, retrievalFeedback, syncRuns, bundles, journey, syncScan] = await Promise.all([
      api.artifacts(), api.evalRuns(), api.evaluationJobs(), api.evaluationSuites(), api.evaluationDrafts(),
      api.evaluationReplays(), api.feedback(), api.retrievalFeedback?.() ?? { entries: [], diagnostics: [] }, api.syncRuns(), api.reviewBundles(), api.journey(), api.syncScan(),
    ])
    const defaultEvalRun = selectCurrentRetrievalRun(evalInventory.runs)
    const sync = syncRuns.runs.find(run => ['queued', 'running'].includes(run.status)) ?? syncRuns.runs[0] ?? null
    const evaluationJob = evaluationJobs.jobs.find(job => ['queued', 'running'].includes(job.status)) ?? evaluationJobs.jobs[0] ?? null
    const current = getState()
    const requiredState = {
      ...current, summary: current.summary ?? null, release: current.release ?? null, artifacts: artifacts.artifacts, evalRuns: evalInventory.runs,
      evalState: evalInventory.state, evalDiagnostics: evalInventory.diagnostics, evaluationJobs: evaluationJobs.jobs,
      evaluationCatalog, evaluationDrafts: evaluationDrafts.drafts, evaluationReplays: evaluationReplays.jobs,
      evaluationPromotions: current.evaluationPromotions ?? [], evaluationJob, retrievalRun: defaultEvalRun?.run_id ?? '', feedback: feedback.events,
      retrievalFeedback: retrievalFeedback.entries, retrievalFeedbackDiagnostics: retrievalFeedback.diagnostics,
      bundles: bundles.bundles, selectedBundle: bundles.bundles[0] ?? null, glossary: current.glossary ?? { entries: [] },
      glossaryDraft: { action: 'insert', abbreviation: '', expansion: '', reason: '', expected_digest: (current.glossary ?? { entries: [] }).digest },
      journey: journey.events, syncScan, page: current.release?.pages?.[0] ?? null, syncRuns: syncRuns.runs,
      sync, selectedSync: syncRuns.runs[0] ?? null,
      inventoryConfidence: 'complete',
      availability: availabilityMap(current.availability ?? {}),
    }
    succeed(SOURCES.load, requiredState)
    readOptional(Object.keys(optionalOperations)).then(optional => {
      if (generation !== optionalDiagnosticsGeneration) return
      commit({ ...getState(), ...optionalState(getState(), optional) })
    })
    pollSync()
    pollEvaluation()
  }

  const retryOptionalDiagnostics = async () => {
    const generation = ++optionalDiagnosticsGeneration
    const jobs = (getState().diagnostics ?? []).map(diagnostic => diagnostic.job).filter(job => optionalOperations[job])
    if (!jobs.length) return
    commit({ ...getState(), message: 'Retrying unavailable dashboard data; inventory remains visible.' })
    const results = await readOptional(jobs)
    if (generation !== optionalDiagnosticsGeneration) return
    commit({ ...getState(), ...optionalState(getState(), results) })
  }

  const startSyncOperation = (source, method) => attempt(source, async () => {
    const sync = presentSync(await method())
    succeed(source, { ...getState(), sync, syncRuns: replaceById(getState().syncRuns, sync), selectedSync: sync, message: '' })
    pollSync()
  })

  return Object.freeze({
    load,
    retryOptionalDiagnostics,
    selectEvaluationRun: id => attempt(SOURCES.evaluationRun, async () => {
      const evalRun = await api.evalRun(id)
      succeed(SOURCES.evaluationRun, { ...getState(), evalRun, evalCase: null, evalArtifact: null, view: 'evaluation' })
    }),
    selectSyncRun: id => attempt(SOURCES.syncRun, async () => {
      const selectedSync = await api.syncRun(id)
      succeed(SOURCES.syncRun, { ...getState(), selectedSync })
    }),
    scanSync: () => attempt(SOURCES.syncScan, async () => { const syncScan = await api.syncScan(); succeed(SOURCES.syncScan, { ...getState(), syncScan, message: `Scanned ${syncScan.configured_count} configured sources without writing knowledge.` }) }),
    startSync: () => startSyncOperation(SOURCES.syncStart, () => api.startSync(getState().syncScope)),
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
