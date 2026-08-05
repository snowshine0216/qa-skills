import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { decisionDigest, promotionDigest } from './evaluationPromotionModel.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SHA256 = /^sha256:[a-f0-9]{64}$/
const TERMINAL_DECISIONS = Object.freeze(['changes-requested', 'rejected', 'approved'])
const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/.test(value)
const invalid = message => { throw new Error(`Persisted evaluation promotion is invalid: ${message}`) }

export const validatePromotionPacket = (packet, sourcePromotionId = packet?.promotion_id) => {
  if (!packet || typeof packet !== 'object' || Array.isArray(packet)) invalid('packet must be an object')
  const { promotion_digest: storedDigest, ...payload } = packet
  if (!SHA256.test(storedDigest ?? '') || promotionDigest(payload) !== storedDigest) {
    invalid('promotion digest does not match packet')
  }
  if (packet.schema_version !== 1) invalid('schema_version must equal 1')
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
    || !packet.replay_ids.includes(packet.latest_replay?.run_id)) {
    invalid('replay evidence is incomplete')
  }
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
