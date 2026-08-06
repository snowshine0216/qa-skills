import { createHash } from 'node:crypto'
import { stableStringify } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/suite.mjs'
import { EvaluationError } from './evaluationErrors.mjs'
import { createPromotionDigest } from './evaluationPromotionSchemas.mjs'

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

export const promotionSemanticProjection = packet => Object.freeze({
  draft_id: packet.draft_id,
  definition_digest: packet.definition_digest,
  ...(packet.base_case_id ? {
    base_case_id: packet.base_case_id,
    base_case_digest: packet.base_case_digest,
  } : {}),
  target_suite: packet.target_suite,
  replay_ids: Object.freeze([...(packet.replay_ids ?? [])]),
  latest_replay: packet.latest_replay,
  definition_delta: packet.definition_delta,
})

export const promotionDigest = packet => `sha256:${createHash('sha256')
  .update(stableStringify(promotionSemanticProjection(packet))).digest('hex')}`
export const decisionDigest = decision => `sha256:${createHash('sha256').update(stable(decision)).digest('hex')}`

const replaySnapshot = replay => Object.freeze({
  run_id: replay.run_id,
  request_id: replay.request_id,
  definition_origin: replay.definition_origin,
  case_id: replay.case_id,
  draft_id: replay.draft_id,
  suite: replay.suite,
  definition_digest: replay.definition_digest,
  base_case_id: replay.base_case_id ?? null,
  base_case_digest: replay.base_case_digest ?? null,
  retry_of: replay.retry_of ?? null,
  status: replay.status,
  passed: replay.passed,
  result_digest: replay.result_digest,
  case_count: replay.case_count,
  mutation_count: replay.mutation_count,
  network_attempts: replay.network_attempts,
  ended_at: replay.ended_at,
})

export const createPromotionPacket = ({ promotionId, request, draft, replays, governed, createdAt }) => {
  const latest = replays.toSorted((left, right) => `${left.ended_at ?? ''}\u0000${left.run_id}`
    .localeCompare(`${right.ended_at ?? ''}\u0000${right.run_id}`)).at(-1)
  const packet = Object.freeze({
    schema_version: 2,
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
    latest_replay: replaySnapshot(latest),
    definition_delta: Object.freeze({
      kind: draft.kind,
      current: governed?.definition ?? null,
      proposed: draft.definition,
    }),
    actor: request.actor,
    created_at: createdAt,
  })
  return Object.freeze({ ...packet, promotion_digest: createPromotionDigest(packet) })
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
