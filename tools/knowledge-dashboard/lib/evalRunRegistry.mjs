import { randomBytes } from 'node:crypto'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { EVALUATION_SUITES } from './evalRunAdapter.mjs'
import { createSyncOperationLock } from './syncOperationLock.mjs'

const RUN_ID = /^eval-(?:phase0|phase45|retrieval-all)-[A-Za-z0-9._-]+$/
const atomicJson = async (path, value) => {
  const temporary = `${path}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`)
  await rename(temporary, path)
}
const defaultIdentity = ({ suite, now }) => {
  const timestamp = now().toISOString().replace(/[-:.]/g, '')
  return `eval-${suite}-${timestamp}-${randomBytes(4).toString('hex')}`
}
const storeFor = async roots => {
  const storeRoot = join(roots.stateRoot, 'evaluation-runs')
  await mkdir(storeRoot, { recursive: true })
  const pathFor = id => join(storeRoot, `${id}.json`)
  const save = async run => { await atomicJson(pathFor(run.run_id), run); return run }
  const get = async id => {
    if (!RUN_ID.test(id)) throw new Error(`Unknown evaluation job "${id}"`)
    try { return JSON.parse(await readFile(pathFor(id), 'utf8')) } catch (error) { if (error.code === 'ENOENT') throw new Error(`Unknown evaluation job "${id}"`); throw error }
  }
  const list = async () => {
    const entries = await readdir(storeRoot, { withFileTypes: true })
    const rows = await Promise.all(entries.filter(entry => entry.isFile() && entry.name.endsWith('.json')).map(entry => readFile(join(storeRoot, entry.name), 'utf8').then(JSON.parse)))
    return rows.sort((left, right) => right.created_at.localeCompare(left.created_at))
  }
  return { save, get, list }
}
const journalEvent = (run, type) => ({
  type: `evaluation.${type}`, actor: 'evaluation-runner', summary: `Evaluation ${run.run_id} ${type}`,
  run_id: run.run_id, artifact_id: `evaluation:${run.run_id}`, artifact_digest: run.result_digest ?? null,
})
const track = (executions, promise) => {
  executions.add(promise)
  void promise.finally(() => executions.delete(promise))
}

export async function createEvaluationRunRegistry({ roots, adapter, operationLock, journal, identity = defaultIdentity, now = () => new Date() }) {
  const store = await storeFor(roots)
  const lock = operationLock ?? createSyncOperationLock({ syncRoot: roots.stateRoot })
  const executions = new Set()
  const persist = async (run, event) => {
    const saved = await store.save(run)
    if (event) await journal?.append?.(journalEvent(saved, event))
    return saved
  }
  const execute = async (initial, lease) => {
    let leaseReleased = false
    const releaseLease = async () => {
      if (leaseReleased) return
      await lease.release()
      leaseReleased = true
    }
    try {
      await persist({ ...initial, status: 'running', updated_at: now().toISOString() }, 'started')
      const update = async patch => {
        const live = await store.get(initial.run_id)
        const progress = [...live.progress, { ...patch, at: now().toISOString() }]
        await persist({ ...live, ...patch, progress, status: 'running', updated_at: now().toISOString() })
      }
      const result = await adapter({ ...initial, runDir: join(roots.evaluationRoot, initial.run_id), update })
      const live = await store.get(initial.run_id)
      await releaseLease()
      await persist({ ...live, ...result, status: 'completed', percent: 100, ended_at: now().toISOString(), updated_at: now().toISOString() }, 'completed')
    } catch (error) {
      await releaseLease()
      const live = await store.get(initial.run_id)
      await persist({ ...live, status: 'failed', error: error.message, ended_at: now().toISOString(), updated_at: now().toISOString() }, 'failed')
    } finally { await releaseLease() }
  }
  const start = async ({ suite }) => {
    if (!EVALUATION_SUITES.includes(suite)) throw new Error('Supported suite is phase0, phase45, or retrieval-all')
    const created = now().toISOString()
    const runId = identity({ suite, now })
    const lease = await lock.acquire({ runId, mode: 'start', operation: 'evaluation' })
    try {
      const initial = {
        schema_version: 1, run_id: runId, suite, status: 'queued', percent: 0, progress: [],
        output_path: join(roots.evaluationRoot, runId), created_at: created, updated_at: created, ended_at: null, error: null,
      }
      await persist(initial, 'queued')
      track(executions, execute(initial, lease))
      return initial
    } catch (error) { await lease.release(); throw error }
  }
  return { start, get: store.get, list: store.list, waitForIdle: () => Promise.all([...executions]) }
}
