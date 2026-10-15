export { recordObservationEvent } from './event.mjs'
import { readReadiness } from './read.mjs'
export { readReadiness, readObservation } from './read.mjs'
export { importReadiness, exportReadiness, reviewReadiness, correctReadiness } from './operations.mjs'
import { validatePrerequisites, requireReadiness } from '../prerequisites/contract.mjs'
import { validateObservation, bindInventory } from '../observation/contract.mjs'
import { persist, guarded } from './persistence.mjs'

export function recordReadiness(request, dependencies = {}) {
  return guarded(async () => {
    validatePrerequisites(request.append?.payload)
    requireReadiness(request.append.kind === 'readiness-register' && request.append.id === request.append.payload.id)
    return persist(request, dependencies, readReadiness)
  })
}
export function recordObservation(request, dependencies = {}) {
  return guarded(async () => {
    const snapshot = validateObservation(request.append?.payload)
    requireReadiness(request.append.kind === 'observation-register' && request.append.id === snapshot.id && snapshot.events.length === 0 && request.append.expectedRevision === null)
    const inventoryBinding = await bindInventory(snapshot, dependencies)
    return persist({ ...request, append: { ...request.append, payload: { ...snapshot, inventoryBinding, frozenSources: structuredClone(snapshot.sources) } } }, dependencies, readReadiness)
  })
}
