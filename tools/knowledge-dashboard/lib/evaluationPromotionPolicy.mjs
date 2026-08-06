import { createHash } from 'node:crypto'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { EvaluationError } from './evaluationErrors.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/.test(value)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const persistedRequestInvalid = field => { throw new Error(`Persisted evaluation promotion request is invalid: ${field}`) }

export const promotionPersistenceError = error => error instanceof EvaluationError
  ? error
  : new EvaluationError('EVALUATION_PERSISTENCE_FAILED', 'Unable to persist evaluation promotion', {
      details: { reason: error instanceof Error ? error.message : String(error) },
    })

export const matchingPromotionReplays = (jobs, draft) => jobs.filter(job =>
  job.status === 'completed'
  && job.definition_origin === 'draft'
  && job.draft_id === draft.draft_id
  && job.suite === draft.target_suite
  && job.definition_digest === draft.definition_digest)

export const replayRequired = draft => new EvaluationError(
  'DRAFT_REPLAY_REQUIRED', `Evaluation draft "${draft.draft_id}" requires a completed replay`, {
    statusCode: 409,
    details: {
      draft_id: draft.draft_id, suite: draft.target_suite,
      definition_digest: draft.definition_digest,
    },
  },
)

export const staleDraft = (draft, currentDigest) => new EvaluationError(
  'DRAFT_DIGEST_STALE', `Evaluation draft "${draft.draft_id}" digest is stale`, {
    statusCode: 409,
    details: {
      draft_id: draft.draft_id, expected_digest: draft.definition_digest,
      current_digest: currentDigest,
    },
  },
)

export const assertDraftDigest = draft => {
  const currentDigest = definitionDigest(draft.definition)
  if (draft.schema_version !== 2 || currentDigest !== draft.definition_digest) throw staleDraft(draft, currentDigest)
}

const assertLatestDraft = draft => {
  if (draft.is_latest === true) return
  throw new EvaluationError('DRAFT_SUPERSESSION_STALE', `Evaluation draft "${draft.draft_id}" is not the latest revision`, {
    statusCode: 409, details: { draft_id: draft.draft_id },
  })
}

export const assertDraftMatchesPacket = (draft, packet) => {
  assertDraftDigest(draft)
  assertLatestDraft(draft)
  if (draft.definition_digest !== packet.definition_digest
    || draft.target_suite !== packet.target_suite || draft.case_id !== packet.case_id) {
    throw staleDraft({ ...draft, definition_digest: packet.definition_digest }, draft.definition_digest)
  }
}

export const assertDraftBinding = (draft, expected) => {
  assertDraftDigest(draft)
  assertLatestDraft(draft)
  if (draft.definition_digest !== expected.definition_digest
    || draft.target_suite !== expected.target_suite || draft.case_id !== expected.case_id) {
    throw staleDraft({ ...draft, definition_digest: expected.definition_digest }, draft.definition_digest)
  }
}

export const currentGoverned = async (catalog, draft) => {
  const cases = (await catalog.list()).cases
  if (draft.kind === 'new') {
    if (cases.some(item => item.case_id === draft.case_id)) {
      throw new EvaluationError('NEW_CASE_ID_COLLISION', `Evaluation case ID "${draft.case_id}" already exists`, {
        statusCode: 409, details: { case_id: draft.case_id },
      })
    }
    return null
  }
  const governed = cases.find(item => item.case_id === draft.base_case_id && item.suite === draft.target_suite) ?? null
  if (governed?.definition_digest !== draft.base_case_digest) {
    throw new EvaluationError('GOVERNED_BASE_STALE', `Governed evaluation case "${draft.base_case_id}" has changed`, {
      statusCode: 409,
      details: {
        case_id: draft.base_case_id, expected_digest: draft.base_case_digest,
        current_digest: governed?.definition_digest ?? null,
      },
    })
  }
  return governed
}

export const definitionClaimName = draft => `evaluation-promotion-${hash(`${draft.target_suite}\u0000${draft.definition_digest}`)}`
export const requestClaimName = requestId => `evaluation-promotion-request-${hash(requestId)}`
export const decisionClaimName = promotionId => `evaluation-promotion-decision-${hash(promotionId)}`
export const createEffect = (draftId, request) => Object.freeze({
  kind: 'create', draft_id: draftId, actor: request.actor,
})
export const createEffectFromPacket = packet => createEffect(packet.draft_id, { actor: packet.actor })
export const decisionEffect = (promotionId, request) => Object.freeze({
  kind: 'decision', promotion_id: promotionId, decision: request.decision,
  reviewer: request.reviewer, reason: request.reason,
  expected_promotion_digest: request.expected_promotion_digest,
})
export const decisionEffectFromRecord = decision => decisionEffect(decision.promotion_id, {
  decision: decision.decision,
  reviewer: decision.reviewer,
  reason: decision.reason,
  expected_promotion_digest: decision.promotion_digest,
})
export const samePromotionEffect = (left, right) => JSON.stringify(left) === JSON.stringify(right)

export const requestConflict = requestId => new EvaluationError(
  'EVALUATION_REQUEST_ID_REUSED', 'Evaluation promotion request ID already exists with different input', {
    statusCode: 409, details: { request_id: requestId },
  },
)
export const promotionAlreadyExists = packet => new EvaluationError(
  'PROMOTION_ALREADY_EXISTS', 'An effective promotion already exists for this evaluation definition', {
    statusCode: 409,
    details: {
      promotion_id: packet.promotion_id, suite: packet.target_suite,
      definition_digest: packet.definition_digest,
    },
  },
)
export const unknownPromotion = promotionId => new EvaluationError(
  'EVALUATION_CASE_NOT_FOUND', `Unknown evaluation promotion "${promotionId}"`, {
    statusCode: 404, details: { promotion_id: promotionId },
  },
)
export const stalePromotionDigest = (packet, expected) => new EvaluationError(
  'PROMOTION_DIGEST_STALE', `Evaluation promotion "${packet.promotion_id}" digest is stale`, {
    statusCode: 409,
    details: {
      promotion_id: packet.promotion_id, expected_digest: expected,
      current_digest: packet.promotion_digest,
    },
  },
)
export const terminalDecision = (packet, decision) => new EvaluationError(
  'PROMOTION_DECISION_TERMINAL', `Evaluation promotion "${packet.promotion_id}" already has a terminal decision`, {
    statusCode: 409, details: { promotion_id: packet.promotion_id, decision: decision.decision },
  },
)
export const confinedPromotionId = value => {
  if (!safeId(value)) throw promotionPersistenceError(new Error('Promotion identity is not a confined opaque ID'))
  return value
}
export const isSafePromotionId = safeId

const exactEffectKeys = (effect, expected) => JSON.stringify(Object.keys(effect ?? {}).toSorted())
  === JSON.stringify([...expected].toSorted())

export const validatePromotionRequestRecord = (record, expectedRequestId) => {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    persistedRequestInvalid('record must be an object')
  }
  if (record.schema_version !== 1) persistedRequestInvalid('schema_version')
  if (!UUID.test(record.request_id ?? '') || record.request_id !== expectedRequestId) persistedRequestInvalid('request_id')
  if (!safeId(record.promotion_id)) persistedRequestInvalid('promotion_id')
  const createKeys = ['kind', 'draft_id', 'actor']
  const decisionKeys = ['kind', 'promotion_id', 'decision', 'reviewer', 'reason', 'expected_promotion_digest']
  if (record.effect?.kind === 'create' && exactEffectKeys(record.effect, createKeys)) return record
  if (record.effect?.kind === 'decision' && exactEffectKeys(record.effect, decisionKeys)) return record
  persistedRequestInvalid('effect')
  return record
}

export const assertCreateRequestBinding = (record, packet) => {
  if (record.promotion_id !== packet.promotion_id
    || record.request_id !== packet.request_id
    || !samePromotionEffect(record.effect, createEffectFromPacket(packet))) {
    persistedRequestInvalid('creation packet binding')
  }
}

export const assertDecisionRequestBinding = (record, packet, decision) => {
  if (!decision || record.promotion_id !== packet.promotion_id
    || record.request_id !== decision.request_id
    || !samePromotionEffect(record.effect, decisionEffectFromRecord(decision))) {
    persistedRequestInvalid('decision binding')
  }
}
