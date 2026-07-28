// Pure: typed retry classification for check-level dispatch failures (ADR 0024 D7,
// plan Task 6). A transient automation error (network blip, Envoy/Istio "no healthy
// upstream", timeout) gets a bounded number of immediate retries; an assertion mismatch
// (the UI genuinely disagrees with the value-specific oracle) gets exactly one
// clean-baseline confirmation and then stays fail/flaky — retrying a real product
// disagreement cannot make it pass, so it must never be retried into a false 'pass'.
//
// Reuses errorCodes.mjs's existing TRANSIENT_ERROR keyword heuristic (already tuned for
// exactly this "infra flake vs real defect" distinction for product-defect codes) rather
// than re-deriving a parallel classification.
import { validateErrorCode } from '../defect-detection/errorCodes.mjs'

// Immediate retries AFTER the initial attempt for a transient classification.
export const MAX_TRANSIENT_RETRIES = 2
// Clean-baseline confirmation runs AFTER the initial attempt for an assertion classification.
export const MAX_ASSERTION_CONFIRMATIONS = 1

const TRANSIENT_CODES = new Set(['TRANSIENT_ERROR'])

function rawSignal(error) {
  if (error && typeof error === 'object') return String(error.code ?? error.message ?? '')
  return typeof error === 'string' ? error : ''
}

// Pure: classify a check-dispatch error/result as 'transient' or 'assertion'. `error`
// may be an Error, a `{ code, message }` record, or a plain string. Unknown/empty input
// classifies 'assertion' — fail closed, so an unrecognized failure is never silently
// granted extra transient-style retries.
export function classifyRetry(error) {
  const { code } = validateErrorCode(rawSignal(error))
  return TRANSIENT_CODES.has(code) ? 'transient' : 'assertion'
}

// Pure: total attempts allowed for a classification, before the global dispatch ceiling
// is applied. Includes the initial attempt.
function classificationCap(classification) {
  return classification === 'transient'
    ? 1 + MAX_TRANSIENT_RETRIES
    : 1 + MAX_ASSERTION_CONFIRMATIONS
}

// Pure: how many MORE attempts are allowed right now. `maxSpawnAttempts` is the caller's
// global dispatch ceiling (pipeline/stageLimits.mjs's MAX_SPAWN_ATTEMPTS — still passed
// explicitly rather than imported here, so the cap a caller actually enforced stays
// visible in this function's own signature; the cycle that originally forced the
// parameter is gone, since stageLimits.mjs is a leaf constants module and importing it
// would no longer reach back into the CLI entrypoint). The tighter of the two caps
// always wins, so
// a transient classification can never out-retry the global ceiling.
export function retriesRemaining(classification, attemptsSoFar, maxSpawnAttempts) {
  const cap = Math.min(classificationCap(classification), maxSpawnAttempts ?? Infinity)
  return Math.max(0, cap - attemptsSoFar)
}

// Pure: should another dispatch attempt happen for this check right now?
export function shouldRetryCheck({ classification, attemptsSoFar, maxSpawnAttempts }) {
  return retriesRemaining(classification, attemptsSoFar, maxSpawnAttempts) > 0
}

// Pure: after an assertion-classified failure's one clean-baseline confirmation run,
// decide the terminal status. Two consistent failures resolve 'fail'. A failure followed
// by a pass (or vice versa) is NOT silently resolved to 'pass' — the inconsistency is
// itself the signal, so it terminates 'flaky'.
export function resolveAssertionOutcome(firstOutcome, confirmationOutcome) {
  return firstOutcome === 'fail' && confirmationOutcome === 'fail' ? 'fail' : 'flaky'
}
