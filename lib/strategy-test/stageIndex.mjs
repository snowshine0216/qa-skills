import { createHash } from 'node:crypto'

const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/
const MAX_STAGE_NAME_LENGTH = 120

function hashStage(stage) {
  return createHash('sha1').update(stage, 'utf8').digest('hex').slice(0, 8)
}

export function validateStageName(stage) {
  const trimmed = String(stage ?? '').trim()

  if (!trimmed) {
    throw new Error('Stage name must not be empty')
  }

  if (CONTROL_CHAR_RE.test(trimmed)) {
    throw new Error('Stage name must not contain control characters')
  }

  if (trimmed.length > MAX_STAGE_NAME_LENGTH) {
    throw new Error('Stage name must be 120 characters or fewer')
  }

  return trimmed
}

export function validateAttempt(attempt) {
  const numeric = Number(attempt)

  if (!Number.isInteger(numeric) || numeric < 1) {
    throw new Error('Attempt must be a positive integer')
  }

  return numeric
}

export function normalizeStageKey(stage) {
  return validateStageName(stage)
    .toLowerCase()
    .replace(/\//g, '~')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/[^a-z0-9_~-]/g, '')
    .replace(/^-|-$/g, '') || 'stage'
}

export function createStageIndex({ runId }) {
  return { run_id: runId, stages: [] }
}

export function registerStage(index, { stage, attempt = 1, registeredAt }) {
  const cleanStage = validateStageName(stage)
  const cleanAttempt = validateAttempt(attempt)

  const existing = index.stages.find((entry) => (
    entry.stage === cleanStage && entry.attempt === cleanAttempt
  ))
  if (existing) return { index, entry: existing }

  const baseKey = normalizeStageKey(cleanStage)
  const hasCollision = index.stages.some((entry) => entry.stage_key === baseKey)
  const stageKey = hasCollision ? `${baseKey}--${hashStage(cleanStage)}` : baseKey

  const entry = {
    stage: cleanStage,
    attempt: cleanAttempt,
    stage_key: stageKey,
    registered_at: registeredAt,
  }

  return {
    index: { ...index, stages: [...index.stages, entry] },
    entry,
  }
}
