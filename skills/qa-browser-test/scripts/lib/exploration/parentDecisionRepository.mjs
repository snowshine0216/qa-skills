import { createHash } from 'node:crypto'
import { appendFile, lstat, mkdir, readFile, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, normalize, parse, relative, resolve, sep } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import { underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'
import { readCommittedExecutionPolicy, validatePolicyAuthority } from '../execution-control/policyRepository.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { assertExplorationAdmission } from './admissionControl.mjs'
import { assertExplorationLeaseAuthority } from './leaseAuthority.mjs'
import { assertSeedParentCharter, readDurableCharter } from './charterRepository.mjs'

const SCHEMA = 'qbt-exploration-parent-decision/v1'
const RECEIPT_SCHEMA = 'qbt-exploration-parent-decision-receipt/v1'
const ATTEMPT_SCHEMA = 'qbt-exploration-parent-decision-held-attempt/v1'
const SHA = /^[a-f0-9]{64}$/, AUX = /^aux-[a-f0-9]{64}$/
const COMMON = ['schema_version', 'run_id', 'policy_digest', 'kind', 'parent_planned_ids', 'lease_assignment_digest', 'rationale']
const KIND_KEYS = { seed: ['source', 'oracle_source', 'charter'], followup: ['prior_charter_id', 'checkpoint_digest', 'selected_action_id'] }
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && same(Object.keys(value).sort(), [...keys].sort())
const present = (value) => typeof value === 'string' && value.length > 0
const sortedUnique = (rows) => Array.isArray(rows) && rows.length > 0 && rows.every(present) && rows.every((row, index) => index === 0 || rows[index - 1].localeCompare(row) < 0)
const storeRoot = (runDir) => join(runDir, 'exploration', 'parent_decisions')
const digestBytes = (bytes) => createHash('sha256').update(bytes).digest('hex')
function assertBody(value) {
  const kindKeys = KIND_KEYS[value?.kind]
  const valid = kindKeys && exact(value, [...COMMON, ...kindKeys]) && value.schema_version === SCHEMA
    && present(value.run_id) && SHA.test(value.policy_digest ?? '') && sortedUnique(value.parent_planned_ids)
    && SHA.test(value.lease_assignment_digest ?? '') && present(value.rationale)
  const followup = value?.kind !== 'followup' || (AUX.test(value.prior_charter_id ?? '')
    && SHA.test(value.checkpoint_digest ?? '') && present(value.selected_action_id))
  if (!valid || !followup) throw fail('EXPLORATION_PARENT_DECISION_INVALID', 'exact decision fields are required')
  return JSON.parse(canonicalLeanJson(value))
}
async function confinedBytes(runDir, source) {
  if (!exact(source, ['ref', 'sha256']) || !present(source.ref) || !SHA.test(source.sha256 ?? '')
      || isAbsolute(source.ref) || normalize(source.ref) !== source.ref) {
    throw fail('EXPLORATION_PARENT_DECISION_SOURCE_INVALID', 'source coordinates are invalid')
  }
  const path = join(runDir, source.ref)
  const [runRoot, entry, actual, bytes] = await Promise.all([realpath(resolve(runDir)).catch(() => null), lstat(path).catch(() => null), realpath(path).catch(() => null), readFile(path).catch(() => null)])
  const physical = runRoot && actual ? relative(runRoot, actual) : null
  if (!entry?.isFile() || entry.isSymbolicLink() || !bytes || !physical || physical === '..'
      || physical.startsWith(`..${sep}`) || digestBytes(bytes) !== source.sha256) {
    throw fail('EXPLORATION_PARENT_DECISION_SOURCE_INVALID', 'source bytes or confinement differ')
  }
}
function validateStored(value, name) {
  const bodyKeys = [...COMMON, ...(KIND_KEYS[value?.kind] ?? [])]
  if (!exact(value, [...bodyKeys, 'decision_id', 'sequence'])) throw fail('EXPLORATION_PARENT_DECISION_STORE_INVALID', `invalid decision at ${name}`)
  const { decision_id: decisionId, sequence, ...body } = value
  assertBody(body)
  const expectedName = `${String(sequence).padStart(12, '0')}-${decisionId}.json`
  if (!Number.isSafeInteger(sequence) || sequence < 1 || decisionId !== sha256Bytes(canonicalLeanJson(body)) || name !== expectedName) {
    throw fail('EXPLORATION_PARENT_DECISION_STORE_INVALID', `identity differs at ${name}`)
  }
  return Object.freeze(structuredClone(value))
}
function validateReceipt(value, decision) {
  const published = value?.disposition === 'published'
  const keys = published ? ['schema_version', 'decision_id', 'sequence', 'disposition', 'authority_digest', 'aux_id', 'generation', 'pointer_digest', 'reservation_digest']
    : ['schema_version', 'decision_id', 'sequence', 'disposition', 'authority_digest', 'reason']
  const valid = exact(value, keys) && value.schema_version === RECEIPT_SCHEMA && value.decision_id === decision.decision_id
    && value.sequence === decision.sequence && SHA.test(value.authority_digest ?? '')
    && (published ? AUX.test(value.aux_id ?? '') && Number.isSafeInteger(value.generation) && value.generation > 0
      && SHA.test(value.pointer_digest ?? '') && SHA.test(value.reservation_digest ?? '') : value.disposition === 'rejected' && present(value.reason))
  if (!valid) throw fail('EXPLORATION_PARENT_DECISION_RECEIPT_INVALID', 'terminal receipt is invalid')
  return value
}
async function readReceipt(runDir, decision) {
  const value = await readJson(join(storeRoot(runDir), 'receipts', `${decision.decision_id}.json`), null)
  return value ? validateReceipt(value, decision) : null
}
async function scan(runDir) {
  const entries = await readdir(storeRoot(runDir), { withFileTypes: true }).catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error))
  const files = entries.filter((entry) => entry.name.endsWith('.json'))
  if (files.some((entry) => !entry.isFile())) throw fail(
    'EXPLORATION_PARENT_DECISION_STORE_INVALID', 'decision-like entries must be regular files')
  const decisions = await Promise.all(files.map(async ({ name }) => {
    if (!/^\d{12}-[a-f0-9]{64}\.json$/.test(name)) throw fail('EXPLORATION_PARENT_DECISION_STORE_INVALID', `unexpected decision file ${name}`)
    return validateStored(await readJson(join(storeRoot(runDir), name), null), name)
  }))
  const sequences = new Set(decisions.map((row) => row.sequence)), ids = new Set(decisions.map((row) => row.decision_id))
  if (sequences.size !== decisions.length || ids.size !== decisions.length) throw fail('EXPLORATION_PARENT_DECISION_STORE_INVALID', 'duplicate sequence or decision identity')
  const ordered = decisions.toSorted((left, right) => left.sequence - right.sequence)
  if (ordered.some((row, index) => row.sequence !== index + 1)) throw fail(
    'EXPLORATION_PARENT_DECISION_STORE_INVALID', 'decision sequence is not contiguous')
  return Promise.all(ordered.map(async (decision) => ({ decision, receipt: await readReceipt(runDir, decision) })))
}
export const readParentDecisionRows = (runDir) => scan(runDir)
async function seedDecision(runDir, rows, decision, committed) {
  let current = decision
  const seen = new Set()
  for (let depth = 0; depth <= 2; depth += 1) {
    if (seen.has(current.decision_id)) break
    seen.add(current.decision_id)
    if (current.kind === 'seed') return current
    const matches = rows.filter((row) => row.receipt?.disposition === 'published'
      && row.receipt.aux_id === current.prior_charter_id)
    if (matches.length !== 1) break
    const prior = matches[0], durable = await readDurableCharter(
      runDir, current.prior_charter_id, committed), pointer = durable?.pointer
    const exact = pointer?.aux_id === prior.receipt.aux_id
      && prior.receipt.pointer_digest === sha256Bytes(canonicalLeanJson(pointer))
      && prior.receipt.reservation_digest === pointer.reservation_identity?.reservation_digest
    if (!exact) break
    current = matches[0].decision
  }
  throw fail('EXPLORATION_PARENT_DECISION_LINEAGE_INVALID',
    'unique bounded seed lineage is required')
}
export async function assertParentDecisionSources({ runDir, decision, charter, rows }) {
  const committed = await readCommittedExecutionPolicy(runDir)
  const seed = await seedDecision(runDir, rows ?? await scan(runDir), decision, committed)
  await Promise.all([confinedBytes(runDir, seed.source),
    confinedBytes(runDir, seed.oracle_source)])
  const valid = charter?.risk?.source_ref === seed.source.ref
    && charter.risk.source_sha256 === seed.source.sha256
    && charter.oracle?.source_ref === seed.oracle_source.ref
  if (!valid) throw fail('EXPLORATION_PARENT_DECISION_SOURCE_INVALID',
    'published charter differs from checked seed sources')
  return seed
}
async function assertNewAuthority(runDir, body) {
  const committed = await readCommittedExecutionPolicy(runDir)
  if (committed?.pointer?.status !== 'committed' || committed.policy.mode !== 'enforce' || committed.policy.budgets?.exploration !== 1
      || committed.policy.run_id !== body.run_id || committed.pointer.policy_digest !== body.policy_digest) {
    throw fail('EXPLORATION_PARENT_DECISION_POLICY_INVALID', 'enabled committed policy is required')
  }
  await validatePolicyAuthority(runDir, committed, body.run_id, false)
  await assertExplorationAdmission(runDir, body.policy_digest)
  const lease = await assertExplorationLeaseAuthority({ runDir, receiptDigest: body.lease_assignment_digest, parentPlannedIds: body.parent_planned_ids,
    ...(body.kind === 'seed' ? { fixtureLease: body.charter?.fixture_lease } : {}) })
  if (body.kind !== 'seed') return
  await Promise.all([confinedBytes(runDir, body.source), confinedBytes(runDir, body.oracle_source)])
  assertSeedParentCharter(body, committed, lease)
}
async function submitLocked(input) {
  const body = assertBody(input.decision), decisionId = sha256Bytes(canonicalLeanJson(body)), existing = await scan(input.runDir)
  const replay = existing.find((row) => row.decision.decision_id === decisionId)
  if (replay) return { status: 'already_submitted', decision_id: decisionId, sequence: replay.decision.sequence, decision: replay.decision }
  await assertNewAuthority(input.runDir, body)
  const sequence = (existing.at(-1)?.decision.sequence ?? 0) + 1
  if (!Number.isSafeInteger(sequence) || sequence > 999999999999) throw fail('EXPLORATION_PARENT_DECISION_SEQUENCE_INVALID', 'decision sequence is exhausted')
  const decision = { ...body, decision_id: decisionId, sequence }
  const path = join(storeRoot(input.runDir), `${String(sequence).padStart(12, '0')}-${decisionId}.json`)
  await writeFileAtomicExclusive(path, canonicalLeanJson(decision))
  return { status: 'submitted', decision_id: decisionId, sequence, decision, decision_path: path }
}
export function submitExplorationDecision(input) {
  return underDispatchAdvanceLock(input.runDir, input.dispatchAdvanceClaim, () => withCommitLock(input.runDir, () => submitLocked(input)))
}
export async function listPendingParentDecisions(runDir) {
  return (await scan(runDir)).filter((row) => !row.receipt).map((row) => row.decision)
}
export function writeParentDecisionReceipt(runDir, input, { commitClaim } = {}) {
  return withCommitLock(runDir, async () => {
    const row = (await scan(runDir)).find(({ decision }) => decision.decision_id === input.decision_id)
    if (!row || row.decision.sequence !== input.sequence) throw fail('EXPLORATION_PARENT_DECISION_RECEIPT_INVALID', 'decision identity is unavailable')
    const receipt = validateReceipt({ schema_version: RECEIPT_SCHEMA, ...structuredClone(input) }, row.decision)
    if (row.receipt && !same(row.receipt, receipt)) throw fail('EXPLORATION_PARENT_DECISION_RECEIPT_CONFLICT', 'terminal receipt differs')
    if (row.receipt) return { status: 'already_recorded', receipt: row.receipt }
    await writeFileAtomicExclusive(join(storeRoot(runDir), 'receipts', `${input.decision_id}.json`), canonicalLeanJson(receipt))
    return { status: 'recorded', receipt }
  }, { claim: commitClaim })
}

const attemptValid = (value) => exact(value, ['schema_version', 'decision_id', 'sequence', 'authority_digest', 'authority_cursor', 'reason'])
  && value.schema_version === ATTEMPT_SCHEMA && SHA.test(value.authority_digest ?? '')
  && Number.isSafeInteger(value.authority_cursor) && value.authority_cursor >= 0 && present(value.reason)
export function appendParentDecisionHeldAttempt(runDir, input, { commitClaim } = {}) {
  return withCommitLock(runDir, async () => {
    const row = (await scan(runDir)).find(({ decision }) => decision.decision_id === input.decision_id)
    const attempt = { schema_version: ATTEMPT_SCHEMA, ...structuredClone(input) }
    if (!row || row.receipt || row.decision.sequence !== input.sequence || !attemptValid(attempt)) throw fail('EXPLORATION_PARENT_DECISION_ATTEMPT_INVALID', 'pending decision and exact attempt are required')
    const path = join(storeRoot(runDir), `${input.decision_id}.attempts.jsonl`)
    const rows = (await readFile(path, 'utf8').catch((error) => error.code === 'ENOENT' ? '' : Promise.reject(error))).split('\n').filter(Boolean).map(JSON.parse)
    if (rows.some((prior) => !attemptValid(prior))) throw fail('EXPLORATION_PARENT_DECISION_ATTEMPT_INVALID', 'stored attempt is invalid')
    if (rows.some((prior) => same(prior, attempt))) return { status: 'already_recorded', attempt }
    await mkdir(storeRoot(runDir), { recursive: true }); await appendFile(path, canonicalLeanJson(attempt), 'utf8')
    return { status: 'recorded', attempt }
  }, { claim: commitClaim })
}
async function readDecisionFile(opts) {
  const file = opts.explorationDecisionFile
  const [runRoot, entry, actual] = await Promise.all([realpath(resolve(opts.runDir)).catch(() => null), lstat(file ?? '').catch(() => null), realpath(file ?? '').catch(() => null)])
  const physical = runRoot && actual ? relative(runRoot, actual) : null
  if (!isAbsolute(file ?? '') || normalize(file) !== file || parse(file).root === file || !entry?.isFile() || entry.isSymbolicLink()
      || !physical || physical === '..' || physical.startsWith(`..${sep}`)) throw fail('EXPLORATION_PARENT_DECISION_FILE_INVALID', 'confined absolute regular decision file is required')
  return JSON.parse(await readFile(file, 'utf8'))
}
export async function submitExplorationDecisionCli(opts) {
  const result = await submitExplorationDecision({ runDir: opts.runDir, decision: await readDecisionFile(opts) })
  console.log(JSON.stringify(result)); return result
}
