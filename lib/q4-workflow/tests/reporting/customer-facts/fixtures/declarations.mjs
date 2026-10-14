import { prepareOriginal, prepareSeries } from './adoption.mjs'
import { dispatch } from './processes.mjs'

export async function declarationControl(f, mode) {
  const original = await prepareOriginal(f), inventory = original.inventory.result
  const goal = inventory.snapshot.goals.find(goal => goal.id === 'customer')
  const metric = goal.metrics[0]
  const populationId = mode === 'different declared scope' ? 'population-customer-q4' : goal.population.id
  const population = mode === 'different declared scope' ? { ...goal.population, id: populationId,
    rule: 'Q4 operational work units, excluding Q3 creation-cohort membership', scope: 'Q4 operational workload' } : goal.population
  const review = mode === 'independent review' ? { state: 'accepted', reviewer: 'metric-reviewer',
    disclosure: { source: 'supplied metric review', limitation: 'Population and quarter link not independently established' } } :
    mode === 'review disclosure' ? { ...metric.review, disclosure: { source: 'supplied reviewed source',
      scope: 'Declaration review with additional disclosed limitations' } } : metric.review
  const changed = { ...metric, populationId, review,
    ...(mode === 'equivalent instants' ? { cutoff: '2026-10-16T08:00:00Z' } : {}) }
  const goals = inventory.snapshot.goals.map(candidate => candidate.id === 'customer' ?
    { ...candidate, population, metrics: [changed] } : candidate)
  const sources = inventory.snapshot.sources.map(source => mode === 'equivalent instants' && source.sourceId === 'cohort-producer' ?
    { ...source, asOf: '2026-10-16T08:00:00+00:00' } : source)
  const corrected = dispatch(f, 'goal-evidence', ['correct'], { id: inventory.id, expectedRevision: inventory.headRevisionId,
    revisionId: inventory.resultRevisionId, digest: inventory.digest, sourceKey: 'contract-control:'+mode,
    actor: 'fixture-steward', source: 'supplied declaration contract control', reason: 'Retain legitimate v1 declaration and provenance',
    recordedAt: '2026-10-16T15:20:00+08:00', actualAt: '2026-10-16T15:20:00+08:00', changes: { goals, sources } })
  const next = await prepareSeries(f, original.analytic, { inventoryRef: { id: corrected.id,
    revisionId: corrected.headRevisionId, digest: corrected.save.digest } }, 'monthly')
  return { original, corrected, next, expectedMetric: changed, expectedPopulation: population, expectedSources: sources }
}
