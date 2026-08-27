import { nowIso, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { authorValidationPath } from './artifactPaths.mjs'

export { authorValidationPath }

function listed(value) {
  return Array.isArray(value) ? value : []
}

export async function persistAuthorValidation({
  runDir, evaluation, changedPaths, allowlist,
} = {}) {
  const path = authorValidationPath(runDir)
  await writeJsonAtomic(path, {
    ok: Boolean(evaluation?.ok),
    errors: [...listed(evaluation?.errors)],
    changed_paths: [...listed(changedPaths)],
    allowlist: [...listed(allowlist)],
    written_at: nowIso(),
  })
  return path
}
