import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readActionBudget } from './actionBudget.mjs'

const budgetDir = (runDir) => join(runDir, 'exploration', 'action-budgets')

export async function readAdmissionReservations(runDir) {
  const names = await readdir(budgetDir(runDir)).catch((error) => (
    error.code === 'ENOENT' ? [] : Promise.reject(error)))
  const rows = await Promise.all(names.filter((name) => name.endsWith('.json'))
    .map(async (name) => {
      const path = join(budgetDir(runDir), name)
      let raw
      try { raw = await readJson(path, null) } catch { return { failure: name } }
      if (typeof raw?.aux_id !== 'string' || !Number.isInteger(raw?.generation)) {
        return { failure: name }
      }
      try {
        const state = await readActionBudget(runDir, raw.aux_id, raw.generation)
        return state ? { state } : { failure: name }
      } catch { return { failure: name } }
    }))
  return { states: rows.flatMap((row) => row.state ? [row.state] : []),
    failures: rows.flatMap((row) => row.failure ? [row.failure] : []) }
}
