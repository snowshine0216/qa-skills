import { inWindow } from '../daily/window.mjs'
import { factKey } from './facts.mjs'
export function projectFacts(entries, window) {
  const versions = new Map()
  for (const { receipt, reference } of entries) for (const fact of receipt.observations) {
    const key = factKey(fact)
    const previous = versions.get(key)
    if (previous && previous.hash !== fact.hash) throw new Error('SOURCE_CONFLICT')
    const provenance = { ...reference, factHash: fact.hash, identity: fact.identity, revision: fact.revision,
      observedAt: fact.observedAt }
    versions.set(key, { ...fact, observedAt: previous && Date.parse(previous.observedAt) < Date.parse(fact.observedAt)
      ? previous.observedAt : fact.observedAt,
      latestObservedAt: previous && Date.parse(previous.latestObservedAt) > Date.parse(fact.observedAt) ? previous.latestObservedAt : fact.observedAt,
      provenance: [...(previous?.provenance ?? []), provenance] })
  }
  const latest = new Map()
  for (const fact of versions.values()) {
    if (fact.revisionKind !== 'current-snapshot') continue
    const previous = latest.get(fact.identity)
    if (!previous || Date.parse(fact.latestObservedAt) > Date.parse(previous.latestObservedAt) ||
      (fact.latestObservedAt === previous.latestObservedAt && fact.revision > previous.revision)) latest.set(fact.identity, fact)
  }
  return [...versions.values()].filter(fact => fact.revisionKind !== 'current-snapshot' || latest.get(fact.identity) === fact)
    .filter(fact => inWindow(fact.eventAt, window))
    .sort((a, b) => a.eventAt.localeCompare(b.eventAt) || a.identity.localeCompare(b.identity))
}
