import { actualInstant, meaningful } from '../review/contract.mjs'
import { assertJsonValue } from '../evidence/values.mjs'
import { assertSafeContent, safeId } from '../evidence/safety.mjs'

export const unknown = reason => ({ state: 'unknown', reason })
export function validateOperation(request) {
  if (request?.apiVersion !== 'q4-workflow/v1' || request?.schema !== 'q4-workflow-evidence/v1') throw new Error('UNSUPPORTED_SCHEMA')
  assertJsonValue(request)
  assertSafeContent(request)
  if (request.permitted !== true || ![request.sourceKey, request.actor].every(meaningful) ||
    !actualInstant(request.recordedAt)) throw new Error('INVALID_CONTRACT')
  safeId(request.id)
}
export function validateChoice(value) {
  if (!value || !['known', 'proposed', 'unknown', 'not-applicable'].includes(value.state) ||
    (['known', 'proposed'].includes(value.state) ? !meaningful(value.value) : !meaningful(value.reason))) throw new Error('INVALID_CONTRACT')
}
