import { projectResources } from '../../resources/projection.mjs'
import { resourceEnvelopes, missingResourceAttempts } from '../../resources/lineage.mjs'
import { validateResources } from '../../resources/contract.mjs'
import { requireReport } from './contract.mjs'

export function reportResources(records) {
  const projected = projectResources(records.flatMap(record => resourceEnvelopes(record.snapshot)),
    { missingAttempts: [...new Set(records.flatMap(record => missingResourceAttempts(record.snapshot)))] })
  // Owning meter projections may carry absent JS properties. Retain explicit
  // null at the JSON persistence boundary; absence never becomes measured zero.
  return JSON.parse(JSON.stringify(projected, (_, value) => value === undefined ? null : value))
}

export function reviewResourceFact(value) {
  if (value === undefined) return { state: 'unknown', reason: 'Actual report-review effort and allocation not supplied' }
  if (value?.schema === 'q4-resources/v1') return structuredClone(validateResources(value))
  requireReport(value && ['unknown', 'not-applicable'].includes(value.state) &&
    typeof value.reason === 'string' && value.reason.trim() && !Object.hasOwn(value, 'value'), 'INVALID_REPORT_RESOURCES')
  return structuredClone(value)
}
export function reviewResourceView(review) {
  const reviewResources = reviewResourceFact(review.reviewResources)
  return { ...review, reviewResources, resourceProjection: reviewResources.schema === 'q4-resources/v1' ?
    projectResources([reviewResources]) : { state: reviewResources.state, reason: reviewResources.reason } }
}
