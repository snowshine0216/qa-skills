import { appendFile, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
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
    return runDir
  }
  const save = async run => {
    await atomicJson(join(resolveRunDirectory(syncRoot, run.run_id), 'run.json'), run)
    await writeIndexes()
    return run
  }
  const appendEvent = async (runId, event) => appendFile(
    join(resolveRunDirectory(syncRoot, runId), 'events.jsonl'), `${JSON.stringify(event)}\n`,
  )
  return { syncRoot, runsRoot, list, get, reserve, save, appendEvent, writeIndexes }
}
