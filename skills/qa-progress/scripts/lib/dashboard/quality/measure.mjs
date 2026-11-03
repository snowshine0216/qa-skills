import { rateMeasure } from '../../metrics/rounding.mjs'
export function candidateCategory(value) {
  if (['real', 'duplicate'].includes(value?.verdict)) return 'true'
  if (['', 'needs-info'].includes(value?.verdict)) return 'awaiting'
  if (value?.verdict === 'false-alarm' && /^(env|test-object|plan|tool|by-design)(?=$|[:\-–—\s])/.test(value.reason ?? '')) return 'false'
  return 'invalid'
}
export function candidateMeasure(rows) {
  const count = category => rows.filter(row => candidateCategory(row.value) === category).length
  const k = count('true'), falseCount = count('false')
  return { ...rateMeasure(k, k + falseCount), true: k, false: falseCount,
    awaiting: count('awaiting'), invalid: count('invalid'), unit: 'candidate decisions', rows }
}
