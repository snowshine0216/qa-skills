import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { sha256 } from './spineCoverageReceipt.mjs'

export const recoveryRejectionPath = (runDir) => join(runDir, 'context', 'spine_pending_recovery_rejection.json')

export async function archiveRecoveryOutput(path, label = 'invalid') {
  if (!(await fileExists(path))) return
  const bytes = await readFile(path)
  await rename(path, `${path}.${label}-${sha256(bytes).slice(0, 12)}`)
}

export async function rejectRecoveryOutput({
  runDir, key, kind = 'semantic', failures, pair, spineOutputPath, bindingsOutputPath, authoritySha256, context,
}) {
  const rejected = {
    schema: 'qpo-spine-pending-recovery-rejection/v1', input_key: key, kind, failures,
    authority_sha256: authoritySha256,
    effective_spine_sha256: context.effective_spine_sha256,
    effective_bindings_sha256: context.effective_bindings_sha256,
    spine_sha256: sha256(JSON.stringify(pair.spine)),
    bindings_sha256: sha256(JSON.stringify(pair.bindings)),
  }
  await Promise.all([
    archiveRecoveryOutput(spineOutputPath, 'rejected'),
    archiveRecoveryOutput(bindingsOutputPath, 'rejected'),
  ])
  await writeJsonAtomic(recoveryRejectionPath(runDir), rejected)
  return rejected
}
