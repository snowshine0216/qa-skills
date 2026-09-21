import { nowIso, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { authorValidationPath } from './artifactPaths.mjs'

export { authorValidationPath }

function listed(value) {
  return Array.isArray(value) ? value : []
}

function copiedOperations(policy) {
  return listed(policy?.operations?.changes).map((change) => ({
    path: change?.path,
    action: change?.action,
  }))
}

export async function persistAuthorValidation({
  runDir, evaluation, changedPaths, allowlist, policy,
} = {}) {
  const path = authorValidationPath(runDir)
  await writeJsonAtomic(path, {
    ok: Boolean(evaluation?.ok),
    errors: [...listed(evaluation?.errors)],
    changed_paths: [...listed(changedPaths)],
    changed_operations: copiedOperations(policy),
    allowlist: [...listed(allowlist)],
    architecture: policy?.architecture ?? null,
    hook: policy?.hook ?? null,
    reuse_digest: policy?.reuse?.digest ?? null,
    written_at: nowIso(),
  })
  return path
}
