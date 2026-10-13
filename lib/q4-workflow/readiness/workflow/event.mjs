import { digestValue } from '../../evidence/codec.mjs'
import { validateOperation } from '../../recovery/contract.mjs'
import { appendObservationEvent } from '../observation/cutoff.mjs'
import { requireReadiness } from '../prerequisites/contract.mjs'
import { readReadiness } from './read.mjs'
import { persist, guarded } from './persistence.mjs'

const appendRequest = (request, payload) => ({ apiVersion: request.apiVersion, permitted: request.permitted,
  append: { id: request.id, kind: 'observation-register', expectedRevision: request.expectedRevision, sourceKey: request.sourceKey,
    actor: request.actor, recordedAt: request.recordedAt, payload } })
export function recordObservationEvent(request, dependencies = {}) {
  return guarded(async () => {
    validateOperation(request)
    const current = await readReadiness({ id: request.id, ...(request.currentSources === undefined ? {} : { currentSources: request.currentSources }) }, dependencies)
    if (current.exitCode !== 0) return current
    requireReadiness(current.snapshot.domainVersion === 'q4-observation/v1' && current.sourceReconciliation.state !== 'required' && current.integrity.valid)
    const raw = await dependencies.store.read(request.id)
    const replay = raw.history.find(record => record.sourceKey === request.sourceKey)
    if (replay) {
      if (digestValue(replay.snapshot.events.at(-1)) !== digestValue(request.event)) throw new Error('SOURCE_CONFLICT')
      return persist(appendRequest(request, replay.snapshot), dependencies, readReadiness)
    }
    const event = structuredClone(request.event)
    if (event.type === 'cutoff') {
      if (typeof dependencies.clock !== 'function') throw new Error('MISSING_DEPENDENCY')
      requireReadiness(event.actualAt === dependencies.clock())
    }
    const payload = appendObservationEvent(current.snapshot, event)
    return persist(appendRequest(request, { ...payload, asOf: request.recordedAt }), dependencies, readReadiness)
  })
}
