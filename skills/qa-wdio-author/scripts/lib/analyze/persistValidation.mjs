import { join } from 'node:path'
import { nowIso, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

export function contractValidationPath(runDir) {
  return join(runDir, 'ledger', 'automation_contract.validation.json')
}

export async function persistValidationFeedback({ runDir, errors, attempt }) {
  await writeJsonAtomic(contractValidationPath(runDir), {
    errors: [...errors],
    attempt,
    written_at: nowIso(),
  })
}
