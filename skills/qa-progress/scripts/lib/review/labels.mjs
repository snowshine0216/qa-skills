import { instant } from '../daily/window.mjs'
import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
function observationsOf(revision, qualifier) {
  const time = revision.observedAt
  if (typeof time !== 'string' || !instant(time.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))) return []
  const labels = Array.isArray(revision.metadata?.labels) ? revision.metadata.labels : []
  return labels.filter(label => typeof label === 'string' && label).map(label => ({
    label, observedAt: new Date(time).toISOString(), sourceId: revision.sourceId ?? revision.intakeSourceId ?? null,
    sourceRef: revision.sourceRef ?? null, sourceSha256: revision.sourceSha256 ?? null, qualifier,
    feature: revision.metadata?.feature ?? revision.metadata?.parent ?? null,
    humanVerdict: revision.metadata?.humanVerdict ?? null,
    linkageConfidence: revision.metadata?.linkageConfidence ?? null }))
}
export function withLabelEvidence(item) {
  const qualifier = item.revisionStatus === 'ambiguous' ? 'Older snapshot ordering unresolved' : 'Recorded observation; current absence is not inferred'
  const observations = (item.revisions ?? [item]).flatMap(revision => observationsOf(revision, qualifier))
  const unique = new Map(observations.map(observation => [canonicalJson(observation), observation]))
  return { ...item, labelObservations: [...unique.values()] }
}
