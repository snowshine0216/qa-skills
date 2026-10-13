import { digestValue } from '../../evidence/codec.mjs'
import { requireReadiness } from '../prerequisites/contract.mjs'
import { projectResources } from '../../resources/projection.mjs'

function attempts(events) {
  return events.flatMap(event => event.attempts ?? []).reduce((all, attempt) => {
    requireReadiness(typeof attempt.attemptId === 'string')
    const previous = all.find(item => item.attemptId === attempt.attemptId)
    if (previous) requireReadiness(digestValue(previous) === digestValue(attempt))
    return previous ? all : [...all, structuredClone(attempt)]
  }, [])
}
export function census(snapshot, admitted) {
  return admitted.map(entry => {
    const unit = snapshot.inventoryBinding.units.find(item => item.id === entry.unitId)
    const related = snapshot.events.filter(event => event.unitId === entry.unitId)
    const latest = related.findLast(event => event.type === 'later-result')
    const resources = related.flatMap(event => event.resources ?? [])
    return { ...entry, disposition: latest?.disposition ?? unit.disposition, initialDisposition: unit.disposition, resultRefs: related.flatMap(event => event.resultRef ? [event.resultRef] : []), artifact: structuredClone(unit.artifact), attempts: attempts(related),
      rootPRs: [...new Set(related.flatMap(event => event.rootPRs ?? []))], resources: structuredClone(resources),
      resourceProjection: resources.length ? projectResources(resources) : null,
      resourceMissingness: resources.length ? 'see-owning-projection' : 'unmeasured',
      omissions: [...new Set(related.flatMap(event => event.omissions ?? []))],
      outstanding: [...new Set(related.flatMap(event => event.outstanding ?? []))] }
  })
}
