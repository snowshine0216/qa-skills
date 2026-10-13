import { actualInstant } from '../../review/contract.mjs'
import { requireReadiness } from '../prerequisites/contract.mjs'
import { validateStart } from './authority.mjs'
import { inventoryGaps, validateAdmission } from './admission.mjs'
import { census } from './census.mjs'

const TWO_WEEKS_MS = 1209600000
export function projectObservation(snapshot) {
  const reduced = snapshot.events.reduce((state, event) => applyEvent(snapshot, state, event), { start: null, admitted: [], exclusions: [], cutoff: null })
  return { state: reduced.cutoff ? 'hypothetical-cutoff' : reduced.start ? 'hypothetical-started' : 'declared',
    startAnchor: reduced.start?.actualAt ?? null, admitted: reduced.admitted, exclusions: reduced.exclusions,
    cutoff: reduced.cutoff, census: census(snapshot, reduced.admitted), gaps: inventoryGaps(snapshot.inventoryBinding),
    frozenInventory: structuredClone(snapshot.inventoryBinding) }
}
function applyEvent(snapshot, state, event) {
  requireReadiness(actualInstant(event.actualAt))
  if (event.type === 'start') {
    requireReadiness(!state.start); validateStart(snapshot, event)
    return { ...state, start: event }
  }
  requireReadiness(state.start && Date.parse(event.actualAt) >= Date.parse(state.admitted.at(-1)?.actualAt ?? state.start.actualAt))
  const deadline = Date.parse(state.start.actualAt) + TWO_WEEKS_MS
  if (event.type === 'cutoff') {
    requireReadiness(Date.parse(event.actualAt) >= deadline || state.admitted.length === 5)
    return { ...state, cutoff: state.cutoff ?? { cause: 'two-weeks', actualAt: new Date(deadline).toISOString() } }
  }
  if (event.type === 'later-result') {
    requireReadiness(state.admitted.some(entry => entry.unitId === event.unitId) && snapshot.inventoryBinding.units
      .find(unit => unit.id === event.unitId).sourceIds.includes(event.sourceId))
    requireReadiness(['pending', 'failed', 'blocked', 'interrupted', 'no-output', 'uncaptured', 'inconclusive', 'completed'].includes(event.disposition))
    requireReadiness(event.resultRef && typeof event.resultRef.id === 'string' && typeof event.resultRef.revisionId === 'string' && /^[a-f0-9]{64}$/.test(event.resultRef.digest))
    return state
  }
  requireReadiness(event.type === 'admission' && !state.cutoff && Date.parse(event.actualAt) <= deadline)
  const entry = validateAdmission(snapshot, event, state.admitted)
  if (!entry) return state
  if (entry.eligible === false) return { ...state, exclusions: [...state.exclusions, entry] }
  const admitted = [...state.admitted, entry]
  const cutoff = admitted.length === 5 ? { cause: Date.parse(event.actualAt) === deadline ? 'fifth-admission-and-two-weeks' : 'fifth-admission', actualAt: event.actualAt } : null
  return { ...state, admitted, cutoff }
}
export function appendObservationEvent(snapshot, event) {
  const candidate = { ...snapshot, events: [...snapshot.events, structuredClone(event)] }
  const projected = projectObservation(candidate)
  return { ...candidate, ...(snapshot.cutoffSnapshot ? {} : projected.cutoff ? { cutoffSnapshot: structuredClone(projected) } : {}) }
}
