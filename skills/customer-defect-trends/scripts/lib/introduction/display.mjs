export function displayFeatureOutcome(featureKey, { stampedOutcome, drafts } = {}) {
  if (stampedOutcome === 'escape' || stampedOutcome === 'no-known-escape') {
    return stampedOutcome
  }
  const list = Array.isArray(drafts) ? drafts : []
  const draftEscape = list.some(
    (draft) => draft?.decision === 'in-cohort' && draft.introducedByFeature === featureKey,
  )
  if (draftEscape) return 'proposed-escape'
  return stampedOutcome ?? 'unresolved'
}
