import { updateEntryStatus, isValidStatus } from './objectsManifest.mjs'
import { validateComponentRecord } from './componentReadiness.mjs'
import { cloneIdentityFromResult, findNamedEntry } from './cloneRecipe.mjs'
import { checkComponentAwareResult } from '../unit-commit/commitResultValidation.mjs'
import { findCloneOutcomeWitness } from './reviewedCloneOutcomeWitness.mjs'
import { buildObjectEntryFields } from '../unit-commit/commitObjectManifestSync.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'

const fail = () => { throw checkpointError('CHECKPOINT_REVIEW_REQUIRED') }
const own = (value, key) => Object.hasOwn(value, key)
const timestamp = (value) => value === null || typeof value === 'string' && Number.isFinite(Date.parse(value))
const strings = (value) => Array.isArray(value) && value.every((s) => typeof s === 'string')

function componentObservation(component) {
  const record = component?.verification ?? component
  if (!validateComponentRecord(record).ok) fail()
  if (component.verification && component.status !== record.status) fail()
  // Optional record/wrapper metadata is accepted and persisted by the domain
  // projection. Preserve that observation schema after its real validation.
  return structuredClone(component)
}

export function permittedGeneratedIdentity(reviewed, live) {
  if (reviewed.object_id != null || live.object_id == null) return {}
  if (reviewed.created === true || reviewed.reused_from_inventory === true || reviewed.source === 'inventory') fail()
  if (typeof live.object_id !== 'string' || !/^[a-f0-9]{32}$/i.test(live.object_id)) fail()
  // Clone commits prove identity through their complete operation witness. A
  // fresh scalar creation may seed it before a later failed identity replaces
  // its ready record; the actual latest ready reducer still has to match.
  if (reviewed.source === 'clone' && own(live, 'result_path')) return { object_id: live.object_id }
  if (Array.isArray(live.components)) {
    const identity = cloneIdentityFromResult({ result: { components: live.components.map(componentObservation) } })
    if (identity?.object_id !== live.object_id) fail()
  } else if (live.created !== true || live.status !== 'created') fail()
  return { object_id: live.object_id }
}

function resultObservation(live) {
  if (!Array.isArray(live.errors) || !Number.isInteger(live.attempts) || live.attempts < 1 || !timestamp(live.last_attempt_at)) fail()
  return { components: Array.isArray(live.components) ? live.components.map(componentObservation) : undefined }
}

function standaloneOutcome(reviewed, live) {
  const path = reviewed.target_path || `test-data/${reviewed.name}`
  if (live.status !== 'created') fail()
  return { status: 'created', created: true, errors: [], result_path: path, usage_path: `${path}.usage.json`,
    last_attempt_at: live.last_attempt_at, attempts: live.attempts,
    advisory: [{ field: 'presence_only', value: path, reason: 'no_live_evidence' }] }
}

function outcomeFields(reviewed, live, standalone) {
  const result = resultObservation(live)
  if (standalone && (own(live, 'usage_path') || own(live, 'advisory'))) return standaloneOutcome(reviewed, live)
  return buildObjectEntryFields({ unitId: reviewed.id ?? reviewed.name, result, objectStatus: live.status,
    canonicalErrors: live.errors, attempt: live.attempts, hasComponents: Boolean(result.components), lastAttemptAt: live.last_attempt_at })
}

function replayCommittedOutcome(aggregate, reviewed, live, standalone) {
  const unitId = reviewed.id ?? reviewed.name
  const fields = outcomeFields(reviewed, live, standalone)
  const ordinary = updateEntryStatus(aggregate, unitId, fields)
  // Preserve the typed bare-record, matrix and standalone lifecycle adapters.
  const typed = (!fields.components || fields.components.length > 0) && (fields.components ?? []).every((row) => !row.verification
    || checkComponentAwareResult({ components: [row] }).ok
    || (reviewed.components ?? []).some((prior) => canonicalLeanJson(prior) === canonicalLeanJson(row)))
  const clone = !standalone && reviewed.id === undefined && findNamedEntry(aggregate, unitId)?.source === 'clone'
  const identity = cloneIdentityFromResult({ result: fields })
  const ordinaryClone = !live.errors.some((error) => error?.code === 'CLONE_COMPONENT_MISSING')
    && (!identity || identity.object_id === live.object_id)
  if (typed && (!clone || ordinaryClone) && canonicalLeanJson(findNamedEntry(ordinary, unitId) ?? null) === canonicalLeanJson(live)) return ordinary
  if (clone) {
    const candidate = findCloneOutcomeWitness({ aggregate, reviewed, live })
    if (!candidate) fail()
    return candidate
  }
  return ordinary
}

function validCreatedObservation(aggregate, reviewed, live, standalone) {
  if (live.created === reviewed.created || live.created === (live.status === 'created')) return true
  if (!own(live, 'result_path') || !Array.isArray(live.components)) return false
  const committed = replayCommittedOutcome(aggregate, reviewed, live, standalone)
  return findNamedEntry(committed, reviewed.id ?? reviewed.name)?.created === live.created
}

export function replayFixtureOutcome(aggregate, reviewed, live, standalone) {
  if (reviewed.status === 'out_of_scope' && live.status !== 'out_of_scope') fail()
  const unitId = reviewed.id ?? reviewed.name
  let next = aggregate
  if (live.status !== undefined && live.status !== 'out_of_scope') {
    if (!isValidStatus(live.status)) fail()
    next = updateEntryStatus(next, unitId, { status: live.status })
  }
  if (own(live, 'created')) {
    if (typeof live.created !== 'boolean') fail()
    if (!validCreatedObservation(aggregate, reviewed, live, standalone)) fail()
    next = updateEntryStatus(next, unitId, { created: live.created })
  }
  if (reviewed.id !== undefined && own(live, 'components') && !own(live, 'result_path')) {
    next = updateEntryStatus(next, unitId, { components: live.components.map(componentObservation) })
  }
  if (reviewed.id !== undefined && own(live, 'errors') && !own(live, 'result_path')) {
    if (!Array.isArray(live.errors)) fail()
    next = updateEntryStatus(next, unitId, { errors: structuredClone(live.errors) })
  }
  const opaque = {}
  for (const key of ['env_info', 'created_at', 'updated_at', 'findings_synced_files']) {
    if (!own(live, key)) continue
    if (key === 'findings_synced_files' && !strings(live[key])) fail()
    if (key.endsWith('_at') && !timestamp(live[key])) fail()
    if (key === 'env_info' && (!live[key] || typeof live[key] !== 'object' || Array.isArray(live[key]))) fail()
    opaque[key] = live[key]
  }
  if (Object.keys(opaque).length) next = updateEntryStatus(next, unitId, opaque)
  return own(live, 'result_path') ? replayCommittedOutcome(next, reviewed, live, standalone) : next
}
