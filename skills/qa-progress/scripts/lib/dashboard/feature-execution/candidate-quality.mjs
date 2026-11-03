import { rateMeasure } from '../../metrics/rounding.mjs'

const TRUE = new Set(['real', 'duplicate'])
const AWAITING = new Set(['', 'needs-info'])
function entries(executions) {
  const seen = new Set()
  return executions.flatMap(execution => execution.views.flatMap(view => {
    const supplied = Array.isArray(view.candidateEvidence) ? view.candidateEvidence : []
    return supplied.filter(candidate => {
      const key = `${execution.id}:${candidate.id ?? ''}`
      if (!candidate.id || seen.has(key)) return false
      seen.add(key)
      return true
    }).map(candidate => ({ ...candidate, executionId: execution.id, recordId: view.recordId }))
  }))
}

export function candidateQuality(executions) {
  const candidates = entries(executions)
  const truth = candidates.filter(candidate => TRUE.has(candidate.humanVerdict))
  const falseAlarms = candidates.filter(candidate => candidate.humanVerdict === 'false-alarm')
  const awaiting = candidates.filter(candidate => AWAITING.has(candidate.humanVerdict))
  const denominator = truth.length + falseAlarms.length
  const measure = rateMeasure(truth.length, denominator)
  const grouped = new Map()
  for (const candidate of candidates) {
    if (!candidate.jira) continue
    const group = grouped.get(candidate.jira) ?? []
    group.push(candidate.id)
    grouped.set(candidate.jira, group)
  }
  return { ...measure, interval: measure.interval ? { k: truth.length, n: denominator, ...measure.interval } : null,
    value: denominator ? truth.length / denominator : null, true: truth.length,
    false: falseAlarms.length, awaiting: awaiting.length, numerator: truth.length, denominator,
    unit: 'candidate decisions', qualification: denominator ? null : 'ZERO_ADJUDICATED_DENOMINATOR',
    attribution: [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([issue, candidateIds]) => ({ issue, candidateIds })),
    candidates }
}
