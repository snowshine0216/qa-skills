import { createAttemptId, createRunId } from '../../../skills/strategy-knowledge/scripts/lib/runIdentity.mjs'
import { createSyncOperationLock } from './syncOperationLock.mjs'
import { createSyncRunStore } from './syncRunStore.mjs'
import { codePointCompare, compareRelease, normalizeDiscoveredTargets, selectSyncTargets } from './syncTargets.mjs'
import { aggregateTargetStatus, classifiedTargetResults, classifySyncRun, isTerminalTarget } from './syncRunViewModel.mjs'

const active = new Set(['queued', 'running'])
const error = (code, message) => Object.assign(new Error(message), { code })
const phases = () => ['Freeze scope', 'Mirror evidence', 'Convert and diagnose', 'Derive candidates', 'Index and finalize'].map((phase_name, index) => ({ phase_id: `S${index + 1}`, phase_name, status: 'pending', completed: 0, total: 0 }))
const timestamp = now => now().toISOString()
const countsFor = results => results.reduce((sum, result) => ({ writes: sum.writes + (result.counts?.writes ?? 0), downloads: sum.downloads + (result.counts?.downloads ?? 0) }), { writes: 0, downloads: 0 })
const updateAttempt = (run, status, at, errorMessage = null) => ({ ...run, status, error: errorMessage, updated_at: at, attempts: run.attempts.map((attempt, index) => index === run.attempts.length - 1 ? { ...attempt, status, ended_at: at, error: errorMessage } : attempt) })
const attemptFor = (run, mode, keys, at) => ({ ...run, status: 'queued', error: null, updated_at: at, attempts: [...run.attempts, { attempt_id: createAttemptId(run.run_id, run.attempts.length + 1), mode, status: 'queued', started_at: at, ended_at: null, error: null, target_keys: keys }] })
const discoveryError = caught => caught.code ? caught : Object.assign(new Error(caught.message), { code: 'SYNC_DISCOVERY_FAILED' })
const completedStates = new Set(['awaiting-review', 'partial', 'failed', 'interrupted'])
const latestTargetStates = runs => runs.reduce((states, run) => {
  for (const result of classifiedTargetResults(run)) if (!states.has(result.target_key) && completedStates.has(result.status)) states.set(result.target_key, result.status)
  return states
}, new Map())
const mergeResults = (run, results) => {
  const byKey = new Map(run.target_results.map(result => [result.target_key, result]))
  for (const result of results) byKey.set(result.target_key, result)
  return run.targets.map(target => byKey.get(target.target_key) ?? { target_key: target.target_key, source_id: target.source_id, release: target.release, status: 'queued', counts: { writes: 0, downloads: 0 }, retry_eligible: false, resume_eligible: false })
}
const phaseProgress = (phases, patch) => phases.map(phase => phase.phase_id === patch.phase_id ? { ...phase, ...patch, status: patch.status ?? 'running' } : phase)
const aggregateFields = results => ({
  counts: countsFor(results),
  items: results.flatMap(result => result.items ?? []),
  blockers: results.flatMap(result => result.blockers ?? []),
  artifacts: results.flatMap(result => result.artifacts ?? []),
  snapshots: results.map(result => result.snapshot_id).filter(Boolean),
})

const createPersist = (store, journal) => async (run, type) => {
  const saved = await store.save(run)
  const event = { schema_version: 1, run_id: saved.run_id, attempt_id: saved.attempts.at(-1)?.attempt_id, type, at: saved.updated_at }
  await store.appendEvent(saved.run_id, event)
  await journal?.append?.(event)
  return saved
}
const createScanAll = ({ boundary, configured, now, store }) => async () => {
  let targets
  try { targets = normalizeDiscoveredTargets(await boundary.discover({ configured, scope: 'all-releases', now })) } catch (caught) { throw discoveryError(caught) }
  const states = latestTargetStates(await store.list())
  const items = Object.freeze(targets.map(target => Object.freeze({ ...target, state: states.get(target.target_key) === 'awaiting-review' ? 'unchanged' : 'changed' })))
  const grouped = items.reduce((map, item) => map.set(item.release, [...(map.get(item.release) ?? []), item.source_id]), new Map())
  const releases = [...grouped].sort(([a], [b]) => compareRelease(a, b)).map(([release, source_ids]) => ({ release, target_count: source_ids.length, source_ids: [...new Set(source_ids)].sort(codePointCompare) }))
  return { scanned_at: timestamp(now), configured_count: configured.length, target_count: items.length, releases, items }
}
const validatedTargetResult = result => {
  if (!completedStates.has(result?.status)) {
    throw error('INVALID_SYNC_TARGET_RESULT', 'Sync target result status is required and must be terminal')
  }
  return result
}
const targetResult = (target, input) => {
  const result = validatedTargetResult(input)
  return {
    target_key: target.target_key, source_id: target.source_id, release: target.release,
    status: result.status, snapshot_id: result.snapshot_id ?? null,
    counts: result.counts ?? { writes: 0, downloads: 0 },
    retry_eligible: result.retry_eligible ?? ['partial', 'failed', 'interrupted'].includes(result.status),
    resume_eligible: result.resume_eligible ?? result.status === 'interrupted', ...result,
  }
}
const progressUpdater = ({ now, persist, store, runId }) => async patch => {
  const live = await store.get(runId)
  const phases = patch.phase_id ? phaseProgress(live.phases, patch) : live.phases
  return persist({ ...live, phases, updated_at: timestamp(now) }, 'phase-progress')
}
const withTargetResults = (run, target_results) => ({
  ...run, target_results, completed_targets: target_results.filter(isTerminalTarget).length,
  total_targets: run.targets.length, ...aggregateFields(target_results),
})
const interruptedResults = (run, target, caught) => mergeResults(run, target ? [targetResult(target, {
  status: 'interrupted', diagnosis: caught.message, retry_eligible: true, resume_eligible: true,
})] : []).map(result => result.status === 'queued' ? { ...result, resume_eligible: true } : result)
const releaseLease = async lease => {
  try { await lease.release() } catch (_firstError) {
    try { await lease.release() } catch (caught) {
      throw Object.assign(new Error(caught.message, { cause: caught }), { code: 'SYNC_LEASE_RELEASE_FAILED' })
    }
  }
}
const executionError = (caught, target) => Object.assign(new Error(caught.message, { cause: caught }), { target })
const finishedRun = ({ current, target_results, status, now, errorMessage = null }) => updateAttempt(
  {
    ...withTargetResults(current, target_results), status,
    phases: current.phases.map(phase => phase.status === 'running' ? { ...phase, status: 'complete' } : phase),
  },
  status, timestamp(now), errorMessage,
)
const completedStatus = results => results.every(isTerminalTarget) ? aggregateTargetStatus(results) : 'interrupted'
const createTargetExecution = ({ boundary, now, persist, store }) => async (run, keys, lease) => {
  let current = await store.get(run.run_id)
  current = await persist({ ...current, status: 'running', updated_at: timestamp(now) }, 'attempt-started')
  const results = []
  for (const target of current.targets.filter(item => keys.includes(item.target_key))) {
    const update = progressUpdater({ now, persist, store, runId: run.run_id })
    let result
    try {
      result = targetResult(target, await boundary.start({ ...target, run_id: current.run_id, mode: current.attempts.at(-1).mode, runDir: `${store.syncRoot}/runs/${current.run_id}/targets/${target.target_key}`, operationLease: lease, update }))
    } catch (caught) {
      const live = await store.get(run.run_id)
      return {
        current: live, target_results: interruptedResults(live, target, caught),
        status: 'interrupted', errorMessage: caught.message, event: 'attempt-failed',
      }
    }
    results.push(result)
    try {
      const live = await store.get(run.run_id)
      current = await persist({ ...withTargetResults(live, mergeResults(live, [result])), updated_at: timestamp(now) }, 'target-finished')
    } catch (caught) { throw executionError(caught, target) }
  }
  const target_results = mergeResults(current, results)
  return { current, target_results, status: completedStatus(target_results), errorMessage: null, event: 'attempt-finished' }
}
const interruptedOutcome = async ({ caught, now, run, store }) => {
  const current = await store.get(run.run_id)
  const durable = current.target_results?.find(result => result.target_key === caught.target?.target_key)
  const target_results = interruptedResults(current, durable && isTerminalTarget(durable) ? null : caught.target, caught)
  const status = caught.code === 'SYNC_LEASE_RELEASE_FAILED' ? 'interrupted' : completedStatus(target_results)
  return { current, target_results, status, errorMessage: caught.message, event: 'attempt-failed', now }
}
const interruptQueuedAttempt = async ({ caught, now, persist, queued, store }) => {
  const current = await store.get(queued.run_id)
  if (current.attempts.at(-1)?.attempt_id !== queued.attempts.at(-1).attempt_id) return
  const target_results = interruptedResults(current, null, caught)
  await persist(finishedRun({ current, target_results, status: 'interrupted', now, errorMessage: caught.message }), 'attempt-failed')
}
const createExecute = ({ boundary, now, persist, store }) => async (run, keys, lease) => {
  try {
    const outcome = await createTargetExecution({ boundary, now, persist, store })(run, keys, lease)
    await releaseLease(lease)
    await persist(finishedRun({ ...outcome, now }), outcome.event)
  } catch (caught) {
    try {
      await releaseLease(lease).catch(() => {})
      await persist(finishedRun(await interruptedOutcome({ caught, now, run, store })), 'attempt-failed')
    } finally { await releaseLease(lease).catch(() => {}) }
  }
}
const createTracker = () => {
  const executions = new Set()
  const track = promise => {
    executions.add(promise)
    void promise.then(() => executions.delete(promise), () => executions.delete(promise))
  }
  return { track, waitForIdle: () => Promise.all([...executions]) }
}
const startError = request => error(request.scope === 'release' ? 'STALE_RELEASE_SCOPE' : 'NO_SYNC_TARGETS', request.scope === 'release' ? 'Selected release is no longer available' : 'No sync targets discovered')
const createStartScope = ({ execute, identity, lock, now, persist, scanAll, store, track }) => async request => {
  const lease = await lock.acquire({ runId: 'sync-scope', mode: 'start' }).catch(() => { throw error('ACTIVE_SYNC_OPERATION', 'An active sync operation exists') })
  let run, reservation
  try {
    const targets = selectSyncTargets((await scanAll()).items, request)
    if (!targets.length) throw startError(request)
    const runId = identity({ sourceId: request.scope === 'release' ? 'release' : 'all-releases', release: request.release ?? 'all', now })
    reservation = await store.reserve(runId)
    const at = timestamp(now)
    const base = { schema_version: 4, run_id: runId, scope: request.scope, selected_release: request.scope === 'release' ? request.release.trim() : null, targets, target_results: [], completed_targets: 0, total_targets: targets.length, status: 'queued', phases: phases(), attempts: [], items: [], blockers: [], artifacts: [], counts: { writes: 0, downloads: 0 }, created_at: at, updated_at: at }
    run = attemptFor(base, 'start', targets.map(target => target.target_key), at)
    await persist(run, 'run-created'); track(execute(run, run.attempts.at(-1).target_keys, lease)); return run
  } catch (caught) {
    try {
      if (run) await interruptQueuedAttempt({ caught, now, persist, queued: run, store }).catch(() => {})
      if (reservation) await store.abandonReservation(reservation).catch(() => {})
    }
    finally { await releaseLease(lease).catch(() => {}) }
    throw run ? caught : discoveryError(caught)
  }
}
const eligibleKeys = (run, mode) => {
  const recovery = classifySyncRun(run).recovery
  return mode === 'resume' ? recovery.resume_target_keys : recovery.retry_target_keys
}
const createRestart = ({ execute, lock, now, persist, store, track }) => async (runId, mode) => {
  const run = await store.get(runId)
  if (active.has(run.status)) throw error('ACTIVE_SYNC_OPERATION', 'An active sync operation exists')
  const keys = eligibleKeys(run, mode)
  if (!keys.length) throw error('NO_ELIGIBLE_SYNC_TARGETS', 'No eligible sync targets')
  const lease = await lock.acquire({ runId, mode }).catch(() => { throw error('ACTIVE_SYNC_OPERATION', 'An active sync operation exists') })
  let queued
  try {
    queued = attemptFor(run, mode, keys, timestamp(now))
    await persist(queued, 'attempt-queued'); track(execute(queued, keys, lease)); return queued
  } catch (caught) {
    try {
      if (queued) await interruptQueuedAttempt({ caught, now, persist, queued, store }).catch(() => {})
    } finally { await releaseLease(lease).catch(() => {}) }
    throw caught
  }
}
const createList = store => async () => {
  const rows = await store.list()
  const latest = rows.reduce((map, run) => (run.targets ?? []).reduce((next, target) => next.has(target.target_key) ? next : next.set(target.target_key, run.run_id), map), new Map())
  return rows.map(run => ({ ...classifySyncRun(run), is_latest: (run.targets ?? []).some(target => latest.get(target.target_key) === run.run_id) }))
}
const createRegistry = async ({ roots, configured = [], adapter, operationLock, journal, identity = createRunId, now = () => new Date() }) => {
  const store = await createSyncRunStore(roots.syncRoot)
  const lock = operationLock ?? createSyncOperationLock({ syncRoot: roots.syncRoot })
  const boundary = typeof adapter === 'function' ? { start: adapter, discover: async () => configured } : adapter
  const persist = createPersist(store, journal)
  const scanAll = createScanAll({ boundary, configured, now, store })
  const tracker = createTracker()
  const execute = createExecute({ boundary, now, persist, store })
  const startScope = createStartScope({ execute, identity, lock, now, persist, scanAll, store, ...tracker })
  const restart = createRestart({ execute, lock, now, persist, store, ...tracker })
  return { scanAll, startScope, startAll: request => startScope(request?.scope === 'all-configured-sources' ? { scope: 'all-releases' } : request), start: input => startScope({ scope: 'release', release: input.release }), get: async id => classifySyncRun(await store.get(id)), list: createList(store), resume: id => restart(id, 'resume'), retryFailed: id => restart(id, 'retry-failed'), waitForIdle: tracker.waitForIdle, syncRoot: store.syncRoot }
}

export const createSyncRunRegistry = input => createRegistry(input)
