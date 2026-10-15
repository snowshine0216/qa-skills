import { projectCensus } from '../shared/census.mjs'
import { reportResources } from '../shared/resources.mjs'
import { reportEvents } from './period.mjs'

export function weeklyProjection(request, inventory, records = [], period) {
  return { goals: structuredClone(inventory.goals), identities: structuredClone(inventory.identities),
    protocolCoverage: structuredClone(inventory.protocolCoverage), attainment: inventory.attainment,
    bindings: [{ ...request.inventoryRef, kind: 'goal-inventory', review: inventory.review }, ...records.map(record => record.binding)],
    proposalContext: structuredClone(request.proposalContext ?? { state: 'unknown', reason: 'No proposed priorities supplied' }),
    sources: structuredClone(inventory.snapshot.sources), inventory: structuredClone(inventory.snapshot),
    records: structuredClone(records), ...projectCensus(inventory.goals, records, request.asOf), resources: reportResources(records),
    events: reportEvents(records, period, request.asOf),
    coverage: { fullCoveragePermitted: false, populationStates: inventory.goals.map(goal =>
      ({ goalId: goal.id, completeness: goal.population.completeness, review: goal.population.review,
        unknownMembership: goal.population.unknownMembership, omissions: goal.population.omissions })),
      limitation: 'Independent inventories and source declarations are retained, not independently proven complete operational coverage' } }
}
