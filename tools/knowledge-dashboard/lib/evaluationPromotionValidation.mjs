import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { decisionDigest, promotionDigest } from './evaluationPromotionModel.mjs'
import { createPromotionDigest, validatePersistedPromotion } from './evaluationPromotionSchemas.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SHA256 = /^sha256:[a-f0-9]{64}$/
const RUN_ID = /^eval-(?:phase0|phase45)-[A-Za-z0-9._-]+$/
const TERMINAL_DECISIONS = Object.freeze(['changes-requested', 'rejected', 'approved'])
const REPLAY_KEYS = Object.freeze([
  'run_id', 'request_id', 'definition_origin', 'case_id', 'draft_id', 'suite', 'definition_digest',
  'base_case_id', 'base_case_digest', 'retry_of', 'status', 'passed', 'result_digest', 'case_count',
  'mutation_count', 'network_attempts', 'ended_at',
])
const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/.test(value)
const invalid = message => { throw new Error(`Persisted evaluation promotion is invalid: ${message}`) }
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).toSorted()) === JSON.stringify([...keys].toSorted())
const nonNegativeInteger = value => Number.isInteger(value) && value >= 0
const replayIdentityMatches = (replay, packet) => replay?.definition_origin === 'draft'
  && replay.run_id.startsWith(`eval-${packet.target_suite}-`)
  && replay.case_id === packet.case_id
  && replay.draft_id === packet.draft_id
  && replay.suite === packet.target_suite
  && replay.definition_digest === packet.definition_digest
  && replay.base_case_id === (packet.base_case_id ?? null)
  && replay.base_case_digest === (packet.base_case_digest ?? null)
const validReplayEvidence = replay => exactKeys(replay, REPLAY_KEYS)
  && RUN_ID.test(replay.run_id)
  && UUID.test(replay.request_id)
  && replay.status === 'completed'
  && typeof replay.passed === 'boolean'
  && SHA256.test(replay.result_digest)
  && replay.case_count === 1
  && nonNegativeInteger(replay.mutation_count)
  && nonNegativeInteger(replay.network_attempts)
  && typeof replay.ended_at === 'string' && replay.ended_at.length > 0
  && (replay.retry_of === null || RUN_ID.test(replay.retry_of))

export const validatePromotionPacket = (packet, sourcePromotionId = packet?.promotion_id) => {
  if (!packet || typeof packet !== 'object' || Array.isArray(packet)) invalid('packet must be an object')
  const compactReplay = packet.schema_version === 1
    && JSON.stringify(Object.keys(packet.latest_replay ?? {}).toSorted())
      === JSON.stringify(['run_id', 'passed', 'result_digest', 'ended_at'].toSorted())
  if (compactReplay) return validatePersistedPromotion(packet, sourcePromotionId).packet
  const { promotion_digest: storedDigest, ...payload } = packet
  const calculatedDigest = packet.schema_version === 1 ? promotionDigest(payload) : createPromotionDigest(payload)
  if (!SHA256.test(storedDigest ?? '') || calculatedDigest !== storedDigest) {
    invalid('promotion digest does not match packet')
  }
  if (![1, 2].includes(packet.schema_version)) invalid('schema_version must equal 1 or 2')
  if (!safeId(packet.promotion_id)) invalid('promotion_id is invalid')
  if (packet.promotion_id !== sourcePromotionId) invalid('promotion_id does not match source filename')
  if (!safeId(packet.draft_id)) invalid('draft_id is invalid')
  if (!UUID.test(packet.request_id ?? '')) invalid('request_id is invalid')
  if (!['phase0', 'phase45'].includes(packet.target_suite)) invalid('target_suite is unsupported')
  if (!packet.definition_delta?.proposed || packet.definition_delta.proposed.case_id !== packet.case_id) {
    invalid('proposed definition identity does not match case_id')
  }
  if (definitionDigest(packet.definition_delta.proposed) !== packet.definition_digest) {
    invalid('definition digest does not match proposed definition')
  }
  if (!Array.isArray(packet.replay_ids) || !packet.replay_ids.length
    || packet.replay_ids.some(runId => !RUN_ID.test(runId))
    || new Set(packet.replay_ids).size !== packet.replay_ids.length
    || !packet.replay_ids.includes(packet.latest_replay?.run_id)) {
    invalid('replay evidence is incomplete')
  }
  if (!validReplayEvidence(packet.latest_replay)) invalid('replay evidence snapshot is invalid')
  if (!replayIdentityMatches(packet.latest_replay, packet)) invalid('replay evidence identity does not match promotion')
  return packet
}

export const validatePromotionDecision = (decision, packet, sourcePromotionId = packet.promotion_id) => {
  if (!decision) return null
  if (typeof decision !== 'object' || Array.isArray(decision)) invalid('decision must be an object')
  const { decision_digest: storedDigest, ...payload } = decision
  if (!SHA256.test(storedDigest ?? '') || decisionDigest(payload) !== storedDigest) {
    invalid('decision digest does not match effect')
  }
  if (decision.schema_version !== 1
    || decision.promotion_id !== sourcePromotionId
    || decision.promotion_id !== packet.promotion_id
    || decision.promotion_digest !== packet.promotion_digest
    || !TERMINAL_DECISIONS.includes(decision.decision)) {
    invalid('decision does not bind to its promotion')
  }
  return decision
}
