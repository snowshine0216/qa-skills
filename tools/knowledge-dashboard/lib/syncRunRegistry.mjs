import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const activeStatuses = new Set(['queued', 'running'])
const configuredKey = input => `${input.source_id}/${input.release}`
const runPath = (root, id) => join(root, `${id}.json`)
const writeRun = (root, run) => writeFile(runPath(root, run.run_id), `${JSON.stringify(run, null, 2)}\n`)

const loadRuns = async root => {
  let names = []
  try { names = await readdir(root) } catch (error) { if (error.code !== 'ENOENT') throw error }
  const rows = await Promise.all(names.filter(name => name.endsWith('.json')).map(async name => JSON.parse(await readFile(join(root, name), 'utf8'))))
  return new Map(rows.map(run => [run.run_id, run]))
}

export async function createSyncRunRegistry({ stateRoot, configured, adapter }) {
  await mkdir(stateRoot, { recursive: true })
  const runs = await loadRuns(stateRoot)
  await Promise.all([...runs.values()].filter(run => activeStatuses.has(run.status)).map(async run => {
    const interrupted = { ...run, status: 'interrupted', updated_at: new Date().toISOString() }
    runs.set(run.run_id, interrupted)
    await writeRun(stateRoot, interrupted)
  }))
  const allowed = new Set(configured.map(configuredKey))
  const persist = async run => { runs.set(run.run_id, run); await writeRun(stateRoot, run); return run }
  const get = async id => {
    const run = runs.get(id)
    if (!run) throw new Error(`Unknown sync run "${id}"`)
    return run
  }
  const execute = async (run, mode) => {
    const update = async patch => {
      const current = await get(run.run_id)
      if ((patch.percent ?? current.percent) < current.percent) throw new Error('Sync progress must be monotonic')
      const next = { ...current, ...patch, status: 'running', updated_at: new Date().toISOString() }
      next.progress_history = [...current.progress_history, { stage: next.stage, percent: next.percent, completed: next.completed, at: next.updated_at }]
      await persist(next)
    }
    try {
      const result = await adapter({ ...run, mode, update })
      const current = await get(run.run_id)
      const ended = { ...current, ...result, updated_at: new Date().toISOString() }
      ended.progress_history = [...current.progress_history, { stage: ended.stage, percent: ended.percent, completed: ended.completed, at: ended.updated_at }]
      await persist(ended)
    } catch (error) {
      const current = await get(run.run_id)
      await persist({ ...current, status: 'failed', error: error.message, updated_at: new Date().toISOString() })
    }
  }
  const start = async input => {
    if (!allowed.has(configuredKey(input))) throw new Error('Only configured source releases can be synchronized')
    const duplicate = [...runs.values()].find(run => configuredKey(run) === configuredKey(input) && activeStatuses.has(run.status))
    if (duplicate) throw new Error(`An active sync already exists: ${duplicate.run_id}`)
    const created = new Date().toISOString()
    const run = await persist({
      schema_version: 1, run_id: randomUUID(), source_id: input.source_id, release: input.release,
      status: 'queued', stage: 'queued', percent: 0, completed: 0, total: 0, blockers: [],
      created_at: created, updated_at: created, progress_history: [{ stage: 'queued', percent: 0, completed: 0, at: created }],
    })
    void execute(run, 'start')
    return run
  }
  const restart = async (id, mode) => {
    const run = await get(id)
    if (activeStatuses.has(run.status)) throw new Error('Sync run is already active')
    const resumed = await persist({ ...run, status: 'queued', error: null, updated_at: new Date().toISOString() })
    void execute(resumed, mode)
    return resumed
  }
  const list = async () => [...runs.values()].sort((left, right) => right.created_at.localeCompare(left.created_at))
  return { start, get, list, resume: id => restart(id, 'resume'), retryFailed: id => restart(id, 'retry-failed') }
}
