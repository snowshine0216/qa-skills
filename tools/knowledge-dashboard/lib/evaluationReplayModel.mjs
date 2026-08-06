import { randomBytes } from 'node:crypto'
import { EvaluationError } from './evaluationErrors.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const exactKeys = (value, expected, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(`${label} body must be an object`)
  const keys = Object.keys(value).toSorted()
  if (JSON.stringify(keys) !== JSON.stringify([...expected].toSorted())) {
    const unexpected = keys.find(key => !expected.includes(key))
    const missing = expected.find(key => !keys.includes(key))
    invalid(unexpected ? `Unknown evaluation replay field: ${unexpected}` : `Evaluation replay requires ${missing}`, {
      field: unexpected ?? missing,
    })
  }
}
const invalid = (message, details = {}) => {
  throw new EvaluationError('INVALID_EVALUATION_INPUT', message, { statusCode: 400, details })
}
const text = (value, field) => {
  if (typeof value !== 'string' || !value.trim()) invalid(`Evaluation replay requires ${field}`, { field })
  return value.trim()
}
const requestId = value => {
  const normalized = text(value, 'request_id')
  if (!UUID.test(normalized)) invalid('Evaluation replay request_id must be a valid UUID', { field: 'request_id' })
  return normalized.toLowerCase()
}

export const normalizeReplayRequest = body => {
  if (body?.definition_origin === 'governed') {
    exactKeys(body, ['request_id', 'definition_origin', 'case_id'], 'Evaluation replay')
    return Object.freeze({ request_id: requestId(body.request_id), definition_origin: 'governed', case_id: text(body.case_id, 'case_id') })
  }
  if (body?.definition_origin === 'draft') {
    exactKeys(body, ['request_id', 'definition_origin', 'draft_id'], 'Evaluation replay')
    return Object.freeze({ request_id: requestId(body.request_id), definition_origin: 'draft', draft_id: text(body.draft_id, 'draft_id') })
  }
  invalid('Evaluation replay definition_origin must be governed or draft', { field: 'definition_origin' })
}

export const normalizeRetryRequest = (runId, body) => {
  exactKeys(body, ['request_id'], 'Evaluation replay retry')
  return Object.freeze({ request_id: requestId(body.request_id), retry_of: runId })
}

export const defaultReplayIdentity = ({ suite, now }) => {
  const timestamp = now().toISOString().replace(/[-:.]/g, '')
  return `eval-${suite}-${timestamp}-${randomBytes(4).toString('hex')}`
}

export const requestEffect = input => input.retry_of
  ? Object.freeze({ kind: 'retry', retry_of: input.retry_of })
  : input.definition_origin === 'governed'
    ? Object.freeze({ kind: 'replay', definition_origin: 'governed', case_id: input.case_id })
    : Object.freeze({ kind: 'replay', definition_origin: 'draft', draft_id: input.draft_id })

export const sameRequestEffect = (left, right) => JSON.stringify(left) === JSON.stringify(right)

export const createReplayJob = ({ runId, manifest, outputPath, createdAt }) => Object.freeze({
  schema_version: 2,
  run_id: runId,
  request_id: manifest.request_id,
  definition_origin: manifest.definition_origin,
  case_id: manifest.case_id,
  ...(manifest.draft_id ? { draft_id: manifest.draft_id } : {}),
  suite: manifest.suite,
  definition_digest: manifest.definition_digest,
  ...(manifest.base_case_id ? { base_case_id: manifest.base_case_id, base_case_digest: manifest.base_case_digest } : {}),
  status: 'queued',
  retryable: false,
  percent: 0,
  progress: [],
  output_path: outputPath,
  retry_of: manifest.retry_of ?? null,
  created_at: createdAt,
  updated_at: createdAt,
  ended_at: null,
  error: null,
})

export const replayActivity = job => Object.freeze({
  event_id: `journey:evaluation-replay:${job.run_id}`,
  type: 'evaluation.replay.completed',
  actor: 'evaluation-runner',
  summary: `Evaluation replay ${job.run_id} completed`,
  run_id: job.run_id,
  artifact_id: `evaluation:${job.run_id}`,
  artifact_digest: job.result_digest,
  evidence_refs: [`${job.run_id}/input/manifest.json`],
  application_state: 'not-enabled',
})

export const operationBusy = owner => new EvaluationError(
  'EVALUATION_OPERATION_BUSY', 'Another evaluation or sync operation is active', {
    statusCode: 409, retryable: true,
    details: {
      operation_id: owner?.operation_id ?? owner?.run_id ?? null,
      operation_type: owner?.operation_type ?? owner?.mode ?? 'unknown',
    },
  },
)
