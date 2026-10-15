import { identityOf, RESOURCE_SCHEMA } from '../resources/contract.mjs'
import { requireValue, object, texts, fact, refs, unique, meaningful, actualInstant, safeId } from './values.mjs'
import { GOALS } from './catalog.mjs'

export function validatePopulation(population, sources) {
  object(population)
  safeId(population.id)
  requireValue(population.basis === 'independent' && [population.rule, population.version, population.owner, population.scope].every(meaningful))
  requireValue(actualInstant(population.asOf) && ['complete', 'partial', 'unknown', 'not-applicable'].includes(population.completeness))
  fact(population.applicability, value => typeof value === 'boolean')
  refs(population.sourceIds, sources)
  requireValue(population.sourceIds.every(id => sources.find(source => source.sourceId === id).kind !== 'fc-capture'))
  object(population.review)
  texts(population.unknownMembership); texts(population.omissions)
}
export function validateUnit(unit, sources) {
  safeId(unit.id)
  if (unit.underlyingWorkId !== null) safeId(unit.underlyingWorkId)
  fact(unit.membership, value => typeof value === 'boolean')
  fact(unit.applicability, value => typeof value === 'boolean')
  fact(unit.artifact)
  requireValue(['uncaptured', 'failed', 'blocked', 'pending', 'rejected', 'interrupted', 'no-output',
    'planned', 'executed', 'passed', 'completed', 'accepted', 'inconclusive', 'unknown', 'not-applicable'].includes(unit.disposition))
  requireValue(meaningful(unit.surface))
  refs(unit.sourceIds, sources)
  unique(unit.resourceRefs, 'identity', value => requireValue(meaningful(value)))
  unit.resourceRefs.forEach(ref => validateResourceReference(ref, sources))
}
export function validateInventoryGoal(goal, sources) {
  const canonical = GOALS.find(([id]) => id === goal.id)
  requireValue(Boolean(canonical) && goal.name === canonical[1])
  validatePopulation(goal.population, sources)
  unique(goal.units); goal.units.forEach(unit => validateUnit(unit, sources))
  requireValue(Array.isArray(goal.records) && Array.isArray(goal.metrics) && Array.isArray(goal.protocols) && Array.isArray(goal.conflicts))
  texts(goal.limitations)
}

function validateResourceReference(ref, sources) {
  if (ref.resourceUnit !== undefined) {
    object(ref.resourceUnit)
    requireValue([ref.resourceUnit.sourceId, ref.resourceUnit.id].every(meaningful) &&
      ref.resourceSchema === RESOURCE_SCHEMA && identityOf(ref.resourceUnit) === ref.identity)
  } else safeId(ref.identity)
  requireValue(['usage', 'effort', 'expense', 'elapsed', 'source'].includes(ref.kind) && meaningful(ref.version))
  refs([ref.sourceId], sources); fact(ref.allocation)
  if (ref.owningRevision !== undefined) {
    object(ref.owningRevision); safeId(ref.owningRevision.id)
    requireValue(meaningful(ref.owningRevision.revisionId) && /^[a-f0-9]{64}$/.test(ref.owningRevision.digest))
  }
}
