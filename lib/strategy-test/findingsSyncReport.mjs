// lib/strategy-test/findingsSyncReport.mjs
//
// Pure shaping of sync_report.json: this-call (latest-sync) counts stay on
// promoted_count, while cumulative_promoted_count is the distinct finding_ids
// that have promoted_at after applying this call's promotions. Already-promoted
// ids are not relabeled as skipped novelty failures.
import {
  EMPTY_STALE_REVIEW,
  buildWarning,
  staleCounts,
} from './staleReport.mjs'

export function mergeForcePromoted(previous, current) {
  const byIdentity = new Map()
  for (const entry of [...previous, ...current])
    byIdentity.set(`${entry.finding_id}\0${entry.class}\0${entry.destination}`, entry)
  return [...byIdentity.values()]
}

export function distinctPromotedFindingIds(findings, extraIds = []) {
  const ids = new Set()
  for (const f of findings) {
    if (f.promoted_at && f.finding_id != null) ids.add(f.finding_id)
  }
  for (const id of extraIds) {
    if (id != null) ids.add(id)
  }
  return ids
}

export function skippedByReasonExcluding(skippedFindings, excludeIds) {
  const skippedByReason = {}
  for (const s of skippedFindings) {
    if (s.finding_id != null && excludeIds.has(s.finding_id)) continue
    if (!skippedByReason[s.reason]) skippedByReason[s.reason] = []
    skippedByReason[s.reason].push(s.finding_id)
  }
  return skippedByReason
}

function skippedCountOf(skippedByReason) {
  return Object.values(skippedByReason).reduce((n, ids) => n + ids.length, 0)
}

export function buildSyncReport({ plan, all, previousForcePromotions = [] }) {
  // Candidate = findings NEW this call (unsynced); a re-sync of already-synced
  // findings has no candidates, so it never triggers a false-positive warning.
  const candidate = all
    .filter((f) => typeof f.proposed_destination === 'string' && !f.synced_at)
    .map((f) => f.finding_id)
  const promoted = plan.promotedFindings ?? []
  const alreadyPromotedIds = distinctPromotedFindingIds(all)
  const skipped_by_reason = skippedByReasonExcluding(plan.skippedFindings ?? [], alreadyPromotedIds)
  const promoted_count = promoted.length
  const staleReview = plan.staleReview ?? EMPTY_STALE_REVIEW
  const stale = staleCounts(staleReview)
  const warning = buildWarning({
    candidateCount: candidate.length,
    promotedCount: promoted_count,
    invalidStaleCount: stale.invalid_stale_corrections,
    invalidStaleReasons: staleReview.invalidCorrections.map((c) => c.reason),
  })
  return {
    candidate,
    promoted,
    skipped_by_reason,
    already_promoted: [...alreadyPromotedIds],
    force_promoted: mergeForcePromoted(previousForcePromotions, plan.forcePromoted ?? []),
    promoted_count,
    latest_sync_promoted_count: promoted_count,
    cumulative_promoted_count: distinctPromotedFindingIds(all, promoted).size,
    candidate_count: candidate.length,
    skipped_count: skippedCountOf(skipped_by_reason),
    ...stale,
    warning,
  }
}
