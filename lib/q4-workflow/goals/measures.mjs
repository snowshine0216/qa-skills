import { requireValue, object, texts, fact, refs, unique, meaningful, actualInstant, sourcedValue } from './values.mjs'
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0
const TYPES = [['customer', ['customer', 'prevention']], ['feature', ['feature', 'prevention']],
  ['ai', ['ai-scenario', 'retrieval', 'access', 'prevention']], ['learning', ['learning']],
  ['release', ['ci', 'rca', 'prevention']], ['collaboration', ['collaboration']]]
const STATES = ['planned', 'executed', 'scorable', 'reviewed', 'blocked', 'gap', 'failed', 'interrupted', 'pending', 'rejected', 'not-applicable']

export function validateRecord(record, goal, sources) {
  requireValue(TYPES.find(([id]) => id === goal.id)[1].includes(record.type))
  requireValue(meaningful(record.version) && STATES.includes(record.state) && actualInstant(record.asOf))
  object(record.metadata); refs(record.sourceIds, sources); texts(record.limitations)
  if (record.type === 'ai-scenario') sourcedValue(record.metadata.scenario, value => ['test-generation', 'failure-triage', 'risk-based-prioritization'].includes(value))
  if (record.type === 'retrieval') sourcedValue(record.metadata.sourceType, value => ['RCA findings', 'feature summaries', 'QA plans'].includes(value))
  if (record.type === 'retrieval' && Object.hasOwn(record.metadata, 'sourceSystem')) {
    sourcedValue(record.metadata.sourceSystem, value => ['wiki', 'Jira', 'Confluence'].includes(value))
  }
  requireValue(Array.isArray(record.evidence))
}
export function validateMetric(metric, goal, sources) {
  requireValue([metric.name, metric.definition, metric.version, metric.unitRule].every(meaningful))
  requireValue(metric.populationId === goal.population.id && actualInstant(metric.cutoff) && metric.timezone === 'Asia/Shanghai')
  refs(metric.sourceIds, sources)
  for (const key of ['numerator', 'denominator', 'sample', 'declaredRatio']) fact(metric[key], number)
  object(metric.maturity); object(metric.comparability); object(metric.review)
  texts(metric.limitations); requireValue(Array.isArray(metric.evidence) && Array.isArray(metric.claims))
  metric.claims.forEach(claim => {
    requireValue(['attainment', 'effort-saving', 'cost-saving', 'customer-benefit', 'retrieval-quality', 'access-enforcement',
      'prevention', 'team-use', 'quality'].includes(claim.kind))
    fact(claim.declaration); refs(claim.sourceIds, sources)
  })
}
export function validateProtocol(protocol, sources, authorities) {
  requireValue(authorities.some(ref => ref.url === protocol.authorityUrl) && [protocol.version, protocol.definition].every(meaningful))
  requireValue(STATES.includes(protocol.state)); refs(protocol.sourceIds, sources); object(protocol.metadata)
  unique(protocol.obligations)
  protocol.obligations.forEach(obligation => {
    requireValue(meaningful(obligation.definition) && STATES.includes(obligation.state))
    refs(obligation.sourceIds, sources); texts(obligation.limitations); requireValue(Array.isArray(obligation.evidence))
  })
  unique(protocol.findings)
  protocol.findings.forEach(finding => {
    requireValue(['critical-error', 'access-disclosure', 'quality-regression', 'source-conflict'].includes(finding.kind) &&
      ['observed', 'resolved', 'unknown'].includes(finding.state) && meaningful(finding.definition))
    refs(finding.sourceIds, sources); requireValue(Array.isArray(finding.evidence))
  })
  texts(protocol.limitations); requireValue(Array.isArray(protocol.evidence))
}
export function validateMeasures(goal, sources, authorities) {
  unique(goal.records); unique(goal.metrics); unique(goal.protocols)
  goal.records.forEach(record => validateRecord(record, goal, sources))
  goal.metrics.forEach(metric => validateMetric(metric, goal, sources))
  goal.protocols.forEach(protocol => validateProtocol(protocol, sources, authorities))
}
export function declaredRatio(metric, review, gaps) {
  const denominator = metric.denominator
  if (denominator.state === 'not-applicable') return { state: 'not-applicable', value: null, reason: denominator.reason }
  if (denominator.state === 'known' && denominator.value === 0) return { state: 'no-qualifying-events', value: null, reason: 'Empty denominator' }
  if (denominator.state !== 'known' || metric.numerator.state !== 'known' || metric.declaredRatio.state !== 'known') {
    return { state: 'withheld', value: null, reason: 'Incomplete declared units' }
  }
  if (review.state !== 'accepted' || gaps.length) return { state: 'withheld', value: null, reason: 'Unreviewed, incomplete, conflicting or stale source declaration' }
  return { state: 'source-declared', value: metric.declaredRatio.value, reason: 'Retained reviewed declaration; formula not independently evaluated' }
}
