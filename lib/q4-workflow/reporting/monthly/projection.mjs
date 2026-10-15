import { projectCensus } from '../shared/census.mjs'
import { monthlyResources } from './resources.mjs'
import { reportEvents } from '../weekly/period.mjs'
import { monthlyFacts, rowText } from './rows.mjs'
import { reviewAtCutoff, declaredHistory } from './declarations.mjs'
import { monthlyBoundFacts } from './facts.mjs'
import { weeklyFactReuse } from './sources.mjs'

export function monthlyProjection(request, inventory, records, period) {
  const projection = { goals: structuredClone(inventory.goals), identities: structuredClone(inventory.identities),
    protocolCoverage: structuredClone(inventory.protocolCoverage), attainment: inventory.attainment,
    bindings: [{ ...request.inventoryRef, kind: 'goal-inventory', review: inventory.review }, ...records.map(record => record.binding)],
    sources: structuredClone(inventory.snapshot.sources), inventory: structuredClone(inventory.snapshot), records: structuredClone(records),
    ...projectCensus(inventory.goals, records, request.asOf), resources: monthlyResources(records),
    events: reportEvents(records, period, request.asOf), asOf: request.asOf, monthlyContract: 'monthly-scorecard/v1',
    inventoryReviewAtCutoff: reviewAtCutoff(inventory.review, request.asOf),
    coverage: { fullCoveragePermitted: false, limitation: 'Imported populations/source declarations do not establish operational completeness' } }
  const facts = monthlyFacts(projection)
  const reused = weeklyFactReuse(records, projection.bindings, request.asOf)
  return { ...projection, weeklyReviewedBindings: reused.bindings, monthly: { ...facts, factRows: facts.rows.map(rowText),
    weeklyFactReuse: { reportIds: reused.reportIds, factIds: reused.factIds },
    boundFacts: monthlyBoundFacts(projection, period, request.preparedAt),
    ...declaredHistory(projection.goals, request.asOf, projection.inventoryReviewAtCutoff),
    customerComparison: { state: 'withheld', reason: 'Strict source/review/completeness/equal-maturity/mix gates remain owning requirements' },
    reviewTargetMinutes: null } }
}
