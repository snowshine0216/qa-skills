import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { auxiliaryIdentity, auxiliaryProposalDigest, auxiliaryProposalEnvelope } from '../execution-control/auxiliaryIdentity.mjs'
export function deriveDurationMs(record) {
  const start = Date.parse(record?.started_at ?? ''), end = Date.parse(record?.completed_at ?? '')
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return end - start }
const ISO_PARTS = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/
export function strictIsoTimestampMs(value) {
  if (typeof value !== 'string') return null
  const match = value.match(ISO_PARTS); if (!match) return null
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number)
  const offsetHour = Number(match[8] ?? 0), offsetMinute = Number(match[9] ?? 0)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  const valid = month >= 1 && month <= 12 && day >= 1 && day <= monthDays[month - 1]
    && hour <= 23 && minute <= 59 && second <= 59 && offsetHour <= 14
    && offsetMinute <= 59 && (offsetHour !== 14 || offsetMinute === 0)
  const parsed = valid ? Date.parse(value) : NaN; return Number.isFinite(parsed) ? parsed : null }
const exactKeys = (value, keys) => Object.keys(value ?? {}).sort().join('|') === [...keys].sort().join('|')
export function legacyReservationPointerValid({ pointer, charter, auxiliary, state, authority }) {
  const identity = pointer?.reservation_identity
  const proposalDigest = auxiliaryProposalDigest(auxiliary)
  const auxId = auxiliaryIdentity({ ...auxiliary, proposal_digest: proposalDigest })
  const frozen = { ...auxiliaryProposalEnvelope(auxiliary), proposal_digest: proposalDigest, aux_id: auxId }
  const sourceFingerprint = sha256Bytes(canonicalLeanJson(frozen))
  return exactKeys(pointer, ['schema_version', 'aux_id', 'proposal_digest',
    'base_policy_digest', 'charter_digest', 'auxiliary_digest', 'reservation_identity'])
    && exactKeys(identity, ['aux_id', 'generation', 'reservation_digest'])
    && pointer.schema_version === 'qbt-exploration-commit/v1' && pointer.aux_id === state.aux_id
    && pointer.base_policy_digest === authority.policyDigest
    && /^[a-f0-9]{64}$/.test(pointer.proposal_digest ?? '')
    && identity.aux_id === state.aux_id && identity.generation === state.generation
    && identity.reservation_digest === state.reservation_digest
    && pointer.charter_digest === sha256Bytes(canonicalLeanJson(charter))
    && pointer.auxiliary_digest === sha256Bytes(canonicalLeanJson(auxiliary))
    && charter.schema_version === 'qbt-exploration/v1' && charter.charter_id === state.aux_id
    && charter.generation === state.generation && charter.proposal_digest === pointer.proposal_digest
    && charter.base_plan_digest === authority.planDigest
    && charter.base_manifest_digest === authority.manifestDigest
    && auxiliary.schema_version === 'qbt-auxiliary/v1' && auxiliary.subtype === 'exploration'
    && auxiliary.aux_id === state.aux_id && auxiliary.run_id === authority.runId
    && auxiliary.proposal_digest === pointer.proposal_digest
    && auxiliary.proposal_digest === proposalDigest && auxiliary.aux_id === auxId
    && auxiliary.source_fingerprint === sourceFingerprint
    && charter.source_fingerprint === sourceFingerprint
    && auxiliary.body?.base_plan_digest === authority.planDigest
    && auxiliary.body?.base_manifest_digest === authority.manifestDigest
    && strictIsoTimestampMs(state.deadline) !== null }
const metaTimingSource = (meta) => typeof meta?.timing_source === 'string'
  && meta.timing_source.trim() ? meta.timing_source.trim() : 'legacy_meta_span'
export function resolveUsageTiming(result, meta = {}) {
  const executorDuration = deriveDurationMs(result)
  const fallbackDuration = deriveDurationMs(meta)
  if (executorDuration !== null) return { duration_ms: executorDuration, timing_source: 'executor_span' }
  if (fallbackDuration !== null) return { duration_ms: fallbackDuration, timing_source: metaTimingSource(meta) }
  return { duration_ms: 0, timing_source: 'unavailable' } }
const seconds = (value) => Number.isFinite(value) && value >= 0 ? value : 0
export function measuredPlannedActiveSeconds(records) {
  return (records ?? []).filter((record) => (
    ['object', 'scenario'].includes(record?.kind) && record.completed === true
      && record.timing_source === 'executor_span'
      && Number.isFinite(record.duration_ms) && record.duration_ms >= 0))
    .reduce((total, record) => total + record.duration_ms / 1000, 0) }
export const explorationAllowanceSeconds = (plannedActiveSeconds) => Math.min(3_600,
  Math.max(600, Math.floor(0.20 * seconds(plannedActiveSeconds))))
export function planExplorationReservation({ plannedActiveSeconds, spentSeconds = 0,
  outstandingReservedSeconds = 0, overallRemainingSeconds = null }) {
  const allowanceSeconds = explorationAllowanceSeconds(plannedActiveSeconds)
  const cumulative = Math.max(0,
    allowanceSeconds - seconds(spentSeconds) - seconds(outstandingReservedSeconds))
  const overall = overallRemainingSeconds === null ? Infinity : Math.max(0, seconds(overallRemainingSeconds))
  const reservedSeconds = Math.floor(Math.min(300, cumulative, overall))
  return reservedSeconds < 30
    ? Object.freeze({ admitted: false, reason: 'below_minimum_reservation',
      allowanceSeconds, availableSeconds: reservedSeconds })
    : Object.freeze({ admitted: true, allowanceSeconds, reservedSeconds, permits: 12 }) }
const legacyReservationProjection = (state) => ({
  schema_version: state.schema_version, aux_id: state.aux_id, generation: state.generation,
  planned_active_seconds: state.planned_active_seconds, allowance_seconds: state.allowance_seconds,
  reserved_seconds: state.reserved_seconds, reserved_at: state.reserved_at,
  deadline: state.deadline, permits_total: state.permits_total,
})
const reservationProjection = (state) => state.authority_version === 2 ? ({
  ...legacyReservationProjection(state), authority_version: 2,
  planned_source_digest: state.planned_source_digest,
  planned_receipt_refs: state.planned_receipt_refs,
  overall_deadline: state.overall_deadline,
  deadline_sources: state.deadline_sources,
  measurement_at: state.measurement_at,
}) : legacyReservationProjection(state)
export const actionBudgetReservationDigest = (state) => sha256Bytes(canonicalLeanJson(
  reservationProjection(state)))
function validSettledTuple(permit) {
  const noTermination = permit.termination_request_state === 'not_required'
    && permit.termination_request_digest === null
  if (permit.invocation_outcome === 'succeeded') return permit.exit_status === 0
    && permit.signal === null && permit.error_code === null && noTermination
  if (permit.invocation_outcome === 'nonzero_exit') return ((Number.isInteger(permit.exit_status)
    && permit.exit_status !== 0 && permit.signal === null) || (permit.exit_status === null
      && /^SIG[A-Z0-9]+$/.test(permit.signal ?? ''))) && permit.error_code === null && noTermination
  if (permit.invocation_outcome === 'spawn_failed') return permit.exit_status === null
    && permit.signal === null && typeof permit.error_code === 'string' && noTermination
  if (permit.invocation_outcome === 'timed_out') return permit.exit_status === null
    && (permit.error_code === 'ETIMEDOUT' || permit.signal === 'SIGTERM')
    && ['pending', 'requested', 'request_failed'].includes(permit.termination_request_state)
  return permit.invocation_outcome === 'refused' && permit.refused === true
    && permit.exit_status === null && permit.signal === null && permit.error_code === null
    && (noTermination || permit.refusal_reason === 'confirmed_termination'
      && permit.termination_request_state === 'requested')
}
function validPermit(permit, index) {
  const base = permit?.sequence === index + 1 && Number.isFinite(Date.parse(permit.consumed_at))
    && Number.isFinite(permit.timeout_seconds) && permit.timeout_seconds > 0
    && permit.timeout_seconds <= 30
  if (!base || permit.route_claim_digest === undefined) return base
  const digests = ['route_claim_digest', 'checkpoint_digest', 'ack_digest', 'authority_digest'].every(
    (key) => /^[a-f0-9]{64}$/.test(permit[key] ?? ''))
  const authority = Number.isInteger(permit.checkpoint_sequence) && permit.checkpoint_sequence >= 1
    && Number.isInteger(permit.receipt_event_cursor) && Number.isInteger(permit.response_sequence)
    && typeof permit.response_id === 'string' && ['continue', 'await', 'stop_safe'].includes(permit.response_decision)
    && Number.isInteger(permit.response_evidence_cursor) && permit.response_evidence_cursor >= permit.receipt_event_cursor
  const outcomes = [null, 'succeeded', 'nonzero_exit', 'spawn_failed', 'timed_out', 'refused']
  const terminations = [null, 'not_required', 'pending', 'requested', 'request_failed']
  if (!digests || !authority || !outcomes.includes(permit.invocation_outcome)
      || !terminations.includes(permit.termination_request_state)) return false
  const { permit_outcome_digest: digest, ...body } = permit
  const digestExact = digest === sha256Bytes(canonicalLeanJson(body))
  if (permit.invocation_outcome === null) return permit.completed_at === undefined
    && (permit.termination_request_state === null
      ? digest === undefined
      : ['pending', 'requested', 'request_failed'].includes(permit.termination_request_state)
        && digestExact && permit.exit_status === null && permit.signal === null
        && permit.error_code === null && (permit.termination_request_state === 'requested'
          ? /^[a-f0-9]{64}$/.test(permit.termination_request_digest ?? '')
          : permit.termination_request_digest === null))
  return Number.isFinite(Date.parse(permit.completed_at)) && digest === sha256Bytes(canonicalLeanJson(body))
    && validSettledTuple(permit)
    && (permit.termination_request_state === 'requested'
      ? /^[a-f0-9]{64}$/.test(permit.termination_request_digest ?? '')
      : permit.termination_request_digest === null)
}
const DEADLINE_KEYS = ['run.budget_deadline', 'run.deadline', 'task.budget_deadline', 'task.deadline']
const digestOrNull = (value) => value === null || /^[a-f0-9]{64}$/.test(value ?? '')
function deadlineAuthorityValid(state, deadline) {
  const sources = state?.deadline_sources, normalized = sources?.normalized
  if (!sources || !normalized || !digestOrNull(sources.run_sha256)
      || !digestOrNull(sources.task_sha256)
      || Object.keys(normalized).sort().join('|') !== [...DEADLINE_KEYS].sort().join('|')) return false
  const configured = DEADLINE_KEYS.flatMap((source) => {
    const value = normalized[source]
    return value === null ? [] : strictIsoTimestampMs(value) !== null ? [{ source, value }] : [null]
  })
  if (configured.includes(null)) return false
  configured.sort((left, right) => strictIsoTimestampMs(left.value) - strictIsoTimestampMs(right.value)
    || left.source.localeCompare(right.source))
  const expected = configured[0] ?? null
  return canonicalLeanJson(expected) === canonicalLeanJson(state.overall_deadline)
    && (expected === null || deadline <= strictIsoTimestampMs(expected.value)) }
export function validateActionBudgetState(state) {
  const reservedAt = Date.parse(state?.reserved_at), deadline = Date.parse(state?.deadline)
  const permitsValid = state?.permits?.every(validPermit)
  const settlementValid = !['settled', 'voided'].includes(state?.status) || (
    Number.isFinite(state.spent_seconds) && state.spent_seconds >= 0
      && Number.isFinite(state.refunded_seconds) && state.refunded_seconds >= 0
      && state.spent_seconds + state.refunded_seconds === state.reserved_seconds
      && (state.status === 'voided' || /^[a-f0-9]{64}$/.test(state.terminal_receipt_sha256 ?? '')))
  const bindingValid = state?.browser_binding_state === 'unbound'
    ? state.browser_authority === null
    : state?.browser_binding_state === 'bound' && state.browser_authority
  const { proof_digest: proofDigest, ...proofBody } = state?.void_receipt ?? {}
  const voidValid = state?.status !== 'voided' || (state.void_receipt?.no_pointer === true
    && state.void_receipt.no_booking === true && state.void_receipt.no_actor_or_start === true
    && state.void_receipt.no_lease === true
    && proofDigest === sha256Bytes(canonicalLeanJson(proofBody)))
  const refs = state?.planned_receipt_refs
  const refKeys = Array.isArray(refs)
    ? refs.map((ref) => `${ref?.kind}:${ref?.unit_id}:${ref?.generation}`) : []
  const v2AuthorityValid = state?.authority_version !== 2 || (
    /^[a-f0-9]{64}$/.test(state.planned_source_digest ?? '') && Array.isArray(refs)
      && refs.every((ref) => ['scenario', 'object'].includes(ref?.kind)
        && typeof ref.unit_id === 'string' && Number.isInteger(ref.generation)
        && ref.generation >= 1 && /^[a-f0-9]{64}$/.test(ref.receipt_digest ?? ''))
      && refKeys.every((key, index) => index === 0 || refKeys[index - 1].localeCompare(key) < 0)
      && state.measurement_at === state.reserved_at
      && deadlineAuthorityValid(state, deadline)
)
  const authorityVersionValid = state?.authority_version === undefined || state.authority_version === 2
  const valid = state?.schema_version === 'qbt-exploration-action-budget/v1'
    && typeof state.aux_id === 'string' && Number.isInteger(state.generation) && state.generation >= 1
    && ['reserved', 'settled', 'voided'].includes(state.status)
    && Number.isFinite(state.reserved_seconds) && state.reserved_seconds >= 30
    && state.reserved_seconds <= 300 && state.permits_total === 12
    && Array.isArray(state.permits) && state.permits.length <= 12 && permitsValid
    && Number.isFinite(reservedAt) && deadline - reservedAt === state.reserved_seconds * 1000
    && bindingValid && settlementValid && voidValid && authorityVersionValid && v2AuthorityValid
    && state.reservation_digest === actionBudgetReservationDigest(state)
  if (!valid) { const error = new Error('ACTION_BUDGET_STATE_INVALID: durable reservation is malformed')
    error.code = 'ACTION_BUDGET_STATE_INVALID'; throw error }
  return state }
