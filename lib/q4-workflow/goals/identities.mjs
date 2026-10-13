import { digestValue } from '../evidence/codec.mjs'
export function projectIdentities(goals) {
  const links = goals.flatMap(goal => goal.units.flatMap(unit => unit.resourceRefs.map(reference =>
    ({ goalId: goal.id, populationId: goal.population.id, unitId: unit.id, underlyingWorkId: unit.underlyingWorkId, reference }))))
  const resourceIds = [...new Set(links.map(link => link.reference.identity))]
  const resources = resourceIds.map(identity => {
    const matching = links.filter(link => link.reference.identity === identity)
    const fingerprints = matching.map(({ reference: ref }) => digestValue({ kind: ref.kind, version: ref.version, sourceId: ref.sourceId }))
    return { identity, state: new Set(fingerprints).size > 1 ? 'conflicting' : 'references-only', links: matching,
      limitation: 'Identity projection only; no expense, effort or allocation arithmetic is performed' }
  })
  return { workIds: [...new Set(goals.flatMap(goal => goal.units.map(unit => unit.underlyingWorkId)).filter(Boolean))],
    resourceIds, resources, unitLinks: goals.flatMap(goal => goal.units.map(unit => ({ goalId: goal.id, populationId: goal.population.id,
      unitId: unit.id, underlyingWorkId: unit.underlyingWorkId }))) }
}
