import { actualInstant, meaningful } from '../review/contract.mjs'
import { safeId, assertSafeContent } from '../evidence/safety.mjs'
import { assertJsonValue } from '../evidence/values.mjs'
import { requireValue, validateAnswer, validateCalendar, validateReceipt, validateDiscovery, validateReconciliation } from './validation.mjs'
import { QUESTION_KEYS } from './questions.mjs'

export function validateCheckin(request) {
  assertJsonValue(request)
  assertSafeContent(request)
  if (request?.apiVersion !== 'q4-workflow/v1' || request.permitted !== true || !meaningful(request.sourceKey) || !meaningful(request.actor) ||
    !Array.isArray(request.triggers) || !request.triggers.every(value => ['daily', 'event', 'weekly'].includes(value)) || !Array.isArray(request.answers)) throw new Error('INVALID_CHECKIN')
  safeId(request.id); safeId(request.concernRef?.id)
  if (!meaningful(request.concernRef.revisionId) || !/^[a-f0-9]{64}$/.test(request.concernRef.digest) || !meaningful(request.concernRef.headRevisionId)) throw new Error('INVALID_CHECKIN')
  if (request.now !== undefined && !actualInstant(request.now)) throw new Error('INVALID_CHECKIN')
  if (new Set(request.answers.map(answer => answer.key)).size !== request.answers.length) throw new Error('INVALID_CHECKIN')
  requireValue(request.expectedRevision === null || meaningful(request.expectedRevision))
  validateDiscovery(request.discoveryTime)
  validateReconciliation(request.reconciliation)
  validateCalendar(request.calendar)
  validateReceipt(request.driverReceipt)
  validateReceipt(request.sourceReceipt)
  if (request.urgency) requireValue(meaningful(request.urgency.source) && meaningful(request.urgency.reason) && actualInstant(request.urgency.actualAt))
  for (const answer of request.answers) {
    if (!QUESTION_KEYS.includes(answer.key) || !['known', 'unknown', 'not-applicable', 'no-change', 'correct', 'defer'].includes(answer.state)) throw new Error('INVALID_CHECKIN')
    validateAnswer(answer)
  }
}
