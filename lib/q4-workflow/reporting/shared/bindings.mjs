import { digestValue } from '../../evidence/codec.mjs'
import { requireReport } from './contract.mjs'
import { reportProfile } from './profile.mjs'

export const reviewBinding = snapshot => ({ sourceSetDigest: snapshot.sourceSetDigest,
  documentSetDigest: snapshot.documentSetDigest, requestDigest: snapshot.requestDigest })
export function assertReportBinding(binding, snapshot) {
  requireReport(binding && digestValue(binding) === digestValue(reviewBinding(snapshot)), 'STALE_REVIEW')
}
export async function reconcileBindings(snapshot, { store }) {
  const changes = await Promise.all(snapshot.projection.bindings.map(async ref => {
    try {
      const saved = await store.read(ref.id)
      return saved?.revisionId === ref.revisionId && saved?.digest === ref.digest ? [] : [`source-revision-drift:${ref.id}`]
    } catch { return [`source-read-failed:${ref.id}`] }
  }))
  const gaps = changes.flat()
  return { state: gaps.length ? 'required' : 'matched-saved-snapshots', gaps,
    limitation: 'Only explicitly selected stored/supplied source scope is checked; no upstream acquisition or principal proof' }
}
export function materialChanges(previous, projection, wordingChanged = false, selector = 'weekly') {
  const profile = reportProfile(selector)
  const previousBindings = [...(previous?.projection.bindings ?? []),
    ...(profile.selector === 'monthly' ? projection.weeklyReviewedBindings ?? [] : [])]
  const changed = projection.bindings.filter(ref => !previousBindings.some(old => digestValue(old) === digestValue(ref)))
  const removed = previousBindings.filter(old => !projection.bindings.some(ref => ref.id === old.id))
  const unchangedReviewedFacts = projection.bindings.filter(ref => ref.review.state === 'accepted' &&
    previousBindings.some(old => digestValue(old) === digestValue(ref)))
  return { changedSources: [...changed, ...removed], unchangedReviewedFacts, wordingChanged,
    reviewTargetMinutes: profile.reviewTargetMinutes, proofWaiver: false }
}
