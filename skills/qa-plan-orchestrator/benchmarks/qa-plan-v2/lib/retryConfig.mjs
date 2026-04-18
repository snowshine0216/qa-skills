/**
 * retryConfig.mjs — Shared retry-loop configuration.
 *
 * Centralizes RETRY_PHASES membership and MAX_PHASE_ROUNDS parsing so that
 * both run-eval.mjs (at runtime) and aggregate.mjs (at aggregation time)
 * import from a single source. Keeps getMaxRounds() memoized per-process
 * so repeated calls (once per phase, once per summary banner, once for
 * benchmark metadata) don't re-parse the env var or re-emit stderr
 * warnings.
 */

// Set of phases that enter the per-phase retry/round loop when an
// evaluator reports round1_ok === false. Non-retry phases (phase3/phase7)
// never carry round1_ok / rescue / exhausted / final_round metadata.
export const RETRY_PHASES = new Set(['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

// Module-local cache so repeated calls don't re-parse MAX_PHASE_ROUNDS
// or re-emit stderr warnings.
let cachedMaxRounds = null

// Pure: resolve MAX_PHASE_ROUNDS env var with default 3 and clamp to [1, 5].
// Memoized — the first call that hits an invalid value emits one stderr line;
// subsequent calls in the same process return the cached result silently.
export function getMaxRounds() {
  if (cachedMaxRounds !== null) return cachedMaxRounds
  const envRaw = process.env.MAX_PHASE_ROUNDS
  if (envRaw === undefined || envRaw === '') {
    cachedMaxRounds = 3
    return cachedMaxRounds
  }
  const raw = Number(envRaw)
  if (!Number.isFinite(raw)) {
    process.stderr.write(`[eval] MAX_PHASE_ROUNDS="${envRaw}" is not a number, using default 3\n`)
    cachedMaxRounds = 3
    return cachedMaxRounds
  }
  const n = Math.floor(raw)
  if (n < 1) {
    process.stderr.write(`[eval] MAX_PHASE_ROUNDS=${n} clamped to 1\n`)
    cachedMaxRounds = 1
    return cachedMaxRounds
  }
  if (n > 5) {
    process.stderr.write(`[eval] MAX_PHASE_ROUNDS=${n} clamped to 5\n`)
    cachedMaxRounds = 5
    return cachedMaxRounds
  }
  cachedMaxRounds = n
  return cachedMaxRounds
}

// Test-only hook: reset the memoization cache between assertions that mutate
// process.env.MAX_PHASE_ROUNDS. Not used in production code paths.
export function __resetMaxRoundsCache() {
  cachedMaxRounds = null
}

import { getPhaseMaxRounds } from './phaseRetryConfig.mjs'

// Delegates to phase-specific retry limits from phaseRetryConfig.mjs.
// Respects global MAX_PHASE_ROUNDS override if set.
export function getEffectiveMaxRounds(phaseId) {
  return getPhaseMaxRounds(phaseId)
}
