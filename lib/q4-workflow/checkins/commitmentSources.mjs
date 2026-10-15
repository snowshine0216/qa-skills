import { digestValue } from '../evidence/codec.mjs'
import { actualInstant, meaningful } from '../review/contract.mjs'

export function sourcedCommitment(risk, previous) {
  const value = risk.concern.snapshot.facts.impact?.commitment
  if (!value || !meaningful(value.owner) || !meaningful(value.action) || !actualInstant(value.deadline)) return previous?.commitment ?? null
  const sourceBinding = { concernRevision: risk.concern.resultRevisionId, sourceId: risk.concern.snapshot.source.sourceId,
    digest: risk.concern.digest, actualCommitmentTime: actualInstant(value.actualAt) ? { state: 'known', value: value.actualAt } :
      { state: 'unknown', reason: 'Actual commitment creation time not supplied' } }
  const revisionId = digestValue({ value, sourceBinding })
  if (previous?.commitment && previous.commitment.value.source !== undefined) return previous.commitment
  if (previous?.commitment?.revisionId === revisionId) return previous.commitment
  const qualified = !(risk.concern.snapshot.facts.materialConflicts ?? []).length && risk.concern.snapshot.facts.impact?.credible === true && risk.concern.review.state === 'accepted' && risk.concern.integrity.valid && risk.concern.snapshot.source.status === 'complete'
  return { revisionId, value, sourceBinding, deadlineEvidenced: qualified, predecessor: previous?.commitment?.revisionId ?? null }
}
