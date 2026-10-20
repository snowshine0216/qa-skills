import { freezeManifest } from '../coverage-contract/manifestFreeze.mjs'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { checkpointError, checkpointPresentationSha256, validateCheckpointPresentation } from '../test-plan/checkpointPresentation.mjs'

export function checkpointDescriptor(presentation) {
  return presentation ? { format: 'prose-v1', generator_contract_version: 1, file: 'checkpoints.json', sha256: checkpointPresentationSha256(presentation) } : null
}
export async function readCheckpointSidecar(directory, descriptor) {
  if (!descriptor) return null
  if (Object.keys(descriptor).sort().join(',') !== 'file,format,generator_contract_version,sha256'
    || descriptor.format !== 'prose-v1' || descriptor.generator_contract_version !== 1 || descriptor.file !== 'checkpoints.json') {
    throw checkpointError('CHECKPOINT_PRESENTATION_UNSUPPORTED')
  }
  const path = join(directory, descriptor.file)
  const stat = await lstat(path).catch((error) => { if (error.code === 'ENOENT') throw checkpointError('CHECKPOINT_PRESENTATION_REQUIRED'); throw error })
  if (!stat.isFile() || stat.isSymbolicLink()) throw checkpointError('CHECKPOINT_PRESENTATION_UNSUPPORTED')
  let presentation
  try { presentation = JSON.parse(await readFile(path, 'utf8')) } catch { throw checkpointError('CHECKPOINT_PRESENTATION_UNSUPPORTED') }
  if (checkpointPresentationSha256(presentation) !== descriptor.sha256) throw checkpointError('CHECKPOINT_PRESENTATION_DIGEST_MISMATCH')
  return presentation
}
export async function resolveCheckpointContext(runDir, explicit, manifest) {
  const presentation = explicit.checkpointPresentation ?? null
  if (!presentation) return {}
  if (freezeManifest(manifest).content_hash !== manifest.content_hash) throw checkpointError('CHECKPOINT_PRESENTATION_MANIFEST_MISMATCH')
  const sourcePlanBytes = explicit.sourcePlanBytes ?? await readFile(join(runDir, 'context', 'qa_plan_input.md'))
  const sourcePlanSha256 = sha256Bytes(sourcePlanBytes)
  if (explicit.sourcePlanSha256 && explicit.sourcePlanSha256 !== sourcePlanSha256) throw checkpointError('CHECKPOINT_PRESENTATION_SOURCE_MISMATCH')
  const parsedPlan = explicit.parsedPlan ?? parseQaPlan(sourcePlanBytes.toString('utf8'))
  const result = validateCheckpointPresentation(presentation, { manifest, parsedPlan, sourcePlanSha256 })
  if (!result.ok) throw checkpointError(result.violations[0].kind, { violations: result.violations })
  return { sourcePlanBytes, sourcePlanSha256, parsedPlan, checkpointPresentation: presentation,
    checkpointPresentationSha256: checkpointPresentationSha256(presentation) }
}
