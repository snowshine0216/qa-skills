export function isLegacyBoundaryReplay(task) {
  return task?.review_transition?.action === 'revalidate_current' &&
    task?.rerun_active_for_phase === 'phase5a' &&
    task?.legacy_review_backedge_migration?.schema_version === 1 &&
    task?.legacy_review_backedge_migration?.status === 'normalized'
}

export function shouldCertifyPhase5a(task, transition) {
  return transition?.action === 'advance' || isLegacyBoundaryReplay(task)
}
