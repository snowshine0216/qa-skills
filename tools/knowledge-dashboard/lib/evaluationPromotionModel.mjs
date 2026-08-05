import { createHash } from 'node:crypto'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { EvaluationError } from './evaluationErrors.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SHA256 = /^sha256:[a-f0-9]{64}$/
const TERMINAL_DECISIONS = Object.freeze(['changes-requested', 'rejected', 'approved'])

const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)

const invalid = (message, details = {}) => {
  throw new EvaluationError('INVALID_EVALUATION_INPUT', message, { statusCode: 400, details })
}

const requiredText = (value, field) => {
  if (typeof value !== 'string' || !value.trim()) invalid(`Evaluation promotion requires ${field}`, { field })
  return value.trim()
}

const assertKeys = (body, allowed, required) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('Evaluation promotion body must be an object')
  const unexpected = Object.keys(body).find(key => !allowed.includes(key))
  const missing = required.find(key => !Object.hasOwn(body, key))
  if (unexpected || missing) invalid(
    unexpected ? `Unknown evaluation promotion field: ${unexpected}` : `Evaluation promotion requires ${missing}`,
    { field: unexpected ?? missing },
  )
}

const normalizeRequestId = value => {
  const requestId = requiredText(value, 'request_id').toLowerCase()
  if (!UUID.test(requestId)) invalid('Evaluation promotion request_id must be a valid UUID', { field: 'request_id' })
  return requestId
}

export const normalizePromotionRequest = body => {
  assertKeys(body, ['request_id', 'actor'], ['request_id', 'actor'])
  return Object.freeze({ request_id: normalizeRequestId(body.request_id), actor: requiredText(body.actor, 'actor') })
}

export const normalizePromotionDecision = body => {
  assertKeys(
    body,
    ['request_id', 'decision', 'reviewer', 'reason', 'expected_promotion_digest'],
    ['request_id', 'decision', 'reviewer', 'expected_promotion_digest'],
  )
  const decision = requiredText(body.decision, 'decision')
  if (!TERMINAL_DECISIONS.includes(decision)) invalid('Evaluation promotion decision is unsupported', { field: 'decision' })
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (decision !== 'approved' && !reason) {
    invalid('Evaluation promotion decision requires reason', { field: 'reason', decision })
  }
  const expectedDigest = requiredText(body.expected_promotion_digest, 'expected_promotion_digest')
  if (!SHA256.test(expectedDigest)) {
    invalid('Evaluation promotion expected_promotion_digest must be a SHA-256 digest', {
      field: 'expected_promotion_digest',
    })
  }
  return Object.freeze({
    request_id: normalizeRequestId(body.request_id),
    decision,
    reviewer: requiredText(body.reviewer, 'reviewer'),
    reason: reason || null,
    expected_promotion_digest: expectedDigest,
  })
}

export const promotionDigest = packet => `sha256:${createHash('sha256').update(stable(packet)).digest('hex')}`
export const decisionDigest = decision => `sha256:${createHash('sha256').update(stable(decision)).digest('hex')}`

export const createPromotionPacket = ({ promotionId, request, draft, replays, governed, createdAt }) => {
  const latest = replays.toSorted((left, right) => `${left.ended_at ?? ''}\u0000${left.run_id}`
    .localeCompare(`${right.ended_at ?? ''}\u0000${right.run_id}`)).at(-1)
  const packet = Object.freeze({
    schema_version: 1,
    promotion_id: promotionId,
    request_id: request.request_id,
    draft_id: draft.draft_id,
    case_id: draft.case_id,
    definition_digest: draft.definition_digest,
    ...(draft.base_case_id ? {
      base_case_id: draft.base_case_id,
      base_case_digest: draft.base_case_digest,
    } : {}),
    target_suite: draft.target_suite,
    replay_ids: Object.freeze(replays.map(item => item.run_id).toSorted()),
    latest_replay: Object.freeze({
      run_id: latest.run_id,
      passed: latest.passed,
      result_digest: latest.result_digest,
      ended_at: latest.ended_at,
    }),
    definition_delta: Object.freeze({
      kind: draft.kind,
      current: governed?.definition ?? null,
      proposed: draft.definition,
    }),
    actor: request.actor,
    created_at: createdAt,
  })
  return Object.freeze({ ...packet, promotion_digest: promotionDigest(packet) })
}

export const projectPromotion = (packet, decision = null) => Object.freeze({
  ...packet,
  status: decision?.decision ?? 'proposed',
  application_state: decision?.decision === 'approved' ? 'pending-apply' : 'not-enabled',
  ...(decision ? { decision } : {}),
})

export const createPromotionDecision = ({ packet, request, decidedAt }) => {
  const decision = Object.freeze({
    schema_version: 1,
    promotion_id: packet.promotion_id,
    promotion_digest: packet.promotion_digest,
    request_id: request.request_id,
    decision: request.decision,
    reviewer: request.reviewer,
    reason: request.reason,
    decided_at: decidedAt,
    application_state: request.decision === 'approved' ? 'pending-apply' : 'not-enabled',
  })
  return Object.freeze({ ...decision, decision_digest: decisionDigest(decision) })
}

export const promotionActivity = packet => Object.freeze({
  event_id: `journey:evaluation-promotion:${packet.promotion_id}:proposed`,
  type: 'evaluation.promotion.proposed',
  actor: packet.actor,
  summary: `Proposed evaluation promotion ${packet.promotion_id}`,
  artifact_id: packet.promotion_id,
  artifact_digest: packet.promotion_digest,
  evidence_refs: [packet.draft_id, ...packet.replay_ids],
  application_state: 'not-enabled',
  status: 'proposed',
})

export const decisionActivity = decision => Object.freeze({
  event_id: `journey:evaluation-promotion:${decision.promotion_id}:decision`,
  type: 'evaluation.promotion.decided',
  actor: decision.reviewer,
  summary: `Evaluation promotion ${decision.promotion_id} ${decision.decision}`,
  artifact_id: decision.promotion_id,
  artifact_digest: decision.promotion_digest,
  evidence_refs: [decision.promotion_id, decision.decision_digest],
  application_state: decision.application_state,
  reason: decision.reason,
  status: decision.decision,
})

const persistedInvalid = message => { throw new Error(`Persisted evaluation promotion is invalid: ${message}`) }

export const validatePromotionPacket = packet => {
  if (!packet || typeof packet !== 'object' || Array.isArray(packet)) persistedInvalid('packet must be an object')
  const { promotion_digest: storedDigest, ...payload } = packet
  if (!SHA256.test(storedDigest ?? '') || promotionDigest(payload) !== storedDigest) {
    persistedInvalid('promotion digest does not match packet')
  }
  if (packet.schema_version !== 1) persistedInvalid('schema_version must equal 1')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/.test(packet.promotion_id ?? '')) persistedInvalid('promotion_id is invalid')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/.test(packet.draft_id ?? '')) persistedInvalid('draft_id is invalid')
  if (!['phase0', 'phase45'].includes(packet.target_suite)) persistedInvalid('target_suite is unsupported')
  if (!packet.definition_delta?.proposed || packet.definition_delta.proposed.case_id !== packet.case_id) {
    persistedInvalid('proposed definition identity does not match case_id')
  }
  if (definitionDigest(packet.definition_delta.proposed) !== packet.definition_digest) {
    persistedInvalid('definition digest does not match proposed definition')
  }
  if (!Array.isArray(packet.replay_ids) || !packet.replay_ids.length
    || !packet.replay_ids.includes(packet.latest_replay?.run_id)) {
    persistedInvalid('replay evidence is incomplete')
  }
  return packet
}

export const validatePromotionDecision = (decision, packet) => {
  if (!decision) return null
  if (typeof decision !== 'object' || Array.isArray(decision)) persistedInvalid('decision must be an object')
  const { decision_digest: storedDigest, ...payload } = decision
  if (!SHA256.test(storedDigest ?? '') || decisionDigest(payload) !== storedDigest) {
    persistedInvalid('decision digest does not match effect')
  }
  if (decision.schema_version !== 1
    || decision.promotion_id !== packet.promotion_id
    || decision.promotion_digest !== packet.promotion_digest
    || !TERMINAL_DECISIONS.includes(decision.decision)) {
    persistedInvalid('decision does not bind to its promotion')
  }
  return decision
}
