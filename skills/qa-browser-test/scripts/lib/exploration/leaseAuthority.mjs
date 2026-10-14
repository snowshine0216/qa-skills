import { createHash } from 'node:crypto'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, normalize, parse, relative, resolve, sep } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import { underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'
import { readCommittedExecutionPolicy, validatePolicyAuthority } from '../execution-control/policyRepository.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
const REQUEST_SCHEMA = 'qbt-exploration-lease-request/v1', ASSIGNMENT_SCHEMA = 'qbt-exploration-lease-assignment/v1'
const SHA = /^[a-f0-9]{64}$/
const REQUEST_KEYS = ['account', 'evidence', 'fixture_id', 'parent_planned_ids', 'policy_digest', 'prerequisite_ids', 'reset_epoch', 'run_id', 'schema_version', 'scope']
const ASSIGNMENT_KEYS = [...REQUEST_KEYS.filter((key) => key !== 'schema_version'), 'lease_id', 'lease_requirements', 'receipt_digest', 'schema_version']
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const sortedUnique = (values) => Array.isArray(values) && values.length > 0
  && values.every((value) => typeof value === 'string' && value.length > 0)
  && new Set(values).size === values.length
  && values.every((value, index) => index === 0 || values[index - 1].localeCompare(value) < 0)
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && same(Object.keys(value).sort(), [...keys].sort())
const digestBytes = (bytes) => createHash('sha256').update(bytes).digest('hex')
const assignmentDir = (runDir) => join(runDir, 'exploration', 'lease_assignments')
function assertRequestShape(request) {
  const valid = exactKeys(request, REQUEST_KEYS) && request.schema_version === REQUEST_SCHEMA
    && typeof request.run_id === 'string' && request.run_id.length > 0 && SHA.test(request.policy_digest ?? '')
    && sortedUnique(request.parent_planned_ids) && sortedUnique(request.prerequisite_ids)
    && request.scope && typeof request.scope === 'object'
    && !Array.isArray(request.scope) && Number.isInteger(request.reset_epoch) && request.reset_epoch >= 0
    && typeof request.fixture_id === 'string' && request.fixture_id.length > 0 && typeof request.account === 'string'
    && request.account.length > 0 && exactKeys(request.evidence, ['ref', 'sha256'])
    && typeof request.evidence.ref === 'string' && request.evidence.ref.length > 0
    && SHA.test(request.evidence.sha256 ?? '')
  if (!valid) throw fail('EXPLORATION_LEASE_REQUEST_INVALID', 'exact sorted lease request fields are required')
}
async function evidenceBytes(runDir, evidence) {
  const root = await realpath(resolve(runDir)).catch(() => null), candidate = join(runDir, evidence.ref)
  const lexical = relative(resolve(runDir), resolve(candidate))
  if (!root || isAbsolute(evidence.ref) || normalize(evidence.ref) !== evidence.ref
      || !lexical || lexical === '..' || lexical.startsWith(`..${sep}`)) {
    throw fail('EXPLORATION_LEASE_EVIDENCE_INVALID', 'evidence ref must be confined to the run')
  }
  const [entry, actual, bytes] = await Promise.all([lstat(candidate).catch(() => null), realpath(candidate).catch(() => null), readFile(candidate).catch(() => null)])
  if (!entry || !actual || !bytes) throw fail('EXPLORATION_LEASE_EVIDENCE_UNAVAILABLE', 'evidence bytes are unavailable')
  const physical = actual ? relative(root, actual) : null
  if (!entry.isFile() || entry.isSymbolicLink() || !physical
      || physical === '..' || physical.startsWith(`..${sep}`)
      || digestBytes(bytes) !== evidence.sha256) {
    throw fail('EXPLORATION_LEASE_EVIDENCE_INVALID', 'evidence bytes or confinement differ')
  }
}
function mergeLeaseRequirements(requirements) {
  const merged = {}
  for (const requirement of requirements) {
    for (const [key, value] of Object.entries(requirement.lease_requirements ?? {})) {
      if (Object.hasOwn(merged, key) && !same(merged[key], value)) throw fail(
        'EXPLORATION_LEASE_AUTHORITY_INVALID', `conflicting lease requirement ${key}`)
      merged[key] = structuredClone(value)
    }
  }
  return merged
}
function resolveBindingAuthority(committed, request) {
  const rows = committed.bindings.bindings ?? []
  const selected = request.parent_planned_ids.map((id) => rows.filter((row) => row.unit_id === id))
  if (selected.some((matches) => matches.length !== 1)) throw fail(
    'EXPLORATION_LEASE_AUTHORITY_INVALID', 'each parent must have one committed binding')
  const requirements = selected.flatMap(([binding]) => binding.requires ?? [])
  const prerequisiteIds = [...new Set(requirements.map((row) => row.prerequisite_id))].sort()
  const coordinatesMatch = requirements.length > 0 && requirements.every((row) => typeof row.prerequisite_id
    === 'string' && row.prerequisite_id.length > 0 && same(row.scope, request.scope)
    && row.reset_epoch === request.reset_epoch)
  const scopeIdsMatch = request.scope.fixture_id === request.fixture_id
    && request.scope.account === request.account && (!Object.hasOwn(request.scope, 'prerequisite_ids')
      || same(request.scope.prerequisite_ids, request.prerequisite_ids))
  const leaseRequirements = mergeLeaseRequirements(requirements)
  if (!coordinatesMatch || !scopeIdsMatch || !same(prerequisiteIds, request.prerequisite_ids)
      || leaseRequirements.account !== request.account) throw fail(
    'EXPLORATION_LEASE_AUTHORITY_INVALID', 'binding scope, reset, prerequisites, or account differ')
  return leaseRequirements
}
const leaseCoordinates = (request) => ({ run_id: request.run_id, policy_digest: request.policy_digest,
  parent_planned_ids: request.parent_planned_ids, scope: request.scope, fixture_id: request.fixture_id,
  account: request.account, reset_epoch: request.reset_epoch, evidence: request.evidence })
const leaseId = (request) => `lease-${sha256Bytes(canonicalLeanJson(leaseCoordinates(request)))}`
function assignmentFor(request, leaseRequirements) {
  const body = { ...structuredClone(request),
    schema_version: ASSIGNMENT_SCHEMA, lease_id: leaseId(request),
    lease_requirements: structuredClone(leaseRequirements) }
  return { ...body, receipt_digest: sha256Bytes(canonicalLeanJson(body)) }
}
function validateAssignment(value) {
  if (!exactKeys(value, ASSIGNMENT_KEYS) || value.schema_version !== ASSIGNMENT_SCHEMA
      || !SHA.test(value.receipt_digest ?? '') || value.lease_id !== leaseId(value)) throw fail(
    'EXPLORATION_LEASE_ASSIGNMENT_INVALID', 'assignment shape or identity is invalid')
  const { lease_id: lease, lease_requirements: requirements,
    receipt_digest: digest, ...requestFields } = value
  try { assertRequestShape({ ...requestFields, schema_version: REQUEST_SCHEMA }) } catch {
    throw fail('EXPLORATION_LEASE_ASSIGNMENT_INVALID', 'assignment request coordinates are invalid')
  }
  const { receipt_digest: ignored, ...body } = value
  if (value.receipt_digest !== sha256Bytes(canonicalLeanJson(body))) throw fail(
    'EXPLORATION_LEASE_ASSIGNMENT_INVALID', 'assignment digest differs')
  return Object.freeze(structuredClone(value))
}
async function readAssignmentFile(runDir, name) {
  const path = join(assignmentDir(runDir), name)
  const [entry, root, actual] = await Promise.all([lstat(path).catch(() => null),
    realpath(resolve(runDir)).catch(() => null), realpath(path).catch(() => null)])
  const rel = root && actual ? relative(root, actual) : null
  if (!entry?.isFile() || entry.isSymbolicLink() || !rel || rel === '..' || rel.startsWith(`..${sep}`)) throw fail(
    'EXPLORATION_LEASE_ASSIGNMENT_INVALID', 'assignment must be a confined regular file')
  const assignment = validateAssignment(await readJson(path, null))
  if (name !== `${assignment.lease_id}.json`) throw fail(
    'EXPLORATION_LEASE_ASSIGNMENT_INVALID', 'assignment filename differs from lease identity')
  return assignment
}
async function writeAssignment(runDir, assignment) {
  const path = join(assignmentDir(runDir), `${assignment.lease_id}.json`)
  try {
    await writeFileAtomicExclusive(path, canonicalLeanJson(assignment))
    return { status: 'assigned', path }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    let existing
    try { existing = validateAssignment(await readJson(path, null)) } catch {
      throw fail('EXPLORATION_LEASE_ASSIGNMENT_CONFLICT', 'existing lease assignment is invalid')
    }
    if (!same(existing, assignment)) throw fail('EXPLORATION_LEASE_ASSIGNMENT_CONFLICT',
      'existing lease assignment differs')
    return { status: 'already_assigned', path }
  }
}
async function assignLocked(input) {
  assertRequestShape(input.request)
  const committed = await readCommittedExecutionPolicy(input.runDir)
  const enabled = committed?.pointer?.status === 'committed' && committed.policy.mode === 'enforce'
    && committed.policy.budgets?.exploration === 1 && committed.policy.run_id === input.request.run_id
    && committed.pointer.policy_digest === input.request.policy_digest
  if (!enabled) throw fail('EXPLORATION_LEASE_POLICY_INVALID', 'enabled committed exploration policy required')
  await validatePolicyAuthority(input.runDir, committed, input.request.run_id, false)
  await evidenceBytes(input.runDir, input.request.evidence)
  const assignment = assignmentFor(input.request, resolveBindingAuthority(committed, input.request))
  const written = await writeAssignment(input.runDir, assignment)
  await input._afterAssignment?.(assignment)
  return { status: written.status, lease_id: assignment.lease_id,
    receipt_digest: assignment.receipt_digest, assignment_path: written.path, assignment }
}
export function assignExplorationLease(input) {
  return underDispatchAdvanceLock(input.runDir, input.dispatchAdvanceClaim, () => (
    withCommitLock(input.runDir, () => assignLocked(input))))
}
export async function assignExplorationLeaseCli(opts) {
  const validPath = isAbsolute(opts.leaseFile ?? '') && normalize(opts.leaseFile) === opts.leaseFile
    && parse(opts.leaseFile).root !== opts.leaseFile
  const entry = validPath ? await lstat(opts.leaseFile).catch(() => null) : null
  if (!entry?.isFile() || entry.isSymbolicLink()) throw fail(
    'EXPLORATION_LEASE_REQUEST_FILE_INVALID', 'absolute regular --lease-file is required')
  const request = JSON.parse(await readFile(opts.leaseFile, 'utf8'))
  const result = await assignExplorationLease({ runDir: opts.runDir, request })
  console.log(JSON.stringify(result))
  return result
}
export async function readExplorationLeaseAssignment(runDir, receiptDigest) {
  if (!SHA.test(receiptDigest ?? '')) throw fail(
    'EXPLORATION_LEASE_ASSIGNMENT_INVALID', 'receipt digest is required')
  const names = await readdir(assignmentDir(runDir)).catch((error) => (
    error.code === 'ENOENT' ? [] : Promise.reject(error)))
  const rows = await Promise.all(names.filter((name) => name.endsWith('.json'))
    .map((name) => readAssignmentFile(runDir, name)))
  const matches = rows.filter((row) => row.receipt_digest === receiptDigest)
  if (matches.length === 0) throw fail('EXPLORATION_LEASE_ASSIGNMENT_UNAVAILABLE', 'lease assignment is unavailable')
  if (matches.length > 1) throw fail('EXPLORATION_LEASE_ASSIGNMENT_INVALID', 'lease assignment is ambiguous')
  return matches[0]
}
export async function assertExplorationLeaseAuthority({ runDir, receiptDigest,
  parentPlannedIds, fixtureLease } = {}) {
  const assignment = await readExplorationLeaseAssignment(runDir, receiptDigest)
  await evidenceBytes(runDir, assignment.evidence)
  const committed = await readCommittedExecutionPolicy(runDir)
  const exactPolicy = committed?.pointer?.status === 'committed' && committed.pointer.policy_digest === assignment.policy_digest && committed.policy.run_id === assignment.run_id
  if (!exactPolicy) throw fail('EXPLORATION_LEASE_AUTHORITY_INVALID', 'current policy differs')
  await validatePolicyAuthority(runDir, committed, assignment.run_id, false)
  const leaseRequirements = resolveBindingAuthority(committed, assignment)
  if (!same(leaseRequirements, assignment.lease_requirements)) throw fail(
    'EXPLORATION_LEASE_AUTHORITY_INVALID', 'assignment lease requirements differ')
  const expectedLease = { lease_id: assignment.lease_id, fixture_id: assignment.fixture_id, account: assignment.account, reset_epoch: assignment.reset_epoch }
  if ((parentPlannedIds && !same(parentPlannedIds, assignment.parent_planned_ids))
      || (fixtureLease && !same(fixtureLease, expectedLease))) throw fail(
    'EXPLORATION_LEASE_AUTHORITY_INVALID', 'consumer lease coordinates differ')
  return { assignment, fixtureLease: expectedLease, leaseRequirements }
}
export async function assertExplorationLeaseBooking(input) {
  const authority = await assertExplorationLeaseAuthority(input)
  const mismatch = ['account', 'fixture_id', 'reset_epoch', 'lease_id'].find((field) => input.leaseBinding?.[field]
    !== undefined && input.leaseBinding[field] !== authority.assignment[field])
  if (mismatch) throw fail('EXPLORATION_LEASE_BOOKING_INVALID', `booking ${mismatch} differs from assignment`)
  return { ...authority, leaseBinding: { ...structuredClone(input.leaseBinding),
    lease_id: authority.assignment.lease_id, fixture_id: authority.assignment.fixture_id,
    reset_epoch: authority.assignment.reset_epoch, lease_assignment_digest: authority.assignment.receipt_digest } }
}
