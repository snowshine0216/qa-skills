import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { progressError } from './progressErrors.mjs'

// A partially published sync must never enter ordinary planning or execution reads.
export async function assertProgressRecoveryClear(runDir, operationId) {
  const raw = await readFile(join(runDir, 'sync_plan_recovery.json'), 'utf8')
    .catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (raw === null) return
  let journal
  try { journal = JSON.parse(raw) } catch { journal = null }
  if (!operationId || journal?.operation_id !== operationId) {
    throw progressError('SYNC_RECOVERY_REQUIRED', 'SYNC_RECOVERY_REQUIRED', {})
  }
}
