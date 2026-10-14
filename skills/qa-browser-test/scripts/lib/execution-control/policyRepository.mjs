import { mkdir, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { buildPrerequisiteBindings, validatePrerequisiteBindings } from './prerequisites.mjs'
import { underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'
import { assessRawCapabilityAuthority, rawCapabilityAdmissionError } from './rawCapabilityAuthority.mjs'
import { readRawCapabilitySource, validateRawPolicyAuthoritySync } from './rawCapabilitySource.mjs'
import { generateCoverageExecutionManifest } from '../coverage-contract/manifestGeneration.mjs'
import { initializeCommittedExplorationAdmission } from '../exploration/admissionInitialization.mjs'
const POLICY_SCHEMA = 'qbt-execution-policy/v1', BINDINGS_SCHEMA = 'qbt-prerequisite-bindings/v1', MODES = new Set(['off', 'observe', 'enforce'])
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
function assertJsonValue(value, label) {
  if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
    throw fail('POLICY_INPUT_INVALID', `${label} contains a non-JSON value`)
  }
  if (Array.isArray(value)) value.forEach((item, index) => assertJsonValue(item, `${label}[${index}]`))
  else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => assertJsonValue(item, `${label}.${key}`))
  }
}
export function validatePolicyCommitInputs(policy, bindings) {
  assertJsonValue(policy, 'policy')
  assertJsonValue(bindings, 'bindings')
  if (![undefined, 0, 1].includes(policy?.budgets?.exploration))
    throw fail('EXPLORATION_POLICY_INVALID', 'budgets.exploration must be 0, 1, or absent')
  if (policy?.schema_version !== POLICY_SCHEMA || !MODES.has(policy?.mode)) throw fail('POLICY_INPUT_INVALID', `expected ${POLICY_SCHEMA} with a supported mode`)
  if (bindings?.schema_version !== BINDINGS_SCHEMA || !Array.isArray(bindings?.bindings)) throw fail('POLICY_INPUT_INVALID', `expected ${BINDINGS_SCHEMA} with bindings`)
  if (!policy.plan_digest || policy.plan_digest !== bindings.plan_digest
      || !policy.manifest_digest || policy.manifest_digest !== bindings.manifest_digest) {
    throw fail('POLICY_DIGEST_MISMATCH', 'policy and prerequisite bindings name different authorities')
  }
  return { policy: structuredClone(policy), bindings: structuredClone(bindings) }
}
function activeActorIds(events) {
  const active = new Map()
  for (const event of events) {
    const id = event.id ?? event.scenario_id ?? event.object_name
    if (event.kind === 'scenario_start' || event.kind === 'object_start') active.set(`${event.kind}:${id}`, id)
    if (event.kind === 'scenario_end' || event.kind === 'object_end') {
      active.delete(`${event.kind.startsWith('scenario') ? 'scenario_start' : 'object_start'}:${id}`)
    }
  }
  return [...active.values()]
}
const eventId = (event) => event.id ?? event.scenario_id ?? event.object_name
function unsettledRecords(records, events) {
  return records.filter((record) => !events.some((event) => (
    (event.kind === 'scenario_end' || event.kind === 'object_end')
    && eventId(event) === record.unit_id && event.attempt === record.generation
  )))
}
async function assertQuiescent(runDir) {
  const busy = await quiescenceState(runDir)
  if (busy.length)
    throw fail('POLICY_ADOPTION_NOT_QUIESCENT', `active/booked actors: ${busy.join(', ')}`)
}
async function recordsBelow(root, basename) {
  const names = await readdir(root, { recursive: true }).catch((error) => (
    error.code === 'ENOENT' ? [] : Promise.reject(error)
  ))
  return Promise.all(names.filter((name) => name.endsWith(basename))
    .map((name) => readJson(join(root, name), null))).then((rows) => rows.filter(Boolean))
}
export async function quiescenceState(runDir) {
  const events = await readEvents(runDir)
  const active = activeActorIds(events)
  const stage = await readJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [])
  const booked = await readJson(join(runDir, 'batches', 'booked_attempts.json'), { entries: [] })
  const [runtime, reservations] = await Promise.all([
    recordsBelow(join(runDir, 'dispatch', 'runtime-bindings'), '.json'),
    recordsBelow(join(runDir, 'auxiliary'), 'attempt.json'),
  ])
  const records = [...(Array.isArray(stage) ? stage : []),
    ...(Array.isArray(booked?.entries) ? booked.entries : []), ...runtime,
    ...reservations.filter((row) => ['reserved', 'dispatched'].includes(row.status))
      .map((row) => ({ ...row, unit_id: row.aux_id }))]
  const unsettled = unsettledRecords(records, events)
  return [...new Set([...active, ...unsettled.map((row) => row.unit_id ?? row.aux_id ?? 'lease')])]
}
const digestOf = (value) => sha256Bytes(canonicalLeanJson(value))
const pointerPath = (runDir) => join(runDir, 'context', 'execution_policy_commit.json'), preparationPath = (runDir) => join(runDir, 'context', 'execution_policy_preparation.json')
function requirementScope(requirement, unit, runId) {
  const known = requirement.scope
  if (known?.environment_build && known?.surface && (known.capability_id || known.fixture_id)) return known
  return {
    environment_build: `opaque:${runId}`, surface: unit.surface ?? 'unknown',
    capability_id: requirement.capability_id ?? requirement.fixture_id ?? `unverified:${unit.domain_id ?? unit.id}`,
    access_scope: `opaque:${runId}`,
  }
}
export async function freezePrerequisitesBeforeExecution({ runDir, runId, units, manifest, dispatchAdvanceClaim }) {
  const preparation = await readJson(preparationPath(runDir), null)
  const committed = await readCommittedExecutionPolicy(runDir)
  let adoptedCoverageValid = false, committedAuthorityError = null
  if (committed?.pointer?.publication_source === 'operator') {
    try {
      const validated = await validatePolicyAuthority(runDir, {
        policy: committed.policy, bindings: committed.bindings,
      }, runId)
      adoptedCoverageValid = validated.raw
    } catch (error) { committedAuthorityError = error }
  }
  const policyAdmission = assessRawCapabilityAuthority({ preparation,
    source: await readRawCapabilitySource(runDir), manifest, committed, adoptedCoverageValid })
  if (policyAdmission) throw rawCapabilityAdmissionError(policyAdmission)
  if (committed?.pointer?.publication_source === 'automatic') await validatePolicyAuthority(runDir, committed, runId)
  if (committedAuthorityError) throw committedAuthorityError
  if (!preparation || preparation.mode === 'off') return committed
  if (committed) return committed
  const authority = manifest ?? { units: units.map((unit) => unit.id) }
  const manifestDigest = digestOf(authority)
  const planDigest = manifest.plan_sha256 ?? manifest.source_sha256 ?? manifestDigest
  const boundUnits = units.map((unit) => ({ ...unit, requires: (unit.requires ?? []).map((requirement) => ({
    ...requirement, scope: requirementScope(requirement, unit, runId),
  })) }))
  const bindings = buildPrerequisiteBindings({ planDigest, manifestDigest, units: boundUnits })
  const policy = {
    schema_version: POLICY_SCHEMA, run_id: runId, mode: preparation.mode,
    plan_digest: planDigest, manifest_digest: manifestDigest,
    budgets: { readiness: 2, observation: 100, diagnosis: 2, exploration: 0 },
  }
  await commitExecutionPolicy({ runDir, policy, bindings, dispatchAdvanceClaim })
  return readCommittedExecutionPolicy(runDir)
}
async function publishPrepared(runDir, kind, digest, value) {
  const dir = join(runDir, 'context', 'execution-policy-prepared')
  await mkdir(dir, { recursive: true })
  const path = join(dir, `${kind}-${digest}.json`)
  await writeFileAtomic(path, canonicalLeanJson(value))
  return path
}
export async function validatePolicyAuthority(runDir, valid, currentRunId, regenerateRaw = true) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const authorityPlanDigest = manifest?.plan_sha256 ?? manifest?.source_sha256
  if (!manifest || digestOf(manifest) !== valid.policy.manifest_digest
      || (authorityPlanDigest && authorityPlanDigest !== valid.policy.plan_digest)) {
    throw fail('POLICY_AUTHORITY_MISMATCH', 'policy digests do not match bound run artifacts')
  }
  const task = manifest.coverage_contract_version === 2
    ? await readJson(join(runDir, 'task.json'), null) : null
  const raw = validateRawPolicyAuthoritySync(runDir, { manifest,
    policy: valid.policy, bindings: valid.bindings, task, currentRunId })
  if (raw && regenerateRaw) await generateCoverageExecutionManifest(runDir)
  if (!raw) validatePrerequisiteBindings(manifest, valid.bindings, task?.scenarios ?? [])
  return { manifest, task, raw }
}
export async function commitExecutionPolicy({ runDir, policy, bindings, dispatchAdvanceClaim,
  publicationSource = 'automatic', _afterPolicyPointer }) {
  const valid = validatePolicyCommitInputs(policy, bindings)
  const policyDigest = digestOf(valid.policy)
  const bindingsDigest = digestOf(valid.bindings)
  return underDispatchAdvanceLock(runDir, dispatchAdvanceClaim, () => withCommitLock(runDir, async () => {
    await validatePolicyAuthority(runDir, valid)
    const existing = await readJson(pointerPath(runDir), null)
    if (existing?.policy_digest === policyDigest && existing?.bindings_digest === bindingsDigest
        && existing.publication_source === publicationSource) {
      return { ...existing, status: 'already_committed' }
    }
    await assertQuiescent(runDir)
    await validatePolicyAuthority(runDir, valid)
    const policyPath = await publishPrepared(runDir, 'policy', policyDigest, valid.policy)
    const bindingsPath = await publishPrepared(runDir, 'bindings', bindingsDigest, valid.bindings)
    const pointer = {
      schema_version: 'qbt-execution-policy-commit/v1', status: 'committed',
      publication_source: publicationSource,
      policy_digest: policyDigest, bindings_digest: bindingsDigest,
      policy_path: policyPath, bindings_path: bindingsPath,
    }
    await writeJsonAtomic(pointerPath(runDir), pointer)
    await _afterPolicyPointer?.(pointer)
    await initializeCommittedExplorationAdmission({ runDir, policy: valid.policy, policyDigest,
      publicationSource })
    return { status: 'committed', ...pointer }
  }))
}
export async function readCommittedExecutionPolicy(runDir) {
  const pointer = await readJson(pointerPath(runDir), null)
  if (!pointer || !['committed', 'disabled', 'disabling'].includes(pointer.status)) return null
  const policy = JSON.parse(await readFile(pointer.policy_path, 'utf8'))
  const bindings = JSON.parse(await readFile(pointer.bindings_path, 'utf8'))
  if (digestOf(policy) !== pointer.policy_digest || digestOf(bindings) !== pointer.bindings_digest) {
    throw fail('POLICY_COMMIT_INVALID', 'prepared content does not match the commit pointer')
  }
  return { pointer, policy: pointer.status === 'committed' ? policy : { ...policy, mode: pointer.status }, bindings }
}
export async function disableExecutionPolicy(runDir, dispatchAdvanceClaim) {
  return underDispatchAdvanceLock(runDir, dispatchAdvanceClaim, () => withCommitLock(runDir, async () => {
    const pointer = await readJson(pointerPath(runDir), null)
    if (!pointer) return { status: 'legacy' }
    await writeJsonAtomic(pointerPath(runDir), { ...pointer, status: 'disabling' })
    const active = await quiescenceState(runDir)
    if (active.length) return { status: 'disabling', outstanding_actors: active }
    const disabled = { ...pointer, status: 'disabled' }
    await writeJsonAtomic(pointerPath(runDir), disabled)
    return { status: 'disabled' }
  }))
}
