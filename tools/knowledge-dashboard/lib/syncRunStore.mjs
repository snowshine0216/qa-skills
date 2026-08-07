import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, open, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isRunId, resolveRunDirectory } from '../../../skills/strategy-knowledge/scripts/lib/runIdentity.mjs'

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const atomicJson = async (path, value) => {
  const temporary = `${path}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`)
  await rename(temporary, path)
}

const summariesFor = runs => runs
  .sort((left, right) => right.created_at.localeCompare(left.created_at) || right.run_id.localeCompare(left.run_id))

const latestFor = runs => Object.fromEntries(runs.reduce((entries, run) => {
  const targets = run.targets ?? (run.source_id && run.release ? [{ source_id: run.source_id, release: run.release }] : [])
  for (const target of targets) {
    const key = `${target.source_id}/${target.release}`
    if (!entries.has(key)) entries.set(key, run.run_id)
  }
  return entries
}, new Map()))
const markerName = '.reservation.json'
const markerPath = runDir => join(runDir, markerName)
const markerToken = async runDir => {
  try {
    const marker = JSON.parse(await readFile(markerPath(runDir), 'utf8'))
    return typeof marker.token === 'string' && marker.token.length > 0 ? marker.token : null
  } catch { return null }
}
const reservationPath = (syncRoot, { runId, runDir }) => {
  if (!isRunId(runId)) throw new Error(`Invalid sync reservation "${runId}"`)
  const expected = resolveRunDirectory(syncRoot, runId)
  if (runDir !== expected) throw new Error(`Invalid sync reservation path "${runId}"`)
  return expected
}
const writeMarker = async (runDir, token) => {
  const marker = await open(markerPath(runDir), 'wx', 0o600)
  try { await marker.writeFile(`${JSON.stringify({ schema_version: 1, token })}\n`); await marker.sync() }
  finally { await marker.close() }
}
const retireMarker = runDir => unlink(markerPath(runDir)).catch(() => {})

export async function createSyncRunStore(syncRoot) {
  const runsRoot = join(syncRoot, 'runs')
  await mkdir(runsRoot, { recursive: true })

  const list = async () => {
    const entries = await readdir(runsRoot, { withFileTypes: true })
    const names = entries.filter(entry => entry.isDirectory() && isRunId(entry.name)).map(entry => entry.name)
    const rows = await Promise.all(names.map(async name => readJson(join(runsRoot, name, 'run.json'))))
    return summariesFor(rows)
  }
  const get = async runId => {
    if (!isRunId(runId)) throw new Error(`Unknown sync run "${runId}"`)
    try { return await readJson(join(resolveRunDirectory(syncRoot, runId), 'run.json')) }
    catch (error) { if (error.code === 'ENOENT') throw new Error(`Unknown sync run "${runId}"`); throw error }
  }
  const writeIndexes = async () => {
    const runs = await list()
    await Promise.all([
      atomicJson(join(syncRoot, 'index.json'), { schema_version: 1, runs }),
      atomicJson(join(syncRoot, 'latest-by-source-release.json'), latestFor(runs)),
    ])
  }
  const reserve = async runId => {
    const runDir = resolveRunDirectory(syncRoot, runId)
    await mkdir(runDir)
    const token = randomUUID()
    try { await writeMarker(runDir, token) }
    catch (error) {
      await unlink(markerPath(runDir)).catch(() => {})
      await rmdir(runDir).catch(() => {})
      throw error
    }
    return Object.freeze({ runId, runDir, token })
  }
  const abandonReservation = async reservation => {
    const runDir = reservationPath(syncRoot, reservation)
    if (typeof reservation.token !== 'string' || !reservation.token) return false
    if (reservation.token !== await markerToken(runDir)) return false
    const runPath = join(runDir, 'run.json')
    try { await readFile(runPath); return false } catch (error) { if (error.code !== 'ENOENT') throw error }
    const temporary = `run.json.${process.pid}.tmp`
    const entries = await readdir(runDir)
    if (entries.some(name => name !== markerName && name !== temporary)) return false
    if (reservation.token !== await markerToken(runDir)) return false
    await Promise.all(entries.map(name => unlink(join(runDir, name))))
    try { await rmdir(runDir); return true } catch (error) { if (error.code === 'ENOTEMPTY') return false; throw error }
  }
  const save = async run => {
    const runDir = resolveRunDirectory(syncRoot, run.run_id)
    await atomicJson(join(runDir, 'run.json'), run)
    await retireMarker(runDir)
    await writeIndexes()
    return run
  }
  const appendEvent = async (runId, event) => appendFile(
    join(resolveRunDirectory(syncRoot, runId), 'events.jsonl'), `${JSON.stringify(event)}\n`,
  )
  return { syncRoot, runsRoot, list, get, reserve, abandonReservation, save, appendEvent, writeIndexes }
}
