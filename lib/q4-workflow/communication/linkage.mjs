import { readRiskEvidence } from '../risk/workflow.mjs'

export async function bindCurrentConcern(result, dependencies) {
  const reference = result.snapshot.draft.concern
  const historical = Boolean(dependencies.revision || dependencies.cutoff)
  const concern = await readRiskEvidence(reference.id, { ...dependencies,
    revision: historical ? reference.revisionId : undefined, cutoff: undefined })
  const valid = concern.exitCode === 0 && concern.aggregateKind === 'risk-concern' && concern.integrity.valid &&
    concern.resultRevisionId === reference.revisionId && concern.digest === reference.digest
  return valid ? { ...result, linkedConcern: 'matching' } : { ...result, linkedConcern: 'stale',
    integrity: { ...result.integrity, valid: false },
    review: { ...result.review, state: result.review.state === 'accepted' ? 'stale' : result.review.state },
    verificationGaps: [...result.verificationGaps, 'Linked concern revision/evidence changed or unavailable'] }
}
