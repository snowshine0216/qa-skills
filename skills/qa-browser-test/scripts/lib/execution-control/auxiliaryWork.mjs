import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readCommittedExecutionPolicy, validatePolicyAuthority } from './policyRepository.mjs'
import { readActionBudget } from '../exploration/actionBudget.mjs'
import { auxiliaryIdentity, auxiliaryProposalDigest,
  auxiliaryProposalEnvelope } from './auxiliaryIdentity.mjs'

const SUBTYPES = new Set(['readiness', 'diagnosis', 'reprobe'])
const SHA = /^[a-f0-9]{64}$/
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

function validReprobeBinding(body) {
  return typeof body?.blocker_id === 'string' && body.blocker_id.length > 0
    && typeof body?.request_id === 'string' && body.request_id.length > 0
}

const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const exactCoordinates = (event, source) => event?.reset_epoch === source.reset_epoch
  && same(event?.scope, source.scope)
const resolutionFor = (events, source, requestId, coordinatePolicy) => [...events].reverse()
  .find((event) => event.type === 'blocker_resolved' && event.successful === true
    && event.blocker_id === source.blocker_id
    && (requestId === undefined || event.request_id === requestId)
    && (coordinatePolicy === 'blocker-id' || exactCoordinates(event, source))) ?? null

export function latestBlockerRequestResolution(events, source, { legacyPolicy = 'request-required' } = {}) {
  const request = [...events].reverse().find((event) => (
    event.type === 'blocker_resolution_requested' && event.blocker_id === source.blocker_id
  )) ?? null
  if (request) {
    const resolution = exactCoordinates(request, source)
      ? resolutionFor(events, source, request.request_id, 'strict') : null
    return { request, resolution, successful: resolution !== null }
  }
  const coordinatePolicy = legacyPolicy === 'strict' ? 'strict'
    : legacyPolicy === 'blocker-id' ? 'blocker-id' : null
  const resolution = coordinatePolicy
    ? resolutionFor(events, source, undefined, coordinatePolicy) : null
  return { request: null, resolution, successful: resolution !== null }
}

export function reprobeRequestAuthority(manifest, events) {
  if (manifest.subtype !== 'reprobe') return null
  if (manifest.body?.blocker_id === undefined && manifest.body?.request_id === undefined) return null
  if (!validReprobeBinding(manifest.body)) {
    throw fail('AUXILIARY_REPROBE_REQUEST_INVALID', 'passed reprobe lacks a frozen request binding')
  }
  const request = events.find((event) => event.type === 'blocker_resolution_requested'
    && event.request_id === manifest.body.request_id)
  const exact = request?.blocker_id === manifest.body.blocker_id
    && request.reset_epoch === manifest.reset_epoch
    && canonicalLeanJson(request.scope) === canonicalLeanJson(manifest.scope)
  if (!exact) {
    throw fail('AUXILIARY_REPROBE_REQUEST_INVALID', 'frozen request does not match controller authority')
  }
  const current = latestBlockerRequestResolution(events, { blocker_id: manifest.body.blocker_id,
    scope: manifest.scope, reset_epoch: manifest.reset_epoch })
  return { request, superseded: current.request?.request_id !== request.request_id }
}

export function validateAuxiliaryWork(input, { allowExploration = false } = {}) {
  if (input?.schema_version !== 'qbt-auxiliary/v1') {
    throw fail('AUXILIARY_SCHEMA_INVALID', 'expected qbt-auxiliary/v1')
  }
  if (!SUBTYPES.has(input.subtype) && !(allowExploration && input.subtype === 'exploration')) {
    throw fail('AUXILIARY_SUBTYPE_UNSUPPORTED', `unsupported subtype ${input.subtype}`)
  }
  if (!input.run_id || !input.scope || !input.reset_epoch || !SHA.test(input.proposal_digest ?? '')
      || !Array.isArray(input.parent_planned_ids) || !input.body?.oracle
      || input.budgets?.max_active_seconds !== 300 || input.budgets?.max_attempts !== 2) {
    throw fail('AUXILIARY_SCHEMA_INVALID', 'frozen identity, body, and fixed budgets are required')
  }
  const hasReprobeBinding = input.body?.blocker_id !== undefined || input.body?.request_id !== undefined
  if (input.subtype === 'reprobe' && hasReprobeBinding && !validReprobeBinding(input.body)) {
    throw fail('AUXILIARY_SCHEMA_INVALID', 'reprobe request binding must contain non-empty blocker and request IDs')
  }
  if (input.proposal_digest !== auxiliaryProposalDigest(input)) {
    throw fail('AUXILIARY_PROPOSAL_DIGEST_INVALID', 'proposal digest does not bind the complete envelope')
  }
  const auxId = auxiliaryIdentity(input)
  if (input.aux_id !== undefined && input.aux_id !== auxId) {
    throw fail('AUXILIARY_IDENTITY_INVALID', 'provided aux_id does not match frozen identity')
  }
  const suppliedFingerprint = input.source_fingerprint
  const frozen = { ...structuredClone(auxiliaryProposalEnvelope(input)),
    proposal_digest: input.proposal_digest, aux_id: auxId }
  const sourceFingerprint = sha256Bytes(canonicalLeanJson(frozen))
  if (suppliedFingerprint !== undefined && suppliedFingerprint !== sourceFingerprint) {
    throw fail('AUXILIARY_SOURCE_FINGERPRINT_INVALID', 'source fingerprint differs from frozen authority')
  }
  return Object.freeze({ ...frozen, source_fingerprint: sourceFingerprint })
}

export const validateExplorationAuxiliaryWork = (input) => validateAuxiliaryWork(
  input, { allowExploration: true },
)

export async function assertPublishedExplorationAuxiliary(runDir, input) {
  const auxiliary = validateExplorationAuxiliaryWork(input)
  const [committed, pointer, charter, budget] = await Promise.all([
    readCommittedExecutionPolicy(runDir),
    readJson(join(runDir, 'exploration', 'commits', `${auxiliary.aux_id}.json`), null),
    readJson(join(runDir, 'exploration', 'charters', `${auxiliary.aux_id}.json`), null),
    readActionBudget(runDir, auxiliary.aux_id, 1).catch(() => null),
  ])
  const policyDigest = committed?.pointer?.policy_digest
  const body = auxiliary.body
  const valid = committed?.pointer?.status === 'committed'
    && committed.policy.mode === 'enforce' && committed.policy.budgets?.exploration === 1
    && committed.policy.run_id === auxiliary.run_id
    && committed.policy.plan_digest === body.base_plan_digest
    && committed.policy.manifest_digest === body.base_manifest_digest
    && pointer?.schema_version === 'qbt-exploration-commit/v1'
    && pointer.aux_id === auxiliary.aux_id && pointer.proposal_digest === auxiliary.proposal_digest
    && pointer.base_policy_digest === policyDigest
    && pointer.charter_digest === sha256Bytes(canonicalLeanJson(charter))
    && pointer.auxiliary_digest === sha256Bytes(canonicalLeanJson(auxiliary))
    && pointer.reservation_identity?.aux_id === auxiliary.aux_id
    && pointer.reservation_identity?.generation === 1
    && pointer.reservation_identity?.reservation_digest === budget?.reservation_digest
    && budget?.status === 'reserved' && ['unbound', 'bound'].includes(budget.browser_binding_state)
    && (budget.browser_binding_state === 'bound' || budget.browser_authority === null)
    && charter?.charter_id === auxiliary.aux_id
    && charter.proposal_digest === auxiliary.proposal_digest
  if (!valid) throw fail('EXPLORATION_PUBLICATION_AUTHORITY_INVALID', 'pointer or reservation differs')
  await validatePolicyAuthority(runDir, committed, auxiliary.run_id, false)
  return { auxiliary, charter, pointer, budget, generation: 1 }
}

export async function assertLifecycleExplorationAuxiliary(runDir, input, generation) {
  try { return await assertPublishedExplorationAuxiliary(runDir, input) } catch { /* settled replay */ }
  const auxiliary = validateExplorationAuxiliaryWork(input)
  try {
    const [committed, pointer, charter, budget, result, receipt, admission, terminal] = await Promise.all([
      readCommittedExecutionPolicy(runDir),
      readJson(join(runDir, 'exploration', 'commits', `${auxiliary.aux_id}.json`), null),
      readJson(join(runDir, 'exploration', 'charters', `${auxiliary.aux_id}.json`), null),
      readActionBudget(runDir, auxiliary.aux_id, generation),
      readJson(join(runDir, 'auxiliary', auxiliary.aux_id, 'result.json'), null),
      readJson(join(runDir, 'auxiliary', auxiliary.aux_id, 'attempts', String(generation),
        'terminal_actor_receipt.json'), null),
      import('../exploration/admissionAuthority.mjs'), import('./auxiliaryUsage.mjs'),
    ])
    const exactCommit = await admission.exactExplorationCommitAuthority({ runDir,
      auxId: auxiliary.aux_id, generation: String(generation), manifest: auxiliary,
      policyDigest: committed?.pointer?.policy_digest, policy: committed?.policy, receipt })
    const cancellation = await terminal.readExplorationCancellationAuthority(runDir, result)
    const terminalOutcome = ['passed', 'failed', 'blocked', 'inconclusive',
      'budget_exhausted', 'cancelled'].includes(result?.outcome)
    const resultExact = result?.schema_version === 'qbt-auxiliary-result/v1'
      && result.run_id === auxiliary.run_id && result.aux_id === auxiliary.aux_id
      && result.generation === generation && result.proposal_digest === auxiliary.proposal_digest
      && result.source_fingerprint === auxiliary.source_fingerprint
      && canonicalLeanJson(result.scope) === canonicalLeanJson(auxiliary.scope)
      && result.reset_epoch === auxiliary.reset_epoch && terminalOutcome
      && receipt?.schema_version === 'qbt-auxiliary-terminal-receipt/v1'
      && receipt.aux_id === auxiliary.aux_id && receipt.generation === generation
      && receipt.outcome === result.outcome && receipt.finished_at === result.finished_at
      && receipt.canonical_result_sha256 === sha256Bytes(canonicalLeanJson(result))
    if (!exactCommit || !resultExact || budget.status !== 'settled'
        || (result.outcome === 'cancelled' && !cancellation)) throw new Error()
    await terminal.validateExplorationTerminalResult(runDir, auxiliary, result)
    await terminal.assertExistingTerminalPublications(runDir, result, receipt)
    await validatePolicyAuthority(runDir, committed, auxiliary.run_id, false)
    return { auxiliary, charter, pointer, budget, generation }
  } catch {
    throw fail('EXPLORATION_PUBLICATION_AUTHORITY_INVALID', 'settled terminal authority differs')
  }
}

export const auxiliaryAttemptPath = (runDir, auxId, generation) => (
  `${runDir}/auxiliary/${auxId}/attempts/${generation}/result.json`
)
