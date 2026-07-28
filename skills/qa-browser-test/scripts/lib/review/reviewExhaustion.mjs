// Pure: decision logic for the `review_exhausted` operator-choice flow (ADR 0024
// decision 10 / plan D9). reviewExhaustionHandlers.mjs is the I/O wiring (spawn manifest,
// result-file polling, waiver persistence) — everything decidable without I/O lives
// here so it is directly unit-testable, in particular the non-waivability invariant:
// no operator choice can ever waive a deterministic coverage-gate violation.
import { createHash } from 'node:crypto'
import { failingRubricIds } from './reviewScoring.mjs'

/**
 * Pure: decide what the review stage should do once review_iteration has reached
 * the 3-round cap. `gateOk` is the CURRENT coverage-gate result — always
 * re-checked here, never trusted from an earlier point in the run, so that even a
 * forged/stale `choice: 'proceed_at_risk'` result file can never bypass a structural
 * violation (decision 10: "no waiver can override structural failure").
 *
 * @param {{ skipConfirm: boolean, gateOk: boolean, choice: 'retry_batch'|'proceed_at_risk'|'stop'|null }} input
 * @returns {{ action: 'stop'|'prompt'|'retry_batch'|'proceed_at_risk', reason?: string }}
 */
export function decideReviewExhaustion({ skipConfirm, gateOk, choice = null }) {
  if (skipConfirm) {
    return { action: 'stop', reason: 'non-interactive run cannot proceed past review exhaustion — no auto-proceed' }
  }
  if (choice === null) {
    return { action: 'prompt' }
  }
  if (choice === 'stop') {
    return { action: 'stop', reason: 'operator chose stop' }
  }
  if (choice === 'retry_batch') {
    return { action: 'retry_batch' }
  }
  if (choice === 'proceed_at_risk') {
    return gateOk
      ? { action: 'proceed_at_risk' }
      : { action: 'stop', reason: 'deterministic coverage-gate violations present — never waivable, even with proceed-at-risk' }
  }
  return { action: 'stop', reason: `unrecognized operator choice: ${JSON.stringify(choice)}` }
}

/**
 * Pure: the qualitative criteria still failing (below PASSING_SCORE) in a parsed
 * review result, shaped for the waiver audit record. Shares reviewRubrics.mjs's
 * failingRubricIds selection with buildRewriteFeedback and the review-loop debug
 * entry, so a waiver can never record a different failing set than the one the
 * planner was told about; this returns structured data instead of Markdown prose.
 * A null reviewResult (unparseable reviewer output) has nothing to extract from.
 */
export function extractFailingFindings(reviewResult, rubrics) {
  if (!reviewResult) return []
  const failing = new Set(failingRubricIds(reviewResult, rubrics))
  return rubrics
    .filter((r) => failing.has(r.id))
    .map((r) => ({
      criterion_id: r.id,
      score: reviewResult.scores?.[r.id] ?? 0,
      finding: reviewResult.findings?.[r.id] || 'No details provided',
    }))
}

/**
 * Pure: the audited proceed-at-risk waiver record persisted to review_waiver.json.
 * Only qualitative findings are ever recorded here — a deterministic gate violation
 * never reaches this function (decideReviewExhaustion refuses proceed_at_risk first).
 */
export function buildWaiverRecord({ operator, findings, manifestHash, reviewHash, timestamp }) {
  return {
    operator: operator || 'unknown',
    timestamp,
    findings: findings || [],
    manifest_hash: manifestHash ?? null,
    review_hash: reviewHash ?? null,
  }
}

// Pure: deterministic fingerprint of the raw reviewer output, for the waiver's
// review_hash field — proves exactly which reviewer response was waived.
export function hashReviewText(text) {
  return createHash('sha256').update(text || '').digest('hex')
}
