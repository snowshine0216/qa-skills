import { OPTIONAL_JOBS, availabilityMap, glossaryReadModel, optionalResponseValidators, promotionReadModel, selectCurrentRetrievalRun } from './dashboardJobState.js'
import { SOURCES } from './dashboardJobSources.js'

const withinDeadline = (promise, timeoutMs, timeoutError, setTimer, clearTimer) => new Promise((resolve, reject) => {
  const timer = setTimer(() => { clearTimer(timer); reject(timeoutError) }, timeoutMs)
  Promise.resolve(promise).then(
    value => { clearTimer(timer); resolve(value) },
    error => { clearTimer(timer); reject(error) },
  )
})

const readOptionalJob = async (job, operation, timeoutMs, setTimer, clearTimer) => {
  try {
    const value = await withinDeadline(operation(), timeoutMs, new Error(`Optional dashboard read "${job}" timed out after ${timeoutMs}ms`), setTimer, clearTimer)
    if (!optionalResponseValidators[job](value)) throw new Error(`Invalid ${job} response shape`)
    return { job, value }
  } catch (error) {
    return { job, diagnostic: { job, message: error instanceof Error ? error.message : String(error) } }
  }
}

const optionalState = (current, results) => {
  const values = Object.fromEntries(results.filter(result => result.value).map(result => [result.job, result.value]))
  const diagnostics = results.filter(result => result.diagnostic).map(result => result.diagnostic)
  const nextDiagnostics = [...(current.diagnostics ?? []).filter(diagnostic => !results.some(result => result.job === diagnostic.job)), ...diagnostics]
  const promotions = promotionReadModel(values.evaluationPromotions ?? current.evaluationPromotions ?? [])
  const evaluationPromotionDiagnostics = values.evaluationPromotions ? promotions.diagnostics : current.evaluationPromotionDiagnostics ?? []
  const availability = availabilityMap(Object.fromEntries(OPTIONAL_JOBS.map(job => {
    const result = results.find(candidate => candidate.job === job)
    return [job, Boolean(result?.diagnostic) || (job === 'evaluationPromotions' && evaluationPromotionDiagnostics.length > 0) ? 'degraded' : 'available']
  })))
  return {
    summary: values.summary ?? current.summary ?? null,
    release: (values.releases ?? (current.release ? { releases: [current.release] } : { releases: [] })).releases?.[0] ?? null,
    evaluationPromotions: promotions.promotions, evaluationPromotionDiagnostics,
    glossary: glossaryReadModel(values.glossary) ?? current.glossary ?? { entries: [] }, diagnostics: nextDiagnostics,
    availability, inventoryConfidence: 'complete',
    message: nextDiagnostics.length ? `Some dashboard data is unavailable: ${nextDiagnostics.map(({ job, message }) => `${job}: ${message}`).join('; ')}` : '',
  }
}

const requiredState = (current, responses) => {
  const [artifacts, evalInventory, evaluationJobs, evaluationCatalog, evaluationDrafts, evaluationReplays, feedback, retrievalFeedback, syncRuns, bundles, journey, syncScan] = responses
  const defaultEvalRun = selectCurrentRetrievalRun(evalInventory.runs)
  return {
    ...current, summary: current.summary ?? null, release: current.release ?? null, artifacts: artifacts.artifacts, evalRuns: evalInventory.runs,
    evalState: evalInventory.state, evalDiagnostics: evalInventory.diagnostics, evaluationJobs: evaluationJobs.jobs, evaluationCatalog,
    evaluationDrafts: evaluationDrafts.drafts, evaluationReplays: evaluationReplays.jobs, evaluationPromotions: current.evaluationPromotions ?? [],
    evaluationJob: evaluationJobs.jobs.find(job => ['queued', 'running'].includes(job.status)) ?? evaluationJobs.jobs[0] ?? null,
    retrievalRun: defaultEvalRun?.run_id ?? '', feedback: feedback.events, retrievalFeedback: retrievalFeedback.entries,
    retrievalFeedbackDiagnostics: retrievalFeedback.diagnostics, bundles: bundles.bundles, selectedBundle: bundles.bundles[0] ?? null,
    glossary: current.glossary ?? { entries: [] }, glossaryDraft: { action: 'insert', abbreviation: '', expansion: '', reason: '', expected_digest: (current.glossary ?? { entries: [] }).digest },
    journey: journey.events, syncScan, page: current.release?.pages?.[0] ?? null, syncRuns: syncRuns.runs,
    sync: syncRuns.runs.find(run => ['queued', 'running'].includes(run.status)) ?? syncRuns.runs[0] ?? null, selectedSync: syncRuns.runs[0] ?? null,
    inventoryConfidence: 'complete', availability: availabilityMap(current.availability ?? {}),
  }
}

export const createDashboardLoadController = ({ api, getState, effects, optionalTimeoutMs = 5_000, setOptionalTimer = setTimeout, clearOptionalTimer = clearTimeout, pollSync, pollEvaluation }) => {
  let generation = 0
  const operations = Object.freeze({ summary: () => api.summary(), releases: () => api.releases(), evaluationPromotions: () => api.evaluationPromotions(), glossary: () => api.glossary() })
  const readOptional = jobs => Promise.all(jobs.map(job => readOptionalJob(job, operations[job], optionalTimeoutMs, setOptionalTimer, clearOptionalTimer)))
  const load = async () => {
    const currentGeneration = ++generation
    const responses = await Promise.all([api.artifacts(), api.evalRuns(), api.evaluationJobs(), api.evaluationSuites(), api.evaluationDrafts(), api.evaluationReplays(), api.feedback(), api.retrievalFeedback?.() ?? { entries: [], diagnostics: [] }, api.syncRuns(), api.reviewBundles(), api.journey(), api.syncScan()])
    effects.succeed(SOURCES.load, requiredState(getState(), responses))
    readOptional(Object.keys(operations)).then(results => { if (currentGeneration === generation) effects.commit({ ...getState(), ...optionalState(getState(), results) }) })
    pollSync(); pollEvaluation()
  }
  const retryOptionalDiagnostics = async () => {
    const currentGeneration = ++generation
    const jobs = (getState().diagnostics ?? []).map(diagnostic => diagnostic.job).filter(job => operations[job])
    if (!jobs.length) return
    effects.commit({ ...getState(), message: 'Retrying unavailable dashboard data; inventory remains visible.' })
    const results = await readOptional(jobs)
    if (currentGeneration === generation) effects.commit({ ...getState(), ...optionalState(getState(), results) })
  }
  return Object.freeze({ load, retryOptionalDiagnostics })
}
