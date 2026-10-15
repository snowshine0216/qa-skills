import { digestValue } from '../../evidence/codec.mjs'
import { requireReadiness } from '../prerequisites/contract.mjs'
import { projectObservation } from './cutoff.mjs'

export function validateFrozenCutoff(snapshot) {
  const index = snapshot.events.findIndex((_, index) => projectObservation({ ...snapshot, events: snapshot.events.slice(0, index + 1) }).cutoff)
  if (index < 0) { requireReadiness(snapshot.cutoffSnapshot === undefined); return }
  const expected = projectObservation({ ...snapshot, events: snapshot.events.slice(0, index + 1) })
  requireReadiness(snapshot.cutoffSnapshot !== undefined && digestValue(expected) === digestValue(snapshot.cutoffSnapshot))
}
export function validateContinuation(previous, candidate) {
  ;['id', 'scope', 'inventoryRef', 'inventoryBinding', 'declaration', 'frozenSources'].forEach(key =>
    requireReadiness(digestValue(previous[key] ?? null) === digestValue(candidate[key] ?? null)))
  requireReadiness(candidate.events.length >= previous.events.length &&
    previous.events.every((event, index) => digestValue(event) === digestValue(candidate.events[index])))
  if (previous.cutoffSnapshot) requireReadiness(digestValue(previous.cutoffSnapshot) === digestValue(candidate.cutoffSnapshot))
}
