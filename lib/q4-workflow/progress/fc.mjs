import { readReviewedEvidence } from '../review/workflow.mjs'
import { hasConfirmedProof } from '../../../skills/fix-confirmation/scripts/lib/domains/review/correction.mjs'
export async function readLinkedFc(progress, concern, dependencies) {
  return Promise.all(progress.map(async event => {
    const reference = event.snapshot?.facts.fcReference
    if (!reference) return null
    const result = await readReviewedEvidence(reference.id, { ...dependencies, confirmationPolicy: hasConfirmedProof })
    const behavioral = event.snapshot.facts.classification !== 'behavioral-result' ||
      result.snapshot?.observations?.some(item => ['pass', 'fail'].includes(item.status))
    const qualified = behavioral && result.exitCode === 0 && result.resultRevisionId === reference.resultRevisionId && result.digest === reference.digest &&
      result.review.state === 'accepted' && result.integrity.valid && concern.snapshot.facts.workIds.includes(reference.id) &&
      concern.snapshot.facts.jiraKeys.includes(result.snapshot.jiraKey) && result.snapshot.lifecycle === 'completed' &&
      ['confirmed', 'failed', 'blocked', 'inconclusive'].includes(result.verdict) && (result.verdict !== 'confirmed' || result.verifiedConfirmation)
    return { ...result, qualified }
  }))
}
