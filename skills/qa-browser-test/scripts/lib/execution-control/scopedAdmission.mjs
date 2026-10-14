import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { join } from 'node:path'
import { readCommittedExecutionPolicy, validatePolicyAuthority } from './policyRepository.mjs'
import { readControllerEvents } from './controllerRepository.mjs'
import { latestBlockerRequestResolution } from './auxiliaryWork.mjs'
import { assertKnownAuxiliary } from './auxiliaryLifecycle.mjs'
const same = (a, b) => canonicalLeanJson(a) === canonicalLeanJson(b)
export function blockerId({ runId = 'run', scope, prerequisiteId, resetEpoch }) {
  return `blocker-${sha256Bytes(canonicalLeanJson({ run_id: runId, scope, prerequisite_id: prerequisiteId, reset_epoch: resetEpoch }))}`
}
function blockersFrom(events) {
  return events.filter((e) => e.observation_kind === 'prerequisite_failure' && e.blocker_candidate?.prerequisite_id && e.evidence_refs?.length).map((e) => {
    const c = e.blocker_candidate
    const blocker_id = blockerId({ runId: e.run_id, scope: c.scope, prerequisiteId: c.prerequisite_id, resetEpoch: c.reset_epoch })
    const current = latestBlockerRequestResolution(events, { blocker_id,
      scope: c.scope, reset_epoch: c.reset_epoch }, { legacyPolicy: 'strict' })
    const diagnosing = events.some((x) => x.type === 'diagnosis_observed'
      && x.reset_epoch === c.reset_epoch && same(x.scope, c.scope))
    return { blocker_id, prerequisite_id: c.prerequisite_id, scope: c.scope,
      reset_epoch: c.reset_epoch, cause_class: c.cause_class ?? 'unresolved',
      state: current.successful ? 'resolved' : current.request ? 'reprobe_requested'
        : diagnosing ? 'diagnosing' : 'confirmed', source_unit_id: e.unit_id }
  })
}
const matches = (req, b) => b.state !== 'resolved' && b.prerequisite_id === req.prerequisite_id && same(b.scope, req.scope)
const exactReadiness = (requirement, event, policyFingerprint) => event.type === 'prerequisite_ready'
  && event.successful === true && event.prerequisite_id === requirement.prerequisite_id
  && event.reset_epoch === (requirement.reset_epoch ?? 'initial')
  && (!policyFingerprint || event.policy_fingerprint === policyFingerprint)
  && same(event.scope, requirement.scope)
const needsReadiness = (unit, events, policyFingerprint) => (unit.requires ?? []).some((requirement) => (
  requirement.readiness_probe && !events.some((event) => exactReadiness(requirement, event, policyFingerprint))
))
export function evaluateScopedAdmission({ units, events, policyMode = 'enforce', policyFingerprint }) {
  const blockers = blockersFrom(events)
  const enforced = policyMode === 'enforce' ? blockers : []
  const readiness = units.filter((unit) => needsReadiness(unit, events, policyFingerprint))
  const held = policyMode === 'enforce' ? units.filter((unit) => (
    readiness.includes(unit)
    || (unit.requires ?? []).some((requirement) => enforced.some((blocker) => matches(requirement, blocker)))
  )) : []
  const heldIds = new Set(held.map((u) => u.id))
  const diagnostics = enforced.filter((blocker) => blocker.state === 'confirmed'
    && !events.some((event) => event.type === 'diagnosis_requested'
      && event.blocker_id === blocker.blocker_id))
  return { blockers, held, admitted: units.filter((u) => !heldIds.has(u.id)), diagnostics,
    readiness_recommendations: readiness,
    preserved_failures: [...new Set(blockers.map((b) => b.source_unit_id))] }
}
export const drainObservationsBeforeAdmission = evaluateScopedAdmission

export function blockerDiagnosisSeeds(bindings, events, policyFingerprint) {
  const units = bindings.map((binding) => ({ id: binding.unit_id, requires: binding.requires }))
  return evaluateScopedAdmission({ units, events, policyMode: 'enforce', policyFingerprint })
    .diagnostics.map((blocker) => ({ ...blocker, parent_planned_ids: units
      .filter((unit) => (unit.requires ?? []).some((requirement) => (
        requirement.prerequisite_id === blocker.prerequisite_id
        && same(requirement.scope, blocker.scope)
      ))).map((unit) => unit.id).sort() }))
}

const stoppedMode = (mode) => mode === 'disabled' || mode === 'disabling'
const bindingMismatch = (unitId) => Object.assign(
  new Error(`POLICY_BINDING_AUTHORITY_MISMATCH: no committed binding for ${unitId}`),
  { code: 'POLICY_BINDING_AUTHORITY_MISMATCH' },
)
const kindMismatch = (kind, unitId) => Object.assign(
  new Error(`POLICY_UNIT_KIND_MISMATCH: ${unitId} is not authorized as ${kind}`),
  { code: 'POLICY_UNIT_KIND_MISMATCH' },
)
const auxiliaryId = (unitId) => /^aux-[a-f0-9]{64}$/.test(unitId)
const preparationError = (code, message) => Object.assign(
  new Error(`${code}: ${message}`), { code },
)
function bindingsForUnits(committed, unitIds) {
  const byId = new Map(committed.bindings.bindings.map((entry) => [entry.unit_id, entry]))
  const missing = unitIds.find((unitId) => !byId.has(unitId))
  if (missing) throw bindingMismatch(missing)
  return byId
}
async function dispatchKindAuthority(runDir, committed, unitIds, kind) {
  if (kind === 'auxiliary') {
    try { return await Promise.all(unitIds.map((unitId) => assertKnownAuxiliary(runDir, unitId))) }
    catch { throw kindMismatch(kind, unitIds[0]) }
  }
  if (kind === 'object') {
    const reserved = unitIds.find(auxiliaryId)
    if (reserved) throw kindMismatch(kind, reserved)
    return null
  }
  if (kind === 'scenario' && unitIds.some(auxiliaryId)) throw kindMismatch(kind, unitIds.find(auxiliaryId))
  if (kind === 'planned') return committed ? bindingsForUnits(committed, unitIds) : null
  if (kind === 'scenario') return committed ? bindingsForUnits(committed, unitIds) : null
  throw kindMismatch(kind, unitIds[0])
}
async function readAdmissionPolicy(runDir) {
  const committed = await readCommittedExecutionPolicy(runDir)
  if (!committed) {
    let preparation
    try { preparation = await readJson(join(runDir, 'context', 'execution_policy_preparation.json'), null) }
    catch (error) { throw preparationError('POLICY_PREPARATION_INVALID', error.message) }
    if (!preparation) return null
    const schemas = ['qbt-execution-policy-preparation/v1', 'qbt-execution-policy-preparation/v2']
    const v2 = preparation.schema_version === schemas[1]
    const v2Identity = typeof preparation.run_id === 'string' && preparation.run_id.length > 0
      && /^[a-f0-9]{64}$/.test(preparation.source_plan_sha256 ?? '')
    if (!schemas.includes(preparation.schema_version)
        || !['off', 'observe', 'enforce'].includes(preparation.mode)
        || preparation.status !== 'preparing' || (v2 && !v2Identity)) {
      throw preparationError('POLICY_PREPARATION_INVALID', 'unsupported preparation authority')
    }
    if (preparation.mode === 'off') return null
    throw preparationError('PREREQUISITE_BINDINGS_UNRESOLVED', 'active preparation has no committed policy')
  }
  if (stoppedMode(committed.policy.mode)) return committed
  await validatePolicyAuthority(runDir, committed, committed.policy.run_id, false)
  return committed
}
export async function assertUnitsAdmission(runDir, unitIds, kind = 'planned') {
  const committed = await readAdmissionPolicy(runDir)
  if (committed && stoppedMode(committed.policy.mode)) {
    throw Object.assign(new Error(`CONTROLLED_POLICY_${committed.policy.mode.toUpperCase()}: ${unitIds.join(', ')} remain held`),
      { code: 'CONTROLLED_POLICY_DISABLED' })
  }
  const byId = await dispatchKindAuthority(runDir, committed, unitIds, kind)
  if (kind === 'auxiliary') {
    const exploration = byId.filter((manifest) => manifest.subtype === 'exploration')
    for (const manifest of exploration) {
      await assertUnitsAdmission(runDir, manifest.parent_planned_ids, 'planned')
    }
    return
  }
  if (!committed || kind === 'auxiliary' || kind === 'object'
      || committed.policy.mode !== 'enforce') return
  const decision = evaluateScopedAdmission({
    units: unitIds.map((id) => ({ id, requires: byId.get(id)?.requires ?? [] })),
    events: await readControllerEvents(runDir), policyMode: 'enforce',
    policyFingerprint: committed.policy.manifest_digest,
  })
  if (decision.held.length === 0) return
  const error = new Error(`PREREQUISITE_HELD: ${decision.held[0].id} is held by accepted blocker evidence`)
  error.code = 'PREREQUISITE_HELD'
  throw error
}
export const assertUnitAdmission = (runDir, unitId, kind = 'planned') => (
  assertUnitsAdmission(runDir, [unitId], kind)
)

export async function filterUnitsByScopedAdmission(runDir, units) {
  const committed = await readAdmissionPolicy(runDir)
  if (!committed) return { admitted: units, held: [] }
  if (stoppedMode(committed.policy.mode)) {
    return { admitted: [], held: units, blockers: [], diagnostics: [], preserved_failures: [] }
  }
  const byId = bindingsForUnits(committed, units.map((unit) => unit.id))
  const controlled = units.map((unit) => ({ ...unit, requires: byId.get(unit.id)?.requires ?? [] }))
  const decision = evaluateScopedAdmission({ units: controlled, events: await readControllerEvents(runDir),
    policyMode: committed.policy.mode, policyFingerprint: committed.policy.manifest_digest })
  const admittedIds = new Set(decision.admitted.map((unit) => unit.id))
  return { ...decision, admitted: units.filter((unit) => admittedIds.has(unit.id)),
    held: units.filter((unit) => !admittedIds.has(unit.id)) }
}
