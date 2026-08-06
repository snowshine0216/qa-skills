import { createAttemptId, createRunId } from '../../../skills/strategy-knowledge/scripts/lib/runIdentity.mjs'
import { createSyncOperationLock } from './syncOperationLock.mjs'
import { createSyncRunStore } from './syncRunStore.mjs'

const activeStatuses = new Set(['queued', 'running'])
const configuredKey = input => `${input.source_id}/${input.release}`
const targetKey = child => child.target_key ?? configuredKey(child)
const childSortKey = child => `${child.source_id}/${child.release}/${targetKey(child)}`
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

const freezeChildren = children => Object.freeze([...children].map(child => Object.freeze({ ...child })))
const deterministicChildren = children => freezeChildren([...children].sort((left, right) => childSortKey(left).localeCompare(childSortKey(right))).map(child => ({
  ...child,
  target_key: targetKey(child),
  runDir: child.runDir ?? child.run_dir ?? null,
})))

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
    const result = await adapter.start({ ...current, mode, runDir: `${store.syncRoot}/runs/${current.run_id}`, operationLease: lease, update })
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
  let allSyncActive = false
  const timestamp = () => now().toISOString()
  const persist = createPersistence({ store, journal })
  const boundary = typeof adapter === 'function'
    ? { start: adapter, discover: async ({ configured: sources }) => deterministicChildren(sources) }
    : {
        start: adapter.start,
        discover: adapter.discover ?? (async ({ configured: sources }) => deterministicChildren(sources)),
      }
  const execute = createExecutor({ store, adapter: boundary, persist, timestamp })
  const start = createStarter({
    allowed: new Set(configured.map(configuredKey)), identity, now, lock, store,
    persist, execute, executions, timestamp,
  })
  const get = runId => store.get(runId)
  const launch = async (run, mode) => {
    const lease = await lock.acquire({ runId: run.run_id, mode })
    const attempted = appendAttempt(run, mode, timestamp())
    await persist(attempted, 'attempt-queued', { mode })
    track(executions, run.scope === 'all-configured-sources' ? executeAll(attempted, lease) : execute(attempted, mode, lease))
    return attempted
  }
  const restart = async (runId, mode) => {
    const run = await get(runId)
    if (activeStatuses.has(run.status)) throw new Error('An active sync already exists')
    return launch(run, mode)
  }
  const list = () => listWithLatest(store)
  const waitForIdle = () => Promise.all([...executions])
  const scanAll = async () => {
    const prior = (await list()).find(run => run.scope === 'all-configured-sources')
    const items = configured.map(source => ({ ...source, state: prior ? 'unchanged' : 'changed' }))
    return {
      scope: 'all-configured-sources', scanned_at: timestamp(), configured_count: items.length,
      changed: items.filter(item => item.state === 'changed').length,
      unchanged: items.filter(item => item.state === 'unchanged').length,
      items,
    }
  }
  const executeAll = async (initial, lease) => {
    let released = false
    const release = async () => { if (!released) { await lease.release(); released = true } }
    try {
      await persist({ ...initial, status: 'running', updated_at: timestamp() }, 'attempt-started', { mode: 'start-all' })
      const results = []
      for (const [index, child] of initial.children.entries()) {
        const update = async patch => {
          const live = await get(initial.run_id)
          const percent = Math.min(99, Math.floor(((index + ((patch.percent ?? 0) / 100)) / initial.children.length) * 100))
          await persist({ ...live, ...patch, percent, phases: patch.phase_id ? updatePhase(live.phases, patch) : live.phases, status: 'running', updated_at: timestamp() }, 'phase-progress', { ...patch, percent, source_id: child.source_id })
        }
        const result = await boundary.start({ ...child, run_id: initial.run_id, runDir: `${store.syncRoot}/runs/${initial.run_id}/children/${child.target_key}`, operationLease: lease, mode: 'start', update })
        results.push({ child, result })
        const live = await get(initial.run_id)
        await persist({ ...live, completed_sources: index + 1, updated_at: timestamp() }, 'source-completed', { source_id: child.source_id, status: result.status })
      }
      const items = results.flatMap(({ child, result }) => (result.items?.length ? result.items : [{ item_id: `${child.source_id}:summary`, ...child, state: result.status === 'awaiting-review' ? 'unchanged' : 'blocked', diagnosis: result.error ?? null, retry_eligible: result.status !== 'awaiting-review', resume_eligible: result.status === 'interrupted' }]))
      const statuses = results.map(({ result }) => result.status)
      const terminal = statuses.some(status => status === 'failed') ? 'failed' : statuses.some(status => ['partial', 'interrupted'].includes(status)) ? 'partial' : 'awaiting-review'
      const counts = results.reduce((sum, { result }) => ({ writes: sum.writes + (result.counts?.writes ?? 0), downloads: sum.downloads + (result.counts?.downloads ?? 0) }), { writes: 0, downloads: 0 })
      const live = await get(initial.run_id)
      await release()
      await persist(finishAttempt({ ...live, status: terminal, percent: 100, completed_sources: initial.children.length, total_sources: initial.children.length, items, counts, blockers: results.flatMap(({ result }) => result.blockers ?? []), phases: closeVisitedPhases(live.phases) }, terminal, timestamp()), 'attempt-finished', { status: terminal })
    } catch (error) {
      await release()
      const live = await get(initial.run_id)
      await persist(finishAttempt(live, 'failed', timestamp(), error.message), 'attempt-failed', { error: error.message })
    } finally { await release() }
  }
  const startAll = async input => {
    if (input?.scope !== 'all-configured-sources' || Object.keys(input).length !== 1) throw new Error('Sync scope must be all-configured-sources')
    if (allSyncActive) throw new Error('An active sync already exists')
    allSyncActive = true
    const runId = identity({ sourceId: 'all-configured-sources', release: 'all', now })
    const lease = await lock.acquire({ runId: 'all-configured-sources', mode: 'start-all' })
    try {
      const active = (await list()).find(run => run.scope === input.scope && activeStatuses.has(run.status))
      if (active) throw new Error('An active sync already exists')
      const discovered = await boundary.discover({ configured, scope: input.scope, now })
      const children = deterministicChildren(discovered)
      const prior = (await list()).find(run => run.scope === input.scope)
      await store.reserve(runId)
      const created = timestamp()
      const base = {
        schema_version: 3, run_id: runId, scope: input.scope, source_id: 'all-configured-sources', release: 'all',
        children, status: 'queued', phases: initialPhases(), attempts: [],
        items: [], blockers: [], artifacts: [], previous_run_id: prior?.run_id ?? null,
        completed_sources: 0, total_sources: children.length, percent: 0, created_at: created, updated_at: created,
      }
      const attempted = appendAttempt(base, 'start-all', created)
      await persist(attempted, 'run-created', { mode: 'start-all', scope: input.scope })
      track(executions, executeAll(attempted, lease).finally(() => { allSyncActive = false }))
      return attempted
    } catch (error) {
      allSyncActive = false
      await lease.release()
      throw error
    }
  }
  return {
    start, startAll, scanAll, get, list, waitForIdle, syncRoot: store.syncRoot,
    resume: runId => restart(runId, 'resume'), retryFailed: runId => restart(runId, 'retry-failed'),
  }
}
