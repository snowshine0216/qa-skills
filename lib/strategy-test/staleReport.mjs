// lib/strategy-test/staleReport.mjs
//
// Persist-time shaping for the stale-correction audit trail: what the review artifact
// and sync_report say about corrections the run recorded. Pure — the atomic write itself
// stays at the sync boundary in findingsSync.
import { containsSecret } from './findingPromotion.mjs'

export const STALE_REVIEW_FILE = 'stale_findings_review.json'
export const EMPTY_STALE_REVIEW = { corrections: [], invalidCorrections: [], suppressedFindingIds: [] }
const SECRET_PLACEHOLDER = '[redacted: possible secret]'
const REVIEW_TEXT_FIELDS = ['finding', 'evidence']

// Pure. Run ids are already gone by this point — planConsolidation scrubs every finding
// with scrubRunId before the resolver ever sees it — so this is the secret gate, using
// the same detector the durable gate uses. The review trail must never become an easier
// route to disclosure than promotion is: a correction is never durable knowledge, but it
// is still executor-authored free text quoting whatever the browser showed.
export function redactCorrections(records) {
  return records.map((record) => REVIEW_TEXT_FIELDS.reduce((acc, field) => (
    containsSecret(acc[field]) ? { ...acc, [field]: SECRET_PLACEHOLDER } : acc
  ), record))
}

export function buildStaleReviewArtifact(staleReview) {
  return {
    corrections: redactCorrections(staleReview.corrections),
    invalid_corrections: redactCorrections(staleReview.invalidCorrections),
    suppressed_finding_ids: [...staleReview.suppressedFindingIds],
  }
}

export function staleCounts(staleReview) {
  const { corrections, invalidCorrections, suppressedFindingIds } = staleReview
  return {
    stale_corrections: corrections.length,
    stale_correction_ids: corrections.map((c) => c.finding_id),
    invalid_stale_corrections: invalidCorrections.length,
    invalid_stale_correction_ids: invalidCorrections.map((c) => c.finding_id),
    suppressed_by_stale: suppressedFindingIds.length,
    suppressed_by_stale_ids: [...suppressedFindingIds],
  }
}

// Pure: what an invalid correction actually cost, which depends on WHY it was invalid.
// A missing/self/forward target suppresses only the correction record itself, so every
// earlier claim stays in play. A duplicate target is ambiguous, so staleCorrections
// suppresses the correction AND every finding claiming the named id — saying "suppressed
// nothing" there would tell an auditor nothing was dropped while durable findings were.
function invalidStaleOutcome(invalidStaleReasons) {
  return invalidStaleReasons.includes('duplicate_target')
    ? 'the ambiguous (duplicate_target) one(s) also suppressed every finding claiming the named id'
    : 'no earlier finding was suppressed'
}

// An invalid correction is reported even when unrelated findings promoted cleanly: the
// run contains a contradiction someone tried and failed to record, and a green-looking
// sync would bury it.
export function buildWarning({ candidateCount, promotedCount, invalidStaleCount, invalidStaleReasons = [] }) {
  const warnings = [
    candidateCount > 0 && promotedCount === 0
      ? `0 of ${candidateCount} candidate findings promoted — check evaluateFinding gates / destinations`
      : null,
    invalidStaleCount > 0
      ? `${invalidStaleCount} stale correction(s) name no resolvable earlier finding — see ${STALE_REVIEW_FILE}; `
        + invalidStaleOutcome(invalidStaleReasons)
      : null,
  ].filter(Boolean)
  return warnings.length > 0 ? warnings.join(' | ') : undefined
}
