#!/usr/bin/env node
import {
  applyEvaluationPromotion,
  EvaluationPromotionApplyError,
} from '../lib/evaluationPromotionApply.mjs'

const FLAGS = Object.freeze({
  '--state-root': 'stateRoot',
  '--promotion': 'promotionId',
  '--repo-root': 'repoRoot',
})
const SAFE_DETAIL_FIELDS = new Set([
  'attempt_id', 'base_digest', 'case_id', 'current_digest', 'expected_digest', 'malformed',
  'observed_digest', 'phase', 'promotion_id', 'resulting_digest', 'suite', 'target_suite',
])
const SAFE_OWNER_FIELDS = new Set([
  'host', 'pid', 'process_start', 'started_at', 'promotion_id', 'attempt_id',
])

const usageError = message => new EvaluationPromotionApplyError(
  'INVALID_EVALUATION_INPUT', message, {}, false,
)

export const parseApplyEvaluationPromotionArguments = args => {
  const parsed = {}
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index]
    const value = args[index + 1]
    const field = FLAGS[flag]
    if (!field) throw usageError('Unknown or positional apply argument')
    if (Object.hasOwn(parsed, field)) throw usageError(`Apply argument ${flag} must appear exactly once`)
    if (typeof value !== 'string' || !value.trim() || value.startsWith('--')) {
      throw usageError(`Apply argument ${flag} requires one non-empty value`)
    }
    parsed[field] = value
  }
  const missing = Object.entries(FLAGS).find(([_flag, field]) => !Object.hasOwn(parsed, field))
  if (missing) throw usageError(`Apply argument ${missing[0]} is required exactly once`)
  return Object.freeze(parsed)
}

const safeOwner = owner => owner && typeof owner === 'object' && !Array.isArray(owner)
  ? Object.freeze(Object.fromEntries(
      Object.entries(owner).filter(([key, value]) => SAFE_OWNER_FIELDS.has(key) && value !== undefined),
    ))
  : null
const safeDetails = details => Object.freeze({
  ...Object.fromEntries(Object.entries(details ?? {}).filter(
    ([key, value]) => SAFE_DETAIL_FIELDS.has(key) && (key !== 'malformed' || value === true),
  )),
  ...(safeOwner(details?.owner) ? { owner: safeOwner(details.owner) } : {}),
})

const classifiedError = error => error instanceof EvaluationPromotionApplyError
  ? error
  : new EvaluationPromotionApplyError(
      'APPLY_PERSISTENCE_FAILED', 'Evaluation promotion apply persistence failed', {}, true,
    )

export const applyEvaluationPromotionExitCode = code => {
  if (code === 'INVALID_EVALUATION_INPUT') return 1
  if (code === 'APPLY_TARGET_UNSAFE') return 2
  if (code === 'APPLY_PERSISTENCE_FAILED') return 4
  return 3
}

const failureEnvelope = error => Object.freeze({
  ok: false,
  error: Object.freeze({
    code: error.code,
    message: error.message,
    retryable: error.retryable ?? false,
    details: safeDetails(error.details),
  }),
})

const successEnvelope = result => Object.freeze({ ok: true, ...result })
const emit = value => process.stdout.write(`${JSON.stringify(value)}\n`)

try {
  const input = parseApplyEvaluationPromotionArguments(process.argv.slice(2))
  emit(successEnvelope(await applyEvaluationPromotion(input)))
  process.exitCode = 0
} catch (caught) {
  const error = classifiedError(caught)
  emit(failureEnvelope(error))
  process.exitCode = applyEvaluationPromotionExitCode(error.code)
}
