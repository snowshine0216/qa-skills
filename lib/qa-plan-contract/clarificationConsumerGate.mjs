import { createHash } from 'node:crypto'
import { CLOSURE_SCHEMA_VERSION, validateClarificationClosure } from './clarificationClosure.mjs'

export const CONSUMER_CODES = Object.freeze({
  MISSING: 'CLARIFICATION_CLOSURE_MISSING',
  INVALID: 'CLARIFICATION_CLOSURE_INVALID',
  DIGEST_MISMATCH: 'CLARIFICATION_CLOSURE_DIGEST_MISMATCH',
  UNCLOSED: 'CLARIFICATION_CLOSURE_UNCLOSED',
})

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function legacyClarificationPermitted({ flag, env } = {}) {
  if (flag === true) return true
  return String(env?.QA_CLARIFICATION_LEGACY ?? '').trim() === '1'
}

function fail(code, message, extras = {}) {
  return { ok: false, fallback: false, error: { code, message, ...extras } }
}

function planDigest(planBytes) {
  return createHash('sha256').update(planBytes ?? '').digest('hex')
}

function presentInvalid(closure, planBytes, sidecarClarificationSha256) {
  if (!isRecord(closure) || closure.schema_version !== CLOSURE_SCHEMA_VERSION) {
    return fail(CONSUMER_CODES.INVALID, 'qa_clarification_closure.json is present but invalid')
  }
  if (closure.status !== 'closed') {
    return fail(CONSUMER_CODES.UNCLOSED, 'qa_clarification_closure.json status is not closed')
  }
  const validated = validateClarificationClosure(closure)
  if (!validated.ok) {
    return fail(
      CONSUMER_CODES.INVALID,
      'qa_clarification_closure.json is present but invalid',
      { failures: validated.failures },
    )
  }
  if (closure.plan_sha256 !== planDigest(planBytes)) {
    return fail(
      CONSUMER_CODES.DIGEST_MISMATCH,
      'qa_clarification_closure.json plan_sha256 does not match the plan bytes',
    )
  }
  if (
    sidecarClarificationSha256 != null
    && sidecarClarificationSha256 !== closure.clarification_sha256
  ) {
    return fail(
      CONSUMER_CODES.DIGEST_MISMATCH,
      'sidecar clarification_sha256 does not match the closure digest',
    )
  }
  return { ok: true, fallback: false, closure }
}

export function consumeClarificationClosure({
  present,
  closure,
  planBytes,
  sidecarClarificationSha256,
  legacyPermitted,
} = {}) {
  if (typeof present !== 'boolean') {
    throw new TypeError('consumeClarificationClosure requires an explicit present boolean')
  }
  if (present === false) {
    if (legacyPermitted) return { ok: true, fallback: true, reason: 'legacy-absence' }
    return fail(CONSUMER_CODES.MISSING, 'qa_clarification_closure.json is required on modern output')
  }
  return presentInvalid(closure, planBytes, sidecarClarificationSha256)
}
