import { assertJsonValue } from '../evidence/values.mjs'
import { assertSafeContent } from '../evidence/safety.mjs'

import { required, named, text, validateEffort, validateMeter, validateUsage, validateInterval, validateAllocation } from './validation.mjs'

export const RESOURCE_SCHEMA = 'q4-resources/v1'
export const identityOf = unit => unit.sourceId + '/' + unit.id
export function validateResources(resources) {
  assertJsonValue(resources)
  assertSafeContent(resources)
  if (resources?.schema !== RESOURCE_SCHEMA || !resources.sourceId ||
    !['complete', 'partial', 'unknown', 'not-applicable'].includes(resources.coverage?.status)) throw new Error('INVALID_RESOURCES')
  for (const key of ['effort', 'meters', 'usage', 'intervals', 'allocations']) {
    if (!Array.isArray(resources[key])) throw new Error('INVALID_RESOURCES')
  }
  for (const key of ['expectedUsage', 'expectedEffort', 'omissions']) {
    if (!Array.isArray(resources.coverage[key])) throw new Error('INVALID_RESOURCES')
  }
  required(named(resources.sourceId))
  if (resources.correction) required(named(resources.correction.replacesSourceId) && resources.correction.replacesSourceId !== resources.sourceId && text(resources.correction.reason) && text(resources.correction.source))
  resources.effort.forEach(validateEffort)
  resources.meters.forEach(validateMeter)
  resources.usage.forEach(validateUsage)
  resources.intervals.forEach(validateInterval)
  resources.allocations.forEach(validateAllocation)
  required(resources.coverage.expectedUsage.every(text) && resources.coverage.expectedEffort.every(text) && resources.coverage.omissions.every(text))
  return resources
}
