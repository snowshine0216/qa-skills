import { inventoryGaps } from './admission.mjs'
import { digestValue } from '../../evidence/codec.mjs'
import { actualInstant, meaningful } from '../../review/contract.mjs'
import { requireReadiness } from '../prerequisites/contract.mjs'

export function validateStart(snapshot, event) {
  const { type, evidence, review, ...proof } = event
  requireReadiness(type === 'start' && proof.separatelyAuthorized === true && proof.action === 'observation-start')
  requireReadiness(proof.mode === 'offline' && proof.hypothetical === true && proof.scope === snapshot.scope)
  requireReadiness(proof.inventoryDigest === snapshot.inventoryRef.digest && proof.declarationDigest === digestValue(snapshot.declaration))
  requireReadiness(actualInstant(proof.actualAt) && Date.parse(proof.actualAt) >= Date.parse(snapshot.declaration.declaredAt))
  requireReadiness(review?.state === 'accepted' && meaningful(review.reviewer) && actualInstant(review.reviewedAt) && review.digest === digestValue(proof))
  requireReadiness(Date.parse(review.reviewedAt) <= Date.parse(proof.actualAt))
  requireReadiness(inventoryGaps(snapshot.inventoryBinding).length === 0)
  const source = (snapshot.frozenSources ?? snapshot.sources).find(item => item.sourceId === proof.sourceId)
  requireReadiness(source?.status === 'complete' && source.coverage.state === 'complete')
  requireReadiness(Array.isArray(evidence) && evidence.length > 0 && evidence.every(ref => ref.sanitized === true &&
    source.evidence.some(retained => digestValue(retained) === digestValue(ref))))
}
