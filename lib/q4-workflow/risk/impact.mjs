import { actualInstant, meaningful } from '../review/contract.mjs'
export function impactTriggers(concern, now) {
  const impact = concern.snapshot.facts.impact
  if (!impact || !concern.integrity.valid || concern.snapshot.source.status !== 'complete' ||
    impact.credible !== true || !meaningful(impact.description) || !actualInstant(impact.actualAt) ||
    Date.parse(impact.actualAt) > Date.parse(now) || Date.parse(impact.actualAt) > Date.parse(concern.snapshot.source.asOf)) return []
  if (['customer-impact', 'release-impact', 'regression'].includes(impact.kind)) return [impact.kind]
  if (impact.kind === 'commitment-threat' && meaningful(impact.commitment?.owner) && meaningful(impact.commitment?.action) &&
    actualInstant(impact.commitment?.deadline)) return ['commitment-threat']
  return []
}
