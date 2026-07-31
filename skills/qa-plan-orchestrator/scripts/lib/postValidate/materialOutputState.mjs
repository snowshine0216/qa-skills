import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'

/** I/O boundary: record whether a conditional preservation sidecar landed. */
export async function stampPreservationAuditState({ phaseId, runDir, task, round }) {
  const path = join(runDir, `coverage_preservation_audit_${phaseId}_r${round}.json`)
  task[`${phaseId}_preservation_audit_written`] = await fileExists(path)
  return task
}
