import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'

export const editedPlanDir = (runDir) => join(runDir, 'edited-plan')
export const ledgerPath = (runDir) => join(editedPlanDir(runDir), 'ledger.json')

export async function writeSnapshot(path, text) {
  try {
    await writeFileAtomicExclusive(path, text)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    if (await readFile(path, 'utf8') !== text) throw new Error(`EDITED_PLAN_SNAPSHOT_CONFLICT: ${path}`)
  }
}
