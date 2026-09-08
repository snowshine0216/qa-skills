import { BATCH_STOP_REASONS } from './schema.mjs'

const LIMIT_KEYS = ['source', 'query', 'attempt', 'timeMs']
const COMPLETED_STATUSES = new Set([
  'proven',
  'proof',
  'contradicted',
  'inconclusive',
  'blocked',
  'budget-exhausted',
])
const PROVEN_STATUSES = new Set(['proven', 'proof'])
const STOP_KINDS = new Set(BATCH_STOP_REASONS)

const hasNumericLimits = (limits) => (
  limits != null
  && typeof limits === 'object'
  && LIMIT_KEYS.every((key) => Number.isFinite(limits[key]) && limits[key] > 0)
)

export function bindRunPolicy({ selected, limits } = {}) {
  if (!hasNumericLimits(limits)) {
    return { dispatch: false, reason: 'numeric-limits-required', selected }
  }
  return {
    dispatch: true,
    selected,
    limits,
    stopReasons: BATCH_STOP_REASONS,
  }
}

const canResume = (event) => (
  event.newEvidence === true
  || event.changedHypothesis === true
  || (Number.isFinite(event.budgetExtension) && event.budgetExtension > 0)
)

const resumeCase = (investigationCase, event) => {
  if (!canResume(event)) {
    return { ...investigationCase, resumed: false, reason: 'resume-not-allowed' }
  }
  return {
    ...investigationCase,
    resumed: true,
    stopped: false,
    status: 'in-progress',
  }
}

export function advanceCase({ investigationCase = {}, event = {} } = {}) {
  if (event.kind === 'resume') return resumeCase(investigationCase, event)
  if (!STOP_KINDS.has(event.kind)) return { ...investigationCase }
  return {
    ...investigationCase,
    status: event.kind,
    stopped: true,
    nextAction: event.nextAction,
  }
}

const namedCount = (value, denominator) => ({ value, denominator })

const countWhere = (cases, predicate) => cases.filter(predicate).length

export function estimatePopulationRisk(_batch) {
  return {
    status: 'not-evaluable',
    reason: 'purposive-cda-not-population-sample',
    value: null,
  }
}

export function summarizeBatch({ selected, cases, costs } = {}) {
  const selectedRows = Array.isArray(selected) ? selected : []
  const caseRows = Array.isArray(cases) ? cases : []
  const completed = countWhere(caseRows, (row) => COMPLETED_STATUSES.has(row.status))
  return {
    selected: namedCount(selectedRows.length, 'purposive-investigation'),
    completed: namedCount(completed, 'selected'),
    proven: namedCount(countWhere(caseRows, (row) => PROVEN_STATUSES.has(row.status)), 'selected'),
    contradicted: namedCount(countWhere(caseRows, (row) => row.status === 'contradicted'), 'selected'),
    inconclusive: namedCount(countWhere(caseRows, (row) => row.status === 'inconclusive'), 'selected'),
    blocked: namedCount(countWhere(caseRows, (row) => row.status === 'blocked'), 'selected'),
    costs,
    nextBatch: 'review-required',
    chain: false,
    populationRisk: estimatePopulationRisk({ selected, cases, costs }),
  }
}
