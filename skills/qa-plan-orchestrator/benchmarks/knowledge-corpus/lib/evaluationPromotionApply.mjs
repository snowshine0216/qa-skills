import { createHash } from 'node:crypto'
import { validatePersistedDraftRecord } from '../../../../../tools/knowledge-dashboard/lib/evaluationDraftPersistence.mjs'
import {
  validatePromotionDecision,
  validatePromotionPacket,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationPromotionValidation.mjs'
import { definitionDigest, normalizeEvaluationCaseDefinition } from './evaluationCaseDefinition.mjs'
import {
  EvaluationPromotionApplyError,
  readEvaluationPromotionApplyContext,
} from './evaluationPromotionApplyIo.mjs'
import { stableStringify } from './suite.mjs'

const DIGEST = /^sha256:[a-f0-9]{64}$/
const TARGETS = Object.freeze({
  phase0: 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase0-retrieval.json',
  phase45: 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase45-retrieval.json',
})
const SNAPSHOT_KEYS = Object.freeze([
  'run_id', 'request_id', 'definition_origin', 'case_id', 'draft_id', 'suite', 'definition_digest',
  'base_case_id', 'base_case_digest', 'retry_of', 'status', 'passed', 'result_digest', 'case_count',
  'mutation_count', 'network_attempts', 'ended_at',
])
const PACKET_KEYS = Object.freeze([
  'schema_version', 'promotion_id', 'request_id', 'draft_id', 'case_id', 'definition_digest',
  'target_suite', 'replay_ids', 'latest_replay', 'definition_delta', 'actor', 'created_at',
  'promotion_digest',
])
const DECISION_KEYS = Object.freeze([
  'schema_version', 'promotion_id', 'promotion_digest', 'request_id', 'decision', 'reviewer',
  'reason', 'decided_at', 'application_state', 'decision_digest',
])
const REPLAY_REQUIRED_KEYS = Object.freeze([
  'schema_version', 'run_id', 'request_id', 'definition_origin', 'case_id', 'draft_id', 'suite',
  'definition_digest', 'status', 'retryable', 'percent', 'progress', 'output_path', 'retry_of',
  'created_at', 'updated_at', 'ended_at', 'error', 'result_digest', 'passed', 'case_count',
  'mutation_count', 'network_attempts',
])
const REPLAY_OPTIONAL_KEYS = Object.freeze(['base_case_id', 'base_case_digest', 'phase', 'completed', 'total'])

export { EvaluationPromotionApplyError }

const failure = (code, message, details) => { throw new EvaluationPromotionApplyError(code, message, details) }
const invalid = (message, details) => failure('INVALID_EVALUATION_INPUT', message, details)
const digestBytes = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const parseJson = (text, label) => {
  try { return JSON.parse(text) } catch { return invalid(`${label} is not valid JSON`) }
}
const same = (left, right) => stableStringify(left) === stableStringify(right)
const objectKeys = value => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.keys(value) : null
const exactEnvelope = (value, expected, label) => {
  const actual = objectKeys(value)
  if (!actual || !same(actual.toSorted(), [...expected].toSorted())) invalid(`${label} envelope fields are invalid`)
}
const allowedEnvelope = (value, required, optional, label) => {
  const actual = objectKeys(value)
  const allowed = new Set([...required, ...optional])
  if (!actual || required.some(key => !actual.includes(key)) || actual.some(key => !allowed.has(key))) {
    invalid(`${label} envelope fields are invalid`)
  }
}

const parseDecision = text => {
  if (text === null) return null
  if (!text.endsWith('\n')) invalid('Promotion decision journal has an incomplete tail')
  const lines = text.slice(0, -1).split('\n')
  if (lines.length !== 1 || !lines[0]) invalid('Promotion must have exactly one terminal decision')
  return parseJson(lines[0], 'Promotion decision')
}

const replaySnapshot = replay => Object.fromEntries(SNAPSHOT_KEYS.map(key => [key, replay[key] ?? null]))
const validateReplay = (replay, packet, sourceId) => {
  const baseKeys = packet.base_case_id === undefined && packet.base_case_digest === undefined
    ? [] : ['base_case_id', 'base_case_digest']
  allowedEnvelope(replay, [...REPLAY_REQUIRED_KEYS, ...baseKeys], REPLAY_OPTIONAL_KEYS, 'Persisted replay')
  if (!replay || replay.schema_version !== 2 || replay.run_id !== sourceId || replay.status !== 'completed'
    || replay.definition_origin !== 'draft' || replay.case_id !== packet.case_id
    || replay.draft_id !== packet.draft_id || replay.suite !== packet.target_suite
    || replay.definition_digest !== packet.definition_digest
    || (replay.base_case_id ?? null) !== (packet.base_case_id ?? null)
    || (replay.base_case_digest ?? null) !== (packet.base_case_digest ?? null)
    || replay.retryable !== false || replay.percent !== 100 || !Array.isArray(replay.progress)
    || typeof replay.output_path !== 'string' || replay.output_path.length === 0 || replay.error !== null
    || typeof replay.ended_at !== 'string' || replay.ended_at.length === 0
    || typeof replay.passed !== 'boolean' || !DIGEST.test(replay.result_digest ?? '')
    || replay.case_count !== 1 || !Number.isInteger(replay.mutation_count) || replay.mutation_count < 0
    || !Number.isInteger(replay.network_attempts) || replay.network_attempts < 0) {
    invalid('Persisted replay does not bind to the promoted draft revision')
  }
  return replay
}

const validateRecords = ({ packet, decision, draft, replays, promotionId }) => {
  const packetBaseKeys = packet?.base_case_id === undefined && packet?.base_case_digest === undefined
    ? [] : ['base_case_id', 'base_case_digest']
  exactEnvelope(packet, [...PACKET_KEYS, ...packetBaseKeys], 'Promotion packet')
  exactEnvelope(packet.definition_delta, ['kind', 'current', 'proposed'], 'Promotion definition delta')
  try { validatePromotionPacket(packet, promotionId) } catch (error) { invalid(error.message) }
  let approval
  if (decision !== null) exactEnvelope(decision, DECISION_KEYS, 'Promotion decision')
  try { approval = validatePromotionDecision(decision, packet, promotionId) } catch (error) { invalid(error.message) }
  if (approval?.decision !== 'approved' || approval.application_state !== 'pending-apply') {
    invalid('Evaluation promotion must have one terminal approved decision')
  }
  let persistedDraft
  try { persistedDraft = validatePersistedDraftRecord(draft, packet.draft_id) } catch (error) { invalid(error.message) }
  if (persistedDraft.schema_version !== 2 || persistedDraft.replay_eligibility?.eligible !== true
    || persistedDraft.target_suite !== packet.target_suite || persistedDraft.case_id !== packet.case_id
    || persistedDraft.kind !== packet.definition_delta.kind
    || persistedDraft.definition_digest !== packet.definition_digest
    || !same(persistedDraft.definition, packet.definition_delta.proposed)
    || (persistedDraft.base_case_id ?? null) !== (packet.base_case_id ?? null)
    || (persistedDraft.base_case_digest ?? null) !== (packet.base_case_digest ?? null)) {
    invalid('Persisted draft does not bind to the promoted exact revision')
  }
  const checked = replays.map(({ sourceId, record }) => validateReplay(record, packet, sourceId))
  const latest = checked.find(record => record.run_id === packet.latest_replay.run_id)
  if (!latest || !same(replaySnapshot(latest), packet.latest_replay)) {
    invalid('Persisted latest replay does not bind to the promotion snapshot')
  }
  return Object.freeze({ packet, draft: persistedDraft })
}

const parseSuite = (text, suite) => {
  const document = parseJson(text, `Governed ${suite} suite`)
  exactEnvelope(document, ['schema_version', 'suite', 'cases'], `Governed ${suite} suite`)
  if (document?.schema_version !== 1 || document.suite !== suite || !Array.isArray(document.cases)) {
    invalid(`Governed ${suite} suite is malformed`)
  }
  let cases
  try { cases = document.cases.map(value => normalizeEvaluationCaseDefinition(suite, value)) } catch (error) {
    invalid(`Governed ${suite} suite is malformed: ${error.message}`)
  }
  if (new Set(cases.map(value => value.case_id)).size !== cases.length) invalid(`Governed ${suite} case IDs collide`)
  return Object.freeze({ schema_version: 1, suite, cases: Object.freeze(cases) })
}

export const classifyEvaluationPromotionTargetDigest = (observedDigest, prepared) => {
  if (observedDigest === prepared.base_digest) return 'safe-to-apply'
  if (observedDigest === prepared.resulting_digest) return 'already-applied'
  return failure('APPLY_WRITE_CONFLICT', 'Governed target digest matches neither prepared state', {
    observed_digest: observedDigest, base_digest: prepared.base_digest,
    resulting_digest: prepared.resulting_digest,
  })
}

export const prepareEvaluationPromotionTransformation = ({ packet, draft, suiteDocument, otherCases, target, targetBytes }) => {
  const proposed = normalizeEvaluationCaseDefinition(packet.target_suite, draft.definition)
  const index = suiteDocument.cases.findIndex(value => value.case_id === packet.case_id)
  let cases
  if (draft.kind === 'edit') {
    if (index < 0 || definitionDigest(suiteDocument.cases[index]) !== packet.base_case_digest
      || definitionDigest(packet.definition_delta.current) !== packet.base_case_digest) {
      failure('GOVERNED_BASE_STALE', `Governed evaluation case "${packet.case_id}" has changed`)
    }
    cases = suiteDocument.cases.map((value, offset) => offset === index ? proposed : value)
  } else {
    if (index >= 0 || otherCases.some(value => value.case_id === packet.case_id)) {
      failure('NEW_CASE_ID_COLLISION', `Evaluation case ID "${packet.case_id}" already exists`)
    }
    cases = [...suiteDocument.cases, proposed]
  }
  const resultingBytes = stableStringify({ schema_version: 1, suite: packet.target_suite, cases })
  const baseDigest = digestBytes(targetBytes)
  const prepared = Object.freeze({
    promotion_id: packet.promotion_id, branch: target.branch, target_file: target.path,
    target_relative_file: TARGETS[packet.target_suite], base_digest: baseDigest,
    original_digest: baseDigest, promoted_definition_digest: packet.definition_digest,
    resulting_bytes: resultingBytes, resulting_digest: digestBytes(resultingBytes),
    digest_state: 'safe-to-apply',
  })
  return prepared
}

export const prepareEvaluationPromotionApply = async ({ stateRoot, promotionId, repoRoot }) => {
  const context = await readEvaluationPromotionApplyContext({ stateRoot, promotionId, repoRoot }, TARGETS)
  const { packet, decisionText, draftText, replayTexts, targetBytes, otherBytes, target, otherSuite } = context
  const records = validateRecords({
    packet, promotionId, decision: parseDecision(decisionText),
    draft: parseJson(draftText, 'Promotion draft'),
    replays: replayTexts.map(({ sourceId, text }) => ({ sourceId, record: parseJson(text, `Replay "${sourceId}"`) })),
  })
  return prepareEvaluationPromotionTransformation({
    ...records, suiteDocument: parseSuite(targetBytes, packet.target_suite),
    otherCases: parseSuite(otherBytes, otherSuite).cases,
    target, targetBytes,
  })
}
