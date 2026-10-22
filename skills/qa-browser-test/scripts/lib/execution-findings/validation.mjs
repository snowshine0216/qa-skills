import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { CATEGORY_DIRS, present } from './model.mjs'
import { isContextId, isContextMetadata } from './context.mjs'
import { isFingerprint } from './unitIdentity.mjs'

const invalid = (code) => { throw new Error(code) }
export function confinedPath(runDir, ref) {
  if (typeof ref !== 'string' || !ref || isAbsolute(ref) || ref.includes('\\')
    || ref.split('/').some((part) => !part || ['.', '..'].includes(part))) invalid('FINDING_REFERENCE')
  const root = realpathSync(runDir)
  const path = resolve(root, ref)
  const rel = relative(root, path)
  if (!rel || rel.startsWith(`..${sep}`) || isAbsolute(rel)) invalid('FINDING_REFERENCE')
  ref.split('/').reduce((parent, part) => {
    const next = join(parent, part)
    if (existsSync(next) && lstatSync(next).isSymbolicLink()) invalid('FINDING_REFERENCE')
    // lstat also detects dangling links which existsSync intentionally hides.
    try { if (lstatSync(next).isSymbolicLink()) invalid('FINDING_REFERENCE') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    return next
  }, root)
  return path
}
function validateEditedPlanEvidence(finding) {
  const context = finding.context
  if (context?.mode !== 'edited_plan' || context.source_shard === undefined || !finding.evidence?.length) return
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/.test(context.source_shard)
    || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(context.unit_id)
    || !Number.isSafeInteger(context.attempt) || context.attempt < 1) invalid('FINDING_REFERENCE')
  const prefix = `scenarios/${context.unit_id}/edited-plan/shards/${context.source_shard.replace(/\.md$/, '')}/attempts/${context.attempt}/`
  if (finding.evidence.some((ref) => !ref.startsWith(prefix))) invalid('FINDING_REFERENCE')
}

function validateCaseIdentities(finding) {
  for (const snapshot of [finding, ...(Array.isArray(finding.history) ? finding.history : [])]) {
    if (snapshot.unit_fingerprints !== undefined && (!Array.isArray(snapshot.unit_fingerprints) || !snapshot.unit_fingerprints.every(isFingerprint))) invalid('INVALID_FINDING')
    if (snapshot.observation_fingerprint !== undefined && !isFingerprint(snapshot.observation_fingerprint)) invalid('INVALID_FINDING')
    if (snapshot.context_id !== undefined && !isContextId(snapshot.context_id)) invalid('INVALID_FINDING')
    if (snapshot.context_fingerprints !== undefined && !isContextMetadata(snapshot.context_fingerprints)) invalid('INVALID_FINDING')
    if (snapshot.affected_cases?.some((row) => row.unit_fingerprint !== undefined && !isFingerprint(row.unit_fingerprint))) invalid('INVALID_FINDING')
  }
}

export function validateFinding(runDir, finding) {
  if (!finding || !Object.hasOwn(CATEGORY_DIRS, finding.category) || !present(finding.observation_id)
    || (finding.record_id !== undefined && (!present(finding.record_id) || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(finding.record_id)))) invalid('INVALID_FINDING')
  for (const field of ['title', 'expected', 'actual', 'current_state', 'next_action', 'reset', 'disposition', 'trials', 'controls', 'limitations', 'observation', 'state', 'observed_at', 'original_disposition', 'original_decision_reason', 'decision_reason']) {
    if (finding[field] !== undefined && typeof finding[field] !== 'string') invalid('INVALID_FINDING')
  }
  for (const field of ['object_names', 'prerequisites', 'steps', 'intended_steps', 'evidence']) {
    if (finding[field] !== undefined && (!Array.isArray(finding[field]) || !finding[field].every(present))) invalid('INVALID_FINDING')
  }
  if (finding.related_records !== undefined && (!Array.isArray(finding.related_records)
    || !finding.related_records.every((row) => /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(row.record_id) && present(row.title)
      && Object.hasOwn(CATEGORY_DIRS, row.category)))) invalid('INVALID_FINDING')
  if (finding.affected_cases !== undefined && (!Array.isArray(finding.affected_cases)
    || !finding.affected_cases.every((row) => present(row.id) && present(row.name)))) invalid('INVALID_FINDING')
  validateCaseIdentities(finding)
  if (finding.context && (typeof finding.context !== 'object' || Array.isArray(finding.context)
    || Object.values(finding.context).some((value) => !['string', 'number'].includes(typeof value)))) invalid('INVALID_FINDING')
  if (finding.provenance !== undefined && (finding.provenance?.kind !== 'reconstructed'
    || typeof finding.provenance.source_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(finding.provenance.source_sha256)
    || !present(finding.provenance.observation_time) || !present(finding.provenance.reconstructed_at))) invalid('INVALID_FINDING')
  if (finding.provenance) confinedPath(runDir, finding.provenance.source_path)
  validateEditedPlanEvidence(finding)
  for (const ref of finding.evidence ?? []) confinedPath(runDir, ref)
  const runPath = confinedPath(runDir, 'run.json')
  const identity = existsSync(runPath) ? JSON.parse(readFileSync(runPath, 'utf8')).run_id : null
  if (identity && finding.context?.run_id && finding.context.run_id !== identity) invalid('FINDING_WRONG_RUN')
  return identity
}


export function validateTransformedFinding(runDir, finding) {
  try { validateFinding(runDir, finding) }
  catch { throw new Error('EXECUTION_FINDING_TRANSFORM_INVALID') }
}
