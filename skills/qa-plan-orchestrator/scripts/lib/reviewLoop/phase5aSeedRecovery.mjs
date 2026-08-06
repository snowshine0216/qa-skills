// Pure recovery-matrix decision for Phase 5a seeded review rounds.
// Archive-before-reuse: never dispatch into occupied agent-output paths.

/**
 * @typedef {'absent' | 'complete_valid' | 'partial' | 'digest_invalid'} SeedPairStatus
 * @typedef {'absent' | 'complete' | 'partial'} ReviewTriadStatus
 * @typedef {'n/a' | 'valid' | 'invalid'} HydrationStatus
 *
 * @param {{
 *   seedPairStatus: SeedPairStatus,
 *   reviewTriadStatus: ReviewTriadStatus,
 *   hydrationStatus?: HydrationStatus,
 * }} input
 * @returns {{
 *   action: 'generate_dispatch_reviewer' | 'reuse_dispatch_reviewer' | 'skip_reviewer_continue_refactor' | 'archive_regenerate_redispatch',
 *   archiveSeeds: boolean,
 *   archiveReview: boolean,
 * }}
 */
export function decidePhase5aSeedRecovery({
  seedPairStatus,
  reviewTriadStatus,
  hydrationStatus = 'n/a',
}) {
  if (seedPairStatus === 'absent' && reviewTriadStatus === 'absent') {
    return { action: 'generate_dispatch_reviewer', archiveSeeds: false, archiveReview: false }
  }

  if (seedPairStatus === 'complete_valid' && reviewTriadStatus === 'absent') {
    return { action: 'reuse_dispatch_reviewer', archiveSeeds: false, archiveReview: false }
  }

  if (
    seedPairStatus === 'complete_valid'
    && reviewTriadStatus === 'complete'
    && hydrationStatus === 'valid'
  ) {
    return { action: 'skip_reviewer_continue_refactor', archiveSeeds: false, archiveReview: false }
  }

  if (seedPairStatus === 'absent' && reviewTriadStatus !== 'absent') {
    return { action: 'archive_regenerate_redispatch', archiveSeeds: false, archiveReview: true }
  }

  if (seedPairStatus === 'partial' || seedPairStatus === 'digest_invalid') {
    return { action: 'archive_regenerate_redispatch', archiveSeeds: true, archiveReview: reviewTriadStatus !== 'absent' }
  }

  if (seedPairStatus === 'complete_valid' && reviewTriadStatus === 'partial') {
    return { action: 'archive_regenerate_redispatch', archiveSeeds: true, archiveReview: true }
  }

  if (
    seedPairStatus === 'complete_valid'
    && reviewTriadStatus === 'complete'
    && hydrationStatus === 'invalid'
  ) {
    return { action: 'archive_regenerate_redispatch', archiveSeeds: true, archiveReview: true }
  }

  // complete seed + complete review without hydration yet: treat as need hydration check upstream
  return { action: 'archive_regenerate_redispatch', archiveSeeds: true, archiveReview: true }
}
