import { createAttemptId, createRunId } from '../../../skills/strategy-knowledge/scripts/lib/runIdentity.mjs'
import { createSyncOperationLock } from './syncOperationLock.mjs'
import { createSyncRunStore } from './syncRunStore.mjs'

const activeStatuses = new Set(['queued', 'running'])
const configuredKey = input => `${input.source_id}/${input.release}`
const phaseDefinitions = [
  ['S1', 'Freeze scope'], ['S2', 'Mirror evidence'], ['S3', 'Convert and diagnose'],
  ['S4', 'Derive candidates'], ['S5', 'Index and finalize'],
]
const initialPhases = () => phaseDefinitions.map(([phase_id, phase_name]) => ({ phase_id, phase_name, status: 'pending', completed: 0, total: 0 }))
const eventFor = (run, type, at, detail = {}) => ({ schema_version: 1, run_id: run.run_id, attempt_id: run.attempts.at(-1)?.attempt_id, type, at, ...detail })

const updatePhase = (phases, patch) => {
  const activeIndex = phases.findIndex(phase => phase.phase_id === patch.phase_id)
  return phases.map((phase, index) => {
    if (index < activeIndex) return { ...phase, status: 'complete' }
    if (index === activeIndex) return { ...phase, ...patch, status: patch.status ?? 'running' }
    return phase
  })
}

const closeVisitedPhases = phases => phases.map(phase => (
  phase.status === 'running' ? { ...phase, status: 'complete' } : phase
))

const appendAttempt = (run, mode, at) => {
  const attempt = { attempt_id: createAttemptId(run.run_id, run.attempts.length + 1), mode, status: 'queued', started_at: at, ended_at: null }
  return { ...run, attempts: [...run.attempts, attempt], status: 'queued', error: null, updated_at: at }
}

const finishAttempt = (run, status, at, error = null) => ({
  ...run, status, error, updated_at: at,
  attempts: run.attempts.map((attempt, index) => index === run.attempts.length - 1
    ? { ...attempt, status, ended_at: at, error }
    : attempt),
})

const createPersistence = ({ store, journal }) => async (run, type, detail = {}) => {
  const saved = await store.save(run)
  const event = eventFor(saved, type, saved.updated_at, detail)
  await store.appendEvent(saved.run_id, event)
  await journal?.append?.(event)
  return saved
}

const createExecutor = ({ store, adapter, persist, timestamp }) => async (initial, mode, lease) => {
  const get = runId => store.get(runId)
  let leaseReleased = false
  const releaseLease = async () => {
    if (leaseReleased) return
    await lease.release()
    leaseReleased = true
  }
  try {
    let current = await get(initial.run_id)
    current = await persist({ ...current, status: 'running', updated_at: timestamp() }, 'attempt-started', { mode })
    const update = async patch => {
      const live = await get(initial.run_id)
      const phases = patch.phase_id ? updatePhase(live.phases, patch) : live.phases
      await persist({ ...live, ...patch, phases, status: 'running', updated_at: timestamp() }, 'phase-progress', patch)
    }
    const result = await adapter({ ...current, mode, runDir: `${store.syncRoot}/runs/${current.run_id}`, operationLease: lease, update })
    const live = await get(initial.run_id)
    const terminal = result.status ?? 'awaiting-review'
    const finished = { ...live, ...result, phases: closeVisitedPhases(live.phases) }
    await releaseLease()
    await persist(finishAttempt(finished, terminal, timestamp()), 'attempt-finished', { status: terminal })
  } catch (error) {
    await releaseLease()
    const live = await get(initial.run_id)
    await persist(finishAttempt(live, 'failed', timestamp(), error.message), 'attempt-failed', { error: error.message })
  } finally { await releaseLease() }
}

const track = (executions, promise) => {
  executions.add(promise)
  void promise.finally(() => executions.delete(promise))
}

const createStarter = ({ allowed, identity, now, lock, store, persist, execute, executions, timestamp }) => async input => {
  if (!allowed.has(configuredKey(input))) throw new Error('Only configured source releases can be synchronized')
  const runId = identity({ sourceId: input.source_id, release: input.release, now })
  const lease = await lock.acquire({ runId, mode: 'start' })
  try {
    const prior = (await store.list()).find(run => configuredKey(run) === configuredKey(input))
    await store.reserve(runId)
    const created = timestamp()
    const base = {
      schema_version: 2, run_id: runId, ...input, status: 'queued', phases: initialPhases(), attempts: [],
      blockers: [], artifacts: [], previous_run_id: prior?.run_id ?? null, created_at: created, updated_at: created,
    }
    const attempted = appendAttempt(base, 'start', created)
    await persist(attempted, 'run-created', { mode: 'start' })
    track(executions, execute(attempted, 'start', lease))
    return attempted
  } catch (error) { await lease.release(); throw error }
}

const listWithLatest = async store => {
  const rows = await store.list()
  const latest = new Set(rows.reduce((values, run) => {
    const key = configuredKey(run)
    return values.some(value => value.key === key) ? values : [...values, { key, run_id: run.run_id }]
  }, []).map(value => value.run_id))
  return rows.map(run => ({ ...run, is_latest: latest.has(run.run_id) }))
}

export async function createSyncRunRegistry({ roots, configured, adapter, operationLock, journal, identity = createRunId, now = () => new Date() }) {
  const store = await createSyncRunStore(roots.syncRoot)
  const lock = operationLock ?? createSyncOperationLock({ syncRoot: roots.syncRoot })
  const executions = new Set()
  const timestamp = () => now().toISOString()
  const persist = createPersistence({ store, journal })
  const execute = createExecutor({ store, adapter, persist, timestamp })
  const start = createStarter({
    allowed: new Set(configured.map(configuredKey)), identity, now, lock, store,
    persist, execute, executions, timestamp,
  })
  const get = runId => store.get(runId)
  const launch = async (run, mode) => {
    const lease = await lock.acquire({ runId: run.run_id, mode })
    const attempted = appendAttempt(run, mode, timestamp())
    await persist(attempted, 'attempt-queued', { mode })
    track(executions, execute(attempted, mode, lease))
    return attempted
  }
  const restart = async (runId, mode) => {
    const run = await get(runId)
    if (activeStatuses.has(run.status)) throw new Error('Sync run is already active')
    return launch(run, mode)
  }
  const list = () => listWithLatest(store)
  const waitForIdle = () => Promise.all([...executions])
  return {
    start, get, list, waitForIdle,
    resume: runId => restart(runId, 'resume'), retryFailed: runId => restart(runId, 'retry-failed'),
  }
}
