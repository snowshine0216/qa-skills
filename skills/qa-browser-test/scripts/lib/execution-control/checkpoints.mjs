import { lstat, mkdir, open, readFile, realpath } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { assertSafeUnitName } from '../unit-commit/unitContainer.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readCommittedExecutionPolicy } from './policyRepository.mjs'
import { assertPublishedExplorationAuxiliary, validateAuxiliaryWork } from './auxiliaryWork.mjs'
const SCHEMA = 'qbt-observation/v1'
const KINDS = new Set(['heartbeat', 'progress', 'prerequisite_failure', 'hypothesis', 'decision'])
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
const unitOf = (event) => event.id ?? event.scenario_id ?? event.object_name
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
function exactRequirement(binding, candidate) {
  return (binding?.requires ?? []).find((requirement) => (
    requirement.prerequisite_id === candidate?.prerequisite_id
    && same(requirement.scope, candidate?.scope)
    && (requirement.cause_class ?? requirement.cause ?? null)
      === (candidate?.cause_class ?? candidate?.cause ?? null)
  ))
}
function bindBlockerAuthority(checkpoint, committed) {
  if (checkpoint.observation_kind !== 'prerequisite_failure') return checkpoint
  const binding = committed.bindings.bindings.find((entry) => entry.unit_id === checkpoint.unit_id)
  if (!exactRequirement(binding, checkpoint.blocker_candidate)) {
    throw fail('CHECKPOINT_PREREQUISITE_AUTHORITY_INVALID', 'blocker is not owned by the emitting unit')
  }
  const affected = committed.bindings.bindings.filter((entry) => (
    exactRequirement(entry, checkpoint.blocker_candidate)
  )).map((entry) => entry.unit_id)
  return { ...checkpoint, blocker_candidate: {
    ...checkpoint.blocker_candidate, derived_hold_ids: affected,
  } }
}
async function validateAuxiliaryAuthority(runDir, checkpoint) {
  const input = await readJson(join(runDir, 'auxiliary', checkpoint.unit_id, 'manifest.json'), null)
  const authority = input?.subtype === 'exploration'
    ? await assertPublishedExplorationAuxiliary(runDir, input)
    : { auxiliary: validateAuxiliaryWork(input), generation: checkpoint.generation }
  const manifest = authority.auxiliary
  if (manifest.aux_id !== checkpoint.unit_id
      || (authority.pointer && authority.pointer.aux_id !== checkpoint.unit_id)) {
    throw fail('CHECKPOINT_AUXILIARY_IDENTITY_INVALID', 'manifest identity differs from checkpoint unit')
  }
  if (authority.generation !== checkpoint.generation) {
    throw fail('CHECKPOINT_GENERATION_STALE', 'checkpoint differs from published generation')
  }
  if (checkpoint.source_fingerprint !== manifest.source_fingerprint) {
    throw fail('CHECKPOINT_SOURCE_FINGERPRINT_INVALID', 'auxiliary fingerprint is not frozen authority')
  }
  if (!same(checkpoint.scope, manifest.scope)) {
    throw fail('CHECKPOINT_AUXILIARY_SCOPE_INVALID', 'auxiliary scope is not frozen authority')
  }
}
function latestGeneration(events, checkpoint) {
  const starts = events.filter((event) => unitOf(event) === checkpoint.unit_id
    && (event.kind === 'scenario_start' || event.kind === 'object_start'))
  return starts.at(-1)?.attempt
}
async function safeAttemptDir(runDir, checkpoint) {
  const root = await realpath(runDir), candidate = checkpointAttemptDir(root, checkpoint), rel = relative(root, candidate)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`)) throw fail('CHECKPOINT_EVIDENCE_INVALID', 'attempt directory escapes the run')
  let current = root, missing = false
  for (const component of rel.split(sep).filter(Boolean)) {
    current = join(current, component)
    const info = missing ? null : await lstat(current).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
    if (!info) { missing = true; continue }
    if (info.isSymbolicLink() || !info.isDirectory()) throw fail('CHECKPOINT_EVIDENCE_INVALID', 'attempt directory must contain real directories')
  }
  if (checkpoint.kind === 'auxiliary' && missing) throw fail('CHECKPOINT_EVIDENCE_INVALID', 'booked auxiliary attempt directory is absent')
  return candidate
}
async function safeChildDir(attemptDir, name) {
  const root = await realpath(attemptDir), candidate = join(attemptDir, name), info = await lstat(candidate).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (!info) return candidate
  if (info.isSymbolicLink() || !info.isDirectory()) throw fail('CHECKPOINT_EVIDENCE_INVALID', 'checkpoint output directory must be real')
  const rel = relative(root, await realpath(candidate)); if (!rel || rel === '..' || rel.startsWith(`..${sep}`)) throw fail('CHECKPOINT_EVIDENCE_INVALID', 'checkpoint output directory escapes attempt')
  return candidate
}
async function assertSafeLeaf(dir, path) {
  const root = await realpath(dir), info = await lstat(path), rel = relative(root, await realpath(path))
  if (!info.isFile() || info.isSymbolicLink() || !rel || rel === '..' || rel.startsWith(`..${sep}`)) throw fail('CHECKPOINT_EVIDENCE_INVALID', 'checkpoint leaf must be a confined regular file')
}
async function assertEvidence(runDir, refs, required, authorityDir = runDir) {
  if (!Array.isArray(refs) || (required && refs.length === 0)) throw fail('CHECKPOINT_EVIDENCE_REQUIRED', 'this observation requires evidence_refs')
  const root = await realpath(authorityDir)
  await Promise.all(refs.map(async (ref) => {
    if (typeof ref !== 'string' || !ref || ref.startsWith('/')) {
      throw fail('CHECKPOINT_EVIDENCE_INVALID', 'evidence refs must be run-relative')
    }
    const resolved = await realpath(join(runDir, ref)).catch(() => null)
    const rel = resolved && relative(root, resolved)
    if (!resolved || !rel || rel === '..' || rel.startsWith(`..${sep}`)) {
      throw fail('CHECKPOINT_EVIDENCE_INVALID', `evidence escapes or is absent: ${ref}`)
    }
  }))
}
export async function validateCheckpoint(runDir, checkpoint) {
  if (checkpoint?.schema_version !== SCHEMA || !['scenario', 'auxiliary'].includes(checkpoint.kind)) {
    throw fail('CHECKPOINT_SCHEMA_INVALID', `expected ${SCHEMA}`)
  }
  assertSafeUnitName(checkpoint.unit_id, 'checkpoint unit_id')
  if (!Number.isInteger(checkpoint.generation) || checkpoint.generation < 1
      || !Number.isInteger(checkpoint.sequence) || checkpoint.sequence < 1
      || !KINDS.has(checkpoint.observation_kind)
      || !Number.isFinite(Date.parse(checkpoint.observed_at))
      || typeof checkpoint.summary !== 'string' || checkpoint.summary.length === 0) {
    throw fail('CHECKPOINT_SCHEMA_INVALID', 'checkpoint fields are invalid')
  }
  const current = latestGeneration(await readEvents(runDir), checkpoint)
  if (current !== checkpoint.generation) {
    throw fail('CHECKPOINT_GENERATION_STALE', `generation ${checkpoint.generation} is not current ${current}`)
  }
  const run = await readJson(join(runDir, 'run.json'), null)
  if (!run?.run_id) throw fail('CHECKPOINT_RUN_AUTHORITY_MISSING', 'run.json with run_id is required')
  if (checkpoint.run_id !== run.run_id) {
    throw fail('CHECKPOINT_RUN_ID_MISMATCH', `checkpoint run ${checkpoint.run_id} is not ${run.run_id}`)
  }
  const committed = await readCommittedExecutionPolicy(runDir)
  if (checkpoint.kind === 'auxiliary') {
    await validateAuxiliaryAuthority(runDir, checkpoint)
  } else if (committed) {
    const known = committed.bindings.bindings.some((entry) => entry.unit_id === checkpoint.unit_id)
    if (!known || checkpoint.source_fingerprint !== committed.policy.manifest_digest) {
      throw fail('CHECKPOINT_SOURCE_FINGERPRINT_INVALID', 'unit or source fingerprint is not frozen authority')
    }
  }
  const requiresEvidence = checkpoint.observation_kind !== 'heartbeat'
  const attemptDir = await safeAttemptDir(runDir, checkpoint)
  await assertEvidence(runDir, checkpoint.evidence_refs, requiresEvidence,
    checkpoint.kind === 'auxiliary' ? attemptDir : runDir)
  return structuredClone(committed && checkpoint.kind === 'scenario'
    ? bindBlockerAuthority(checkpoint, committed) : checkpoint)
}
export function checkpointAttemptDir(runDir, checkpoint) {
  const root = checkpoint.kind === 'auxiliary' ? 'auxiliary' : 'scenarios'
  return join(runDir, root, checkpoint.unit_id, 'attempts', String(checkpoint.generation))
}
export async function recordCheckpoint(runDir, checkpoint) {
  let valid, attemptDir
  try {
    valid = await validateCheckpoint(runDir, checkpoint)
    attemptDir = await safeAttemptDir(runDir, checkpoint); if (checkpoint.kind === 'scenario') await mkdir(attemptDir, { recursive: true })
  } catch (error) {
    if (checkpoint?.unit_id && Number.isInteger(checkpoint?.generation)
        && Number.isInteger(checkpoint?.sequence)) {
      try {
        assertSafeUnitName(checkpoint.unit_id, 'checkpoint unit_id')
        attemptDir = await safeAttemptDir(runDir, checkpoint); if (checkpoint.kind === 'scenario') await mkdir(attemptDir, { recursive: true })
        const rejectionDir = await safeChildDir(attemptDir, 'checkpoint_rejections')
        await writeJsonAtomic(join(rejectionDir, `${checkpoint.sequence}.json`), { sequence: checkpoint.sequence,
          reason: String(error.code ?? 'CHECKPOINT_REJECTED').toLowerCase(),
          code: error.code ?? 'CHECKPOINT_REJECTED' })
      } catch { /* invalid coordinates have no safe durable attempt path */ }
    }
    throw error
  }
  const checkpointDir = await safeChildDir(attemptDir, 'checkpoints')
  const path = join(checkpointDir, `${valid.sequence}.json`)
  await mkdir(dirname(path), { recursive: true })
  const bytes = canonicalLeanJson(valid)
  try {
    const handle = await open(path, 'wx')
    try { await handle.writeFile(bytes); await handle.sync() } finally { await handle.close() }
    return { status: 'recorded', path }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    await assertSafeLeaf(checkpointDir, path)
    const existing = await readFile(path, 'utf8')
    if (existing === bytes) return { status: 'duplicate', path }
    const rejectionDir = await safeChildDir(attemptDir, 'checkpoint_rejections')
    await writeJsonAtomic(join(rejectionDir, `${valid.sequence}.json`), { sequence: valid.sequence, reason: 'sequence_conflict',
      code: 'CHECKPOINT_SEQUENCE_CONFLICT' })
    throw fail('CHECKPOINT_SEQUENCE_CONFLICT', `sequence ${valid.sequence} already has different bytes`)
  }
}
export async function recordControlAck(runDir, ack) {
  if (!ack || !ack.run_id || !Number.isInteger(ack.generation) || !Number.isInteger(ack.decision_sequence)
      || typeof ack.decision_id !== 'string' || typeof ack.safe_stop !== 'boolean') {
    throw fail('CONTROL_ACK_INVALID', 'ack identity and safe_stop are required')
  }
  assertSafeUnitName(ack.unit_id, 'ack unit_id')
  const run = await readJson(join(runDir, 'run.json'), null)
  if (!run?.run_id || run.run_id !== ack.run_id) throw fail('CONTROL_ACK_INVALID', 'run_id authority mismatch')
  const dir = join(runDir, ack.kind === 'auxiliary' ? 'auxiliary' : 'scenarios', ack.unit_id,
    'attempts', String(ack.generation))
  const response = await readJson(join(dir, 'control_responses', `${ack.decision_sequence}.json`), null)
    ?? await readJson(join(dir, 'control_response.json'), null)
  if (!response || response.generation !== ack.generation || response.decision_id !== ack.decision_id
      || response.decision_sequence !== ack.decision_sequence) {
    throw fail('CONTROL_ACK_STALE', 'ack does not match the current control response')
  }
  const path = join(dir, 'control_acks', `${ack.decision_sequence}.json`)
  await mkdir(dirname(path), { recursive: true })
  const handle = await open(path, 'wx')
  try { await handle.writeFile(canonicalLeanJson(ack)); await handle.sync() } finally { await handle.close() }
  await writeJsonAtomic(join(dir, 'control_ack.json'), ack)
  return { status: 'acknowledged', path }
}
