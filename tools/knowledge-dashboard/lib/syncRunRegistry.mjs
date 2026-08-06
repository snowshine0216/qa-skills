import { createAttemptId, createRunId } from '../../../skills/strategy-knowledge/scripts/lib/runIdentity.mjs'
import { createSyncOperationLock } from './syncOperationLock.mjs'
import { createSyncRunStore } from './syncRunStore.mjs'
import { compareRelease, normalizeDiscoveredTargets, selectSyncTargets } from './syncTargets.mjs'
import { aggregateTargetStatus, classifySyncRun, isTerminalTarget } from './syncRunViewModel.mjs'

const active = new Set(['queued', 'running'])
const error = (code, message) => Object.assign(new Error(message), { code })
const phases = () => ['Freeze scope', 'Mirror evidence', 'Convert and diagnose', 'Derive candidates', 'Index and finalize'].map((phase_name, index) => ({ phase_id: `S${index + 1}`, phase_name, status: 'pending', completed: 0, total: 0 }))
const timestamp = now => now().toISOString()
const countsFor = results => results.reduce((sum, result) => ({ writes: sum.writes + (result.counts?.writes ?? 0), downloads: sum.downloads + (result.counts?.downloads ?? 0) }), { writes: 0, downloads: 0 })
const updateAttempt = (run, status, at, errorMessage = null) => ({ ...run, status, error: errorMessage, updated_at: at, attempts: run.attempts.map((attempt, index) => index === run.attempts.length - 1 ? { ...attempt, status, ended_at: at, error: errorMessage } : attempt) })
const attemptFor = (run, mode, keys, at) => ({ ...run, status: 'queued', error: null, updated_at: at, attempts: [...run.attempts, { attempt_id: createAttemptId(run.run_id, run.attempts.length + 1), mode, status: 'queued', started_at: at, ended_at: null, error: null, target_keys: keys }] })
const discoveryError = caught => caught.code ? caught : Object.assign(new Error(caught.message), { code: 'SYNC_DISCOVERY_FAILED' })

export async function createSyncRunRegistry({ roots, configured = [], adapter, operationLock, journal, identity = createRunId, now = () => new Date() }) {
  const store = await createSyncRunStore(roots.syncRoot)
  const lock = operationLock ?? createSyncOperationLock({ syncRoot: roots.syncRoot })
  const boundary = typeof adapter === 'function' ? { start: adapter, discover: async () => configured } : adapter
  const executions = new Set()
  const persist = async (run, type) => { const saved = await store.save(run); const event = { schema_version: 1, run_id: saved.run_id, attempt_id: saved.attempts.at(-1)?.attempt_id, type, at: saved.updated_at }; await store.appendEvent(saved.run_id, event); await journal?.append?.(event); return saved }
  const scanAll = async () => {
    let targets
    try { targets = normalizeDiscoveredTargets(await boundary.discover({ configured, scope: 'all-releases', now })) } catch (caught) { throw discoveryError(caught) }
    const history = await store.list()
    const completed = new Set(history.flatMap(run => (run.target_results ?? []).filter(result => result.status === 'awaiting-review').map(result => result.target_key)))
    const items = Object.freeze(targets.map(target => Object.freeze({ ...target, state: completed.has(target.target_key) ? 'unchanged' : 'changed' })))
    const releaseMap = new Map()
    for (const item of items) { const prior = releaseMap.get(item.release) ?? []; releaseMap.set(item.release, [...prior, item.source_id]) }
    const releases = [...releaseMap].sort(([a], [b]) => compareRelease(a, b)).map(([release, source_ids]) => ({ release, target_count: source_ids.length, source_ids: [...new Set(source_ids)].sort() }))
    return { scanned_at: timestamp(now), configured_count: configured.length, target_count: items.length, releases, items }
  }
  const execute = async (run, keys, lease) => {
    try {
      let current = await store.get(run.run_id)
      current = await persist({ ...current, status: 'running', updated_at: timestamp(now) }, 'attempt-started')
      const results = []
      for (const target of current.targets.filter(item => keys.includes(item.target_key))) {
        const result = await boundary.start({ ...target, run_id: current.run_id, mode: current.attempts.at(-1).mode, runDir: `${store.syncRoot}/runs/${current.run_id}/targets/${target.target_key}`, operationLease: lease, update: async () => {} })
        results.push({ target_key: target.target_key, source_id: target.source_id, release: target.release, status: result.status ?? 'awaiting-review', snapshot_id: result.snapshot_id ?? null, counts: result.counts ?? { writes: 0, downloads: 0 }, retry_eligible: result.retry_eligible ?? ['partial', 'failed', 'interrupted'].includes(result.status), resume_eligible: result.resume_eligible ?? result.status === 'interrupted', ...result })
      }
      current = await store.get(run.run_id)
      const byKey = new Map(current.target_results.map(result => [result.target_key, result])); for (const result of results) byKey.set(result.target_key, result)
      const target_results = current.targets.map(target => byKey.get(target.target_key) ?? { target_key: target.target_key, source_id: target.source_id, release: target.release, status: 'queued', counts: { writes: 0, downloads: 0 }, retry_eligible: false, resume_eligible: false })
      const done = target_results.filter(isTerminalTarget); const status = done.length === target_results.length ? aggregateTargetStatus(target_results) : 'interrupted'
      await lease.release()
      await persist(updateAttempt({ ...current, target_results, completed_targets: done.length, total_targets: current.targets.length, counts: countsFor(results), status }, status, timestamp(now)), 'attempt-finished')
    } catch (caught) {
      await lease.release().catch(() => {})
      const current = await store.get(run.run_id)
      await persist(updateAttempt(current, 'interrupted', timestamp(now), caught.message), 'attempt-failed')
    }
  }
  const track = promise => { executions.add(promise); void promise.finally(() => executions.delete(promise)) }
  const startScope = async request => {
    const lease = await lock.acquire({ runId: 'sync-scope', mode: 'start' }).catch(() => { throw error('ACTIVE_SYNC_OPERATION', 'An active sync operation exists') })
    try {
      const scan = await scanAll(); let targets
      try { targets = selectSyncTargets(scan.items, request) } catch (caught) { throw caught }
      if (!targets.length) throw error(request.scope === 'release' ? 'STALE_RELEASE_SCOPE' : 'NO_SYNC_TARGETS', request.scope === 'release' ? 'Selected release is no longer available' : 'No sync targets discovered')
      const runId = identity({ sourceId: request.scope === 'release' ? 'release' : 'all-releases', release: request.release ?? 'all', now })
      await store.reserve(runId); const at = timestamp(now)
      const base = { schema_version: 4, run_id: runId, scope: request.scope, selected_release: request.scope === 'release' ? request.release.trim() : null, targets, target_results: [], completed_targets: 0, total_targets: targets.length, status: 'queued', phases: phases(), attempts: [], items: [], blockers: [], artifacts: [], counts: { writes: 0, downloads: 0 }, created_at: at, updated_at: at }
      const run = attemptFor(base, 'start', targets.map(target => target.target_key), at)
      await persist(run, 'run-created'); track(execute(run, run.attempts.at(-1).target_keys, lease)); return run
    } catch (caught) { await lease.release().catch(() => {}); throw discoveryError(caught) }
  }
  const restart = async (runId, mode) => {
    const run = await store.get(runId); if (active.has(run.status)) throw error('ACTIVE_SYNC_OPERATION', 'An active sync operation exists')
    const eligible = run.target_results.filter(result => mode === 'resume' ? result.resume_eligible : result.retry_eligible && ['partial', 'failed', 'interrupted'].includes(result.status)).map(result => result.target_key)
    if (!eligible.length) throw error('NO_ELIGIBLE_SYNC_TARGETS', 'No eligible sync targets')
    const lease = await lock.acquire({ runId, mode }).catch(() => { throw error('ACTIVE_SYNC_OPERATION', 'An active sync operation exists') })
    const queued = attemptFor(run, mode, eligible, timestamp(now)); await persist(queued, 'attempt-queued'); track(execute(queued, eligible, lease)); return queued
  }
  const list = async () => {
    const rows = await store.list()
    const latest = new Set(rows.flatMap(run => run.targets?.map(target => target.target_key) ?? []).filter((key, index, keys) => index === keys.indexOf(key)))
    return rows.map(run => ({ ...classifySyncRun(run), is_latest: (run.targets ?? []).some(target => latest.has(target.target_key)) }))
  }
  return { scanAll, startScope, startAll: request => startScope(request?.scope === 'all-configured-sources' ? { scope: 'all-releases' } : request), start: input => startScope({ scope: 'release', release: input.release }), get: async id => classifySyncRun(await store.get(id)), list, resume: id => restart(id, 'resume'), retryFailed: id => restart(id, 'retry-failed'), waitForIdle: () => Promise.all([...executions]), syncRoot: store.syncRoot }
}
