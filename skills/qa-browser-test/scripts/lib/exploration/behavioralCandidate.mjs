import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

export const BEHAVIORAL_CANDIDATE_FIELD = 'behavioral_candidates'
export const BEHAVIORAL_CANDIDATE_SCHEMA = 'qbt-behavioral-candidate/v1'
export const BEHAVIORAL_CANDIDATE_SOURCES = Object.freeze(['invariant', 'exploration', 'assertion'])

const typeNameOf = (value) => (Array.isArray(value) ? 'array' : typeof value)
const presentString = (value) => typeof value === 'string' && value.trim().length > 0
const stringList = (value, { allowEmpty = false } = {}) => Array.isArray(value)
  && (allowEmpty || value.length > 0) && value.every(presentString)
const fingerprint = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const failure = (candidateIndex, detail, code = 'BEHAVIORAL_CANDIDATE_MALFORMED') => ({
  code, candidate_index: candidateIndex, detail,
})

function expectedEvidencePrefixes(execution) {
  if (execution?.unit_kind === 'auxiliary') {
    return [`auxiliary/${execution.unit_id}/attempts/${execution.generation}/`]
  }
  return [
    `scenarios/${execution?.unit_id}/screenshots/`,
    `scenarios/${execution?.unit_id}/attempts/${execution?.generation}/`,
  ]
}

function candidateShapeFailure(candidate) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return 'candidate must be an object'
  if (candidate.schema_version !== BEHAVIORAL_CANDIDATE_SCHEMA) return `schema_version must be ${BEHAVIORAL_CANDIDATE_SCHEMA}`
  if (!BEHAVIORAL_CANDIDATE_SOURCES.includes(candidate.source)) return 'source must be invariant, exploration, or assertion'
  if (!presentString(candidate.oracle?.description) || !presentString(candidate.oracle?.source_ref)) return 'oracle must carry description and source_ref'
  if (!presentString(candidate.expected_behavior) || !presentString(candidate.observed_behavior)) return 'expected_behavior and observed_behavior are required'
  if (!stringList(candidate.reproduction_steps)) return 'reproduction_steps must be a non-empty string array'
  if (!stringList(candidate.evidence_refs)) return 'evidence_refs must be a non-empty string array'
  if (candidate.confirmation !== 'candidate') return 'executor confirmation must be candidate'
  return executionFailure(candidate.execution) ?? scopeFailure(candidate.scope)
}

function executionFailure(execution) {
  if (!execution || typeof execution !== 'object') return 'execution identity is required'
  if (!presentString(execution.run_id) || !['scenario', 'auxiliary'].includes(execution.unit_kind)
      || !presentString(execution.unit_id) || !Number.isInteger(execution.generation)
      || execution.generation < 1 || !fingerprint(execution.source_fingerprint)) {
    return 'execution must carry run_id, scenario/auxiliary unit identity, generation, and source_fingerprint'
  }
  return null
}

function scopeFailure(scope) {
  if (!scope || typeof scope !== 'object' || !presentString(scope.environment_build)
      || !presentString(scope.account) || !stringList(scope.prerequisite_ids, { allowEmpty: true })) {
    return 'scope must carry environment_build, account, and prerequisite_ids'
  }
  return null
}

function contextFailure(candidate, context) {
  const execution = candidate.execution
  const expected = {
    run_id: context.runId, unit_kind: context.unitKind, unit_id: context.unitId,
    generation: context.generation, source_fingerprint: context.sourceFingerprint,
  }
  if (context.requireExecutionAuthority && (!presentString(context.runId)
      || !['scenario', 'auxiliary'].includes(context.unitKind) || !presentString(context.unitId)
      || !Number.isInteger(context.generation) || !fingerprint(context.sourceFingerprint))) {
    return 'authoritative execution identity is unavailable'
  }
  const mismatch = Object.entries(expected).find(([, value]) => value !== undefined)
    && Object.entries(expected).find(([key, value]) => value !== undefined && execution[key] !== value)
  if (mismatch) return `execution.${mismatch[0]} does not match committed attempt`
  if (context.scope !== undefined && !same(candidate.scope, context.scope)) return 'scope does not match committed attempt'
  const prefixes = context.evidencePrefixes ?? (context.evidencePrefix
    ? [context.evidencePrefix] : expectedEvidencePrefixes(execution))
  if (candidate.evidence_refs.some((ref) => ref.split('/').includes('..')
      || !prefixes.some((prefix) => ref.startsWith(prefix)))) {
    return `evidence_refs must stay under ${prefixes.join(' or ')}`
  }
  return null
}

function inspectCandidate(candidate, candidateIndex, context) {
  const detail = candidateShapeFailure(candidate) ?? contextFailure(candidate, context)
  return detail
    ? { candidate: null, failure: failure(candidateIndex, detail) }
    : { candidate: structuredClone(candidate), failure: null }
}

export function inspectBehavioralCandidates(result, context = {}) {
  const raw = result?.[BEHAVIORAL_CANDIDATE_FIELD]
  if (raw === undefined) return { rawCount: 0, candidates: [], failures: [] }
  if (!Array.isArray(raw)) return { rawCount: 0, candidates: [], failures: [failure(
    null, `${BEHAVIORAL_CANDIDATE_FIELD} must be an array, got ${typeNameOf(raw)}`,
    'BEHAVIORAL_CANDIDATE_FIELD_MALFORMED',
  )] }
  const inspected = raw.map((candidate, index) => inspectCandidate(candidate, index, context))
  return {
    rawCount: raw.length,
    candidates: inspected.flatMap((entry) => entry.candidate ? [entry.candidate] : []),
    failures: inspected.flatMap((entry) => entry.failure ? [entry.failure] : []),
  }
}

export function projectBehavioralCandidates(result, context = {}) {
  const inspected = inspectBehavioralCandidates(result, context)
  if (inspected.failures.length > 0) {
    throw Object.assign(new Error(`BEHAVIORAL_CANDIDATE_INVALID: ${JSON.stringify(inspected.failures)}`), {
      code: 'BEHAVIORAL_CANDIDATE_INVALID', failures: inspected.failures,
    })
  }
  if (result?.[BEHAVIORAL_CANDIDATE_FIELD] === undefined) return result
  return { ...result, [BEHAVIORAL_CANDIDATE_FIELD]: inspected.candidates }
}

export const behavioralCandidateContractProse = () => `\`${BEHAVIORAL_CANDIDATE_FIELD}\` is the
report-only landing zone for C1 invariant, C2 adversarial, and exploration behavior mismatches.
Each entry has \`source\`, a sourced \`oracle\`, \`expected_behavior\`, \`observed_behavior\`,
\`reproduction_steps\`, confined \`evidence_refs\`, exact \`execution\` identity, and build,
account, and prerequisite \`scope\`. Set \`confirmation\` to \`candidate\`; an executor cannot
claim confirmed. Replace every example placeholder with the exact values from active execution
control, including its run, generation, and checkpoint source fingerprint. If that authority is
unavailable, leave the array empty. Do not put console or network signals here; those stay in
the separate C3 field.`

export const behavioralCandidateShapeExample = ({
  scenarioId = 'scenario-01', evidencePrefix = `scenarios/${scenarioId}/screenshots`,
} = {}) => `  "${BEHAVIORAL_CANDIDATE_FIELD}": [{
    "schema_version": "${BEHAVIORAL_CANDIDATE_SCHEMA}",
    "source": "invariant",
    "oracle": {"description":"A moved selector stays targeted","source_ref":"qa-plan.md#S-1"},
    "expected_behavior": "The selector remains targeted after the move",
    "observed_behavior": "The selector became untargeted after the move",
    "reproduction_steps": ["Open the dashboard", "Move the selector"],
    "evidence_refs": ["${evidencePrefix}/004-behavior.png"],
    "execution": {"run_id":"<active run id>","unit_kind":"scenario","unit_id":"${scenarioId}","generation":<positive integer>,"source_fingerprint":"<active execution manifest digest>"},
    "scope": {"environment_build":"<exact environment build>","account":"<active account>","prerequisite_ids":[]},
    "confirmation": "candidate"
  }],`
