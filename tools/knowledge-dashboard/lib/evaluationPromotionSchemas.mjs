import { createHash } from 'node:crypto'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { stableStringify } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/suite.mjs'
import { EvaluationError } from './evaluationErrors.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SHA256 = /^sha256:[a-f0-9]{64}$/
const RUN_ID = /^eval-(?:phase0|phase45)-[A-Za-z0-9._-]+$/
const TOP_LEVEL = Object.freeze([
  'schema_version', 'promotion_id', 'request_id', 'draft_id', 'case_id', 'definition_digest',
  'target_suite', 'replay_ids', 'latest_replay', 'definition_delta', 'actor', 'created_at', 'promotion_digest',
])
const BASE_KEYS = Object.freeze(['base_case_id', 'base_case_digest'])
const COMPACT_REPLAY = Object.freeze(['run_id', 'passed', 'result_digest', 'ended_at'])
const EXPANDED_REPLAY = Object.freeze([
  'run_id', 'request_id', 'definition_origin', 'case_id', 'draft_id', 'suite', 'definition_digest',
  'base_case_id', 'base_case_digest', 'retry_of', 'status', 'passed', 'result_digest', 'case_count',
  'mutation_count', 'network_attempts', 'ended_at',
])

const hash = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const recursiveStringify = value => Array.isArray(value)
  ? `[${value.map(recursiveStringify).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).toSorted().map(key => `${JSON.stringify(key)}:${recursiveStringify(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).toSorted()) === JSON.stringify([...keys].toSorted())
const basePairPresent = packet => Object.hasOwn(packet, 'base_case_id') === Object.hasOwn(packet, 'base_case_digest')
const packetKeys = packet => TOP_LEVEL.concat(Object.hasOwn(packet, 'base_case_id') ? BASE_KEYS : [])
const semanticProjection = (packet, includeReplay) => Object.freeze({
  draft_id: packet.draft_id,
  definition_digest: packet.definition_digest,
  ...(packet.base_case_id ? { base_case_id: packet.base_case_id, base_case_digest: packet.base_case_digest } : {}),
  target_suite: packet.target_suite,
  replay_ids: packet.replay_ids,
  ...(includeReplay ? { latest_replay: packet.latest_replay } : {}),
  definition_delta: packet.definition_delta,
})
const basicReplay = replay => RUN_ID.test(replay?.run_id ?? '')
  && typeof replay.passed === 'boolean' && SHA256.test(replay.result_digest ?? '')
  && typeof replay.ended_at === 'string' && replay.ended_at.length > 0
const compactReplay = replay => exactKeys(replay, COMPACT_REPLAY) && basicReplay(replay)
const expandedReplay = replay => exactKeys(replay, EXPANDED_REPLAY) && basicReplay(replay)
  && UUID.test(replay.request_id ?? '') && replay.definition_origin === 'draft'
  && replay.status === 'completed' && replay.case_count === 1
  && Number.isInteger(replay.mutation_count) && replay.mutation_count >= 0
  && Number.isInteger(replay.network_attempts) && replay.network_attempts >= 0
  && (replay.retry_of === null || RUN_ID.test(replay.retry_of))
const commonShape = packet => exactKeys(packet, packetKeys(packet)) && packet.schema_version === 1
  && basePairPresent(packet) && /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(packet.promotion_id ?? '')
  && UUID.test(packet.request_id ?? '') && /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(packet.draft_id ?? '')
  && /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(packet.case_id ?? '')
  && ['phase0', 'phase45'].includes(packet.target_suite) && SHA256.test(packet.definition_digest ?? '')
  && (!Object.hasOwn(packet, 'base_case_id') || (
    /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(packet.base_case_id)
    && SHA256.test(packet.base_case_digest)
  ))
  && exactKeys(packet.definition_delta, ['kind', 'current', 'proposed'])
  && packet.definition_delta.proposed?.case_id === packet.case_id
  && definitionDigest(packet.definition_delta.proposed) === packet.definition_digest
  && Array.isArray(packet.replay_ids) && packet.replay_ids.length > 0
  && packet.replay_ids.every(RUN_ID.test.bind(RUN_ID))
  && JSON.stringify(packet.replay_ids) === JSON.stringify(packet.replay_ids.toSorted())
  && new Set(packet.replay_ids).size === packet.replay_ids.length
  && packet.replay_ids.includes(packet.latest_replay?.run_id)
const expandedIdentity = packet => packet.latest_replay.case_id === packet.case_id
  && packet.latest_replay.draft_id === packet.draft_id && packet.latest_replay.suite === packet.target_suite
  && packet.latest_replay.run_id.startsWith(`eval-${packet.target_suite}-`)
  && packet.latest_replay.definition_digest === packet.definition_digest
  && packet.latest_replay.base_case_id === (packet.base_case_id ?? null)
  && packet.latest_replay.base_case_digest === (packet.base_case_digest ?? null)
const withoutDigest = packet => Object.fromEntries(Object.entries(packet).filter(([key]) => key !== 'promotion_digest'))

const PROFILE_VALIDATORS = Object.freeze([
  Object.freeze({
    name: 'v1-full-packet',
    matchesShape: packet => commonShape(packet) && compactReplay(packet.latest_replay),
    digest: packet => hash(recursiveStringify(withoutDigest(packet))),
  }),
  Object.freeze({
    name: 'v1-semantic-compact',
    matchesShape: packet => commonShape(packet) && compactReplay(packet.latest_replay),
    digest: packet => hash(stableStringify(semanticProjection(packet, false))),
  }),
  Object.freeze({
    name: 'v1-semantic-expanded',
    matchesShape: packet => commonShape(packet) && expandedReplay(packet.latest_replay) && expandedIdentity(packet),
    digest: packet => hash(stableStringify(semanticProjection(packet, true))),
  }),
])

const invalid = (code, message) => { throw new EvaluationError(code, message) }

export const validatePersistedPromotion = (packet, sourceId) => {
  const matches = PROFILE_VALIDATORS.filter(profile => profile.matchesShape(packet)
    && profile.digest(packet) === packet.promotion_digest
    && packet.promotion_id === sourceId)
  if (matches.length === 0) invalid('INVALID_PERSISTED_PROMOTION', 'promotion digest does not match a known schema profile')
  if (matches.length > 1) invalid('AMBIGUOUS_PROMOTION_SCHEMA', 'promotion matches multiple schema profiles')
  return Object.freeze({
    packet,
    evidence_schema: matches[0].name,
    compatibility: 'legacy-valid',
    replay_evidence: Object.freeze({ source: 'packet', limitation: null }),
  })
}

export const createPromotionDigest = packet => {
  if (packet?.schema_version !== 2) throw new Error('Promotion digest creation requires schema_version 2')
  return hash(stableStringify(Object.freeze({ schema_version: 2, ...semanticProjection(packet, true) })))
}
