import { requireReport } from '../shared/contract.mjs'
import { sameInstant, validateSourceReviewClaims } from './review.mjs'
import { declaredScope } from './scope.mjs'

const sourceValue = value => typeof value === 'string' ? value : value?.state === 'known' ? value.value : null
const supported = metric => metric.name === 'Fixed closure proportion' &&
  metric.definition === 'Fixed-at-cutoff / known eligible Jira issues' && metric.unitRule === 'Distinct Jira issue keys'
const matches = (fact, value) => value === null ? fact.state !== 'known' : fact.state === 'known' && fact.value === value

export function qualifyDeclaredMetrics(snapshot, read) {
  const goal = snapshot.projection.goals.find(goal => goal.id === 'customer')
  const sources = snapshot.projection.sources.filter(source => source.kind === 'customer-cohorts' &&
    sourceValue(source.version) === read.resultRevisionId)
  const metrics = goal.metrics.filter(metric => supported(metric) && metric.sourceIds.some(id => sources.some(source => source.sourceId === id)))
  for (const metric of metrics) {
    requireReport(metric.version === '1' && metric.timezone === 'Asia/Shanghai' && sameInstant(metric.cutoff, snapshot.asOf) &&
      sources.filter(source => metric.sourceIds.includes(source.sourceId)).every(source => sameInstant(sourceValue(source.asOf), snapshot.asOf)), 'INVALID_CUSTOMER_METRIC_BINDING')
    validateSourceReviewClaims(metric.review, read)
    // Numeric corroboration is only a consistency check; it cannot identify the declaration's population or quarter.
    requireReport(Object.values(read.projection.quarters).some(quarter => matches(metric.numerator, quarter.fixed) &&
      matches(metric.denominator, quarter.eligible) && matches(metric.sample, quarter.sample) &&
      matches(metric.declaredRatio, quarter.fixedProportion)), 'INVALID_CUSTOMER_METRIC_VALUES')
  }
  const linked = goal.metrics.filter(metric => supported(metric) && metric.sourceIds.some(id =>
    snapshot.projection.sources.some(source => source.sourceId === id && source.kind === 'customer-cohorts')))
  requireReport(linked.every(metric => metric.sourceIds.some(id => sources.some(source => source.sourceId === id))), 'INVALID_CUSTOMER_METRIC_BINDING')
  return { metrics, scopes: metrics.map(metric => declaredScope(metric, goal)) }
}
