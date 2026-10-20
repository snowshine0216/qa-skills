import { assertCheckpointApproval } from '../progress-tracking/checkpointApproval.mjs'
import { mkdir, readFile, writeFile, lstat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { scenarioContainerDir } from './unitContainer.mjs'

function authorityPath({ runDir, unitId, generation }) {
  if (!Number.isInteger(generation) || generation < 1) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_INVALID')
  return join(scenarioContainerDir(runDir, unitId), 'attempts', String(generation), 'checkpoint_authority.json')
}
async function currentAuthority(input) {
  if (input.kind && input.kind !== 'scenario') return null
  const progress = await readProgress(input.runDir, input.validationContext).catch((error) => {
    if (error.code === 'PROGRESS_MISSING') return null
    throw error
  })
  if (!progress?.checkpointPresentation) return null
  const p = progress.checkpointPresentation
  if (!Number.isInteger(input.attempt) || input.attempt < 1 || input.attempt !== input.generation) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_INVALID')
  const checks = p.entries.filter((e) => e.unit_id === input.unitId)
  if (!checks.length) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_INVALID')
  return { schema: 'qa-browser-checkpoint-attempt-authority/v1', unit_id: input.unitId,
    attempt: input.attempt, generation: input.generation, format: p.format, generator_contract_version: p.generator_contract_version,
    coverage_manifest_content_hash: p.coverage_manifest_content_hash, source_plan_sha256: p.source_plan_sha256,
    checkpoint_presentation_sha256: progress.checkpointPresentationSha256,
    checks: checks.map((e) => ({ check_id: e.check_id, checkpoint_description_sha256: sha256Bytes(e.text) })) }
}
async function storedAuthority(input) {
  const path = authorityPath(input)
  const stat = await lstat(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (!stat) return null
  if (!stat.isFile() || stat.isSymbolicLink()) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_INVALID')
  const raw = await readFile(path, 'utf8')
  let authority
  try { authority = JSON.parse(raw) } catch { throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_INVALID') }
  if (canonicalLeanJson(authority) !== raw) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_INVALID')
  return authority
}
export async function freezeCheckpointAttemptAuthority(input) {
  const authority = await currentAuthority(input)
  if (!authority) return null
  const task = await readJson(join(input.runDir, 'task.json'), null)
  if (task?.user_plan_approved_checkpoint_presentation_sha256 !== authority.checkpoint_presentation_sha256
    || task?.stages?.review?.status !== 'completed') throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  await assertCheckpointApproval(input, task, authority, await readProgress(input.runDir, input.validationContext))
  if ((input.requireProposed || input.proposedPresentationSha256 !== undefined) && input.proposedPresentationSha256 !== authority.checkpoint_presentation_sha256) {
    throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
  }
  if ((input.requireProposed || input.proposedSnapshotSha256 !== undefined) && input.proposedSnapshotSha256 !== task.user_plan_approved_snapshot_sha256) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
  const path = authorityPath(input)
  await mkdir(dirname(path), { recursive: true })
  try { await writeFile(path, canonicalLeanJson(authority), { encoding: 'utf8', flag: 'wx' }) }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    const stored = await storedAuthority(input)
    if (canonicalLeanJson(stored) !== canonicalLeanJson(authority)) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
  }
  return authority
}
export async function readCheckpointAttemptAuthority(input) {
  if (input.kind && input.kind !== 'scenario') return null
  const current = await currentAuthority(input)
  const stored = await storedAuthority(input)
  if (!current) {
    if (stored) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
    return null
  }
  if (!stored) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_REQUIRED')
  if (canonicalLeanJson(current) !== canonicalLeanJson(stored)) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
  const task = await readJson(join(input.runDir, 'task.json'), null)
  await assertCheckpointApproval(input, task ?? {}, current, await readProgress(input.runDir, input.validationContext))
  return stored
}
export function checkpointEventProvenance(authority, checkId) {
  if (!authority) return null
  const check = authority.checks.find((c) => c.check_id === checkId)
  if (!check) throw checkpointError('CHECKPOINT_ATTEMPT_AUTHORITY_INVALID')
  const { format, generator_contract_version, coverage_manifest_content_hash, source_plan_sha256, checkpoint_presentation_sha256 } = authority
  return { schema: 'qa-browser-checkpoint-execution-provenance/v1', format, generator_contract_version,
    coverage_manifest_content_hash, source_plan_sha256, checkpoint_presentation_sha256,
    checkpoint_description_sha256: check.checkpoint_description_sha256,
    attempt_authority_sha256: sha256Bytes(canonicalLeanJson(authority)) }
}
