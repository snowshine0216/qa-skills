import { validatePersistedDraftRecord } from '../../../../../tools/knowledge-dashboard/lib/evaluationDraftPersistence.mjs'
import {
  validatePromotionDecision,
  validatePromotionPacket,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationPromotionValidation.mjs'
import { definitionDigest, normalizeEvaluationCaseDefinition } from './evaluationCaseDefinition.mjs'
import {
  EvaluationPromotionApplyError,
  readEvaluationPromotionApplyContext,
  revalidateEvaluationPromotionEvidence,
} from './evaluationPromotionApplyIo.mjs'
import { stableStringify } from './suite.mjs'
import { prepareEvaluationPromotionTransformation } from './evaluationPromotionApplyTransform.mjs'
import { executeEvaluationPromotionApply } from './evaluationPromotionApplyEffect.mjs'
import {
  assertCreateRequestBinding,
  assertDecisionRequestBinding,
  validatePromotionRequestRecord,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationPromotionPolicy.mjs'
import {
  assertReplayRequestJobBinding,
  replayJobMatchesInput,
  validateCompletedReplayArtifacts,
  validateReplayJobRecord,
  validateReplayRequestRecord,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationReplayPersistence.mjs'
import {
  validateReplayInputArtifacts,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationReplayInput.mjs'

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
export { EvaluationPromotionApplyError }

const failure = (code, message, details) => { throw new EvaluationPromotionApplyError(code, message, details) }
const invalid = (message, details) => failure('INVALID_EVALUATION_INPUT', message, details)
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
const parseDecision = text => {
  if (text === null) return null
  if (!text.endsWith('\n')) invalid('Promotion decision journal has an incomplete tail')
  const lines = text.slice(0, -1).split('\n')
  if (lines.length !== 1 || !lines[0]) invalid('Promotion must have exactly one terminal decision')
  return parseJson(lines[0], 'Promotion decision')
}

const replaySnapshot = replay => Object.fromEntries(SNAPSHOT_KEYS.map(key => [key, replay[key] ?? null]))
const validateReplay = (replay, packet, sourceId) => {
  let canonical
  try { canonical = validateReplayJobRecord(replay, sourceId) } catch (error) {
    invalid(`Persisted replay does not bind to the promoted draft revision: ${error.message}`)
  }
  if (canonical.status !== 'completed'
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

const validateRequestGraph = ({ packet, decision, promotionRequest, decisionRequest }) => {
  try {
    const creation = validatePromotionRequestRecord(promotionRequest, packet.request_id)
    assertCreateRequestBinding(creation, packet)
    const terminal = validatePromotionRequestRecord(decisionRequest, decision.request_id)
    assertDecisionRequestBinding(terminal, packet, decision)
  } catch (error) { invalid(error.message) }
}

const validateReplayEvidence = evidence => {
  const replay = validateReplayJobRecord(parseJson(evidence.jobFile.text, `Replay "${evidence.sourceId}"`), evidence.sourceId)
  const request = validateReplayRequestRecord(
    parseJson(evidence.requestFile.text, `Replay "${evidence.sourceId}" request`), replay.request_id,
  )
  assertReplayRequestJobBinding(request, replay)
  const input = validateReplayInputArtifacts({
    runRoot: evidence.runRoot,
    manifest: parseJson(evidence.manifestFile.text, `Replay "${evidence.sourceId}" input manifest`),
    rawDefinition: parseJson(evidence.definitionFile.text, `Replay "${evidence.sourceId}" input definition`),
    definitionText: evidence.definitionFile.text,
  })
  if (!replayJobMatchesInput(replay, input)) invalid('Persisted replay job does not match its immutable input manifest')
  const result = validateCompletedReplayArtifacts(
    replay, evidence.resultFile.bytes, evidence.resultDigestFile.text,
  )
  if ((replay.base_case_digest ?? null) !== (result.base_case_digest ?? null)) {
    invalid('Persisted completed replay result omits or changes the draft base identity')
  }
  return replay
}

const validateRecords = ({
  packet, decision, draft, replays, promotionId, promotionRequest, decisionRequest,
}) => {
  const packetBaseKeys = packet?.base_case_id === undefined && packet?.base_case_digest === undefined
    ? [] : ['base_case_id', 'base_case_digest']
  exactEnvelope(packet, [...PACKET_KEYS, ...packetBaseKeys], 'Promotion packet')
  exactEnvelope(packet.definition_delta, ['kind', 'current', 'proposed'], 'Promotion definition delta')
  try { validatePromotionPacket(packet, promotionId) } catch (error) { invalid(error.message) }
  let approval
  if (decision !== null) exactEnvelope(decision, DECISION_KEYS, 'Promotion decision')
  try { approval = validatePromotionDecision(decision, packet, promotionId) } catch (error) { invalid(error.message) }
  if (approval && approval.decision !== 'approved') {
    failure('PROMOTION_DECISION_TERMINAL', `Evaluation promotion is terminally ${approval.decision}; approved decision required`, {
      promotion_id: packet.promotion_id,
    })
  }
  if (approval?.decision !== 'approved' || approval.application_state !== 'pending-apply') {
    invalid('Evaluation promotion must have one terminal approved decision')
  }
  validateRequestGraph({ packet, decision: approval, promotionRequest, decisionRequest })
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
  if (observedDigest === prepared.original_digest) return 'safe-to-apply'
  if (observedDigest === prepared.resulting_digest) return 'already-applied'
  return failure('APPLY_WRITE_CONFLICT', 'Governed target digest matches neither prepared state', {
    observed_digest: observedDigest, base_digest: prepared.original_digest,
    resulting_digest: prepared.resulting_digest,
  })
}

export { prepareEvaluationPromotionTransformation }

const prepareEvaluationPromotionApplyContext = async ({ stateRoot, promotionId, repoRoot }) => {
  const context = await readEvaluationPromotionApplyContext({ stateRoot, promotionId, repoRoot }, TARGETS)
  const {
    packet, decisionText, draftText, promotionRequestText, decisionRequestText,
    replayEvidence, targetBytes, otherBytes, target, otherSuite,
  } = context
  let replays
  try { replays = replayEvidence.map(validateReplayEvidence) } catch (error) {
    if (error instanceof EvaluationPromotionApplyError) throw error
    invalid(`Persisted replay does not bind to the promoted draft revision: ${error.message}`)
  }
  const records = validateRecords({
    packet, promotionId, decision: parseDecision(decisionText),
    draft: parseJson(draftText, 'Promotion draft'),
    promotionRequest: parseJson(promotionRequestText, 'Promotion creation request'),
    decisionRequest: parseJson(decisionRequestText, 'Promotion decision request'),
    replays: replays.map((record, index) => ({ sourceId: replayEvidence[index].sourceId, record })),
  })
  const prepared = prepareEvaluationPromotionTransformation({
    ...records, suiteDocument: parseSuite(targetBytes, packet.target_suite),
    otherCases: parseSuite(otherBytes, otherSuite).cases,
    target, targetBytes,
  })
  return Object.freeze({
    prepared, stateRoot: context.stateRoot, evidenceFiles: context.evidenceFiles,
    otherTarget: context.otherTarget,
    targetIdentity: Object.freeze({
      root: target.root, branch: target.branch, head: target.head,
      gitDir: target.gitDir, path: target.path, relative: target.relative,
    }),
  })
}

export const prepareEvaluationPromotionApply = async input => (
  await prepareEvaluationPromotionApplyContext(input)
).prepared

export const applyEvaluationPromotion = async (input, options = {}) => {
  const context = await prepareEvaluationPromotionApplyContext(input)
  const { afterPreparation = async () => {}, ...effectOptions } = options
  await afterPreparation(context.prepared)
  await revalidateEvaluationPromotionEvidence(context)
  return executeEvaluationPromotionApply(context, effectOptions)
}
