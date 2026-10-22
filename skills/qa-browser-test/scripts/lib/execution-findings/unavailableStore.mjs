import { lstat } from 'node:fs/promises'
import { readExecutionFindings } from './storage.mjs'
import { confinedPath } from './validation.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { freshUnitsForUnavailableStore } from './freshness.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'

// A known fresh capture failure need not stop an unrelated first execution.
// Prior executors cannot resume without their handoff and remain held until repair.
export async function knownUnavailableStore(runDir) {
  const index = readExecutionFindings(runDir)
  if (!index.errors.length || index.records.length || !index.failures.length
    || index.failures.some((row) => !row.paused || !row.unit_id || row.unit_id === 'Unavailable')) return null
  let store
  try { store = await lstat(confinedPath(runDir, 'execution-findings')) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
  if (!store.isFile()) return null
  const events = await readEvents(runDir)
  const [fresh, task] = await Promise.all([freshUnitsForUnavailableStore(runDir, events), readJson(confinedPath(runDir, 'task.json'), null)])
  const held = task?.scenarios ? task.scenarios.filter((row) => !fresh.includes(row.id)).map((row) => row.id) : ['*']
  return { ...index, paused_unit_ids: [...new Set([...index.failures.map((row) => row.unit_id), ...held])] }
}
