import { OBSERVATION_RESULT_SCHEMA_ID, validateObservationBatch } from './observation-schema.mjs'

const HASH = '0'.repeat(64)
const VALIDATION_BINDINGS = Object.freeze({
  schemaVersion: OBSERVATION_RESULT_SCHEMA_ID,
  runId: 'triage-reducer', modelCallId: 'triage-reducer', issueFingerprint: HASH,
  issueKey: 'BCDA-0', lifecycleGeneration: 1, sanitizedInputHash: HASH,
  promptHash: HASH, outputSchemaHash: HASH, versionBundleId: HASH, manifestHash: HASH,
  resultPath: '/tmp/triage-reducer.json', requestedProvider: 'deterministic',
  requestedModel: 'deterministic', requestedReasoning: 'none', observedProvider: 'deterministic',
  observedModel: 'deterministic', terminalDisposition: 'completed', unresolvedQuestions: [],
})

const chronological = (left, right) => {
  const leftTime = left.createdAt === null ? Infinity : Date.parse(left.createdAt)
  const rightTime = right.createdAt === null ? Infinity : Date.parse(right.createdAt)
  return leftTime - rightTime || left.evidenceId.localeCompare(right.evidenceId)
}

const validatedBatch = (observations) => validateObservationBatch({ ...VALIDATION_BINDINGS, observations })

export const normalizeCommentObservations = (observations) => {
  if (!Array.isArray(observations) || observations.some((value) => !value || typeof value !== 'object' || Array.isArray(value)) ||
    new Set(observations.map(({ evidenceId }) => evidenceId)).size !== observations.length) {
    throw new Error('INVALID_COMMENT_OBSERVATIONS')
  }
  const validation = validatedBatch(observations)
  if (!validation.ok) throw new Error('INVALID_COMMENT_OBSERVATIONS')
  return Object.freeze([...validation.value.observations].sort(chronological))
}
