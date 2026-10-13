import { actualInstant, meaningful } from '../review/contract.mjs'

export const requireValue = value => { if (!value) throw new Error('INVALID_CHECKIN') }
export const validClock = value => actualInstant(value) || value?.state === 'unknown' && meaningful(value.reason)
const dateOnly = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
export function validateAnswer(answer) {
  if (answer.reason !== undefined) requireValue(meaningful(answer.reason))
  if (!['known', 'correct'].includes(answer.state)) {
    if (answer.revisitAt !== undefined) requireValue(actualInstant(answer.revisitAt) && meaningful(answer.source))
    return
  }
  const value = answer.value
  if (answer.state === 'correct') requireValue(meaningful(answer.reason) && meaningful(answer.source) && actualInstant(answer.actualAt))
  if (answer.key === 'decision') { requireValue(meaningful(value) && meaningful(answer.source)); return }
  requireValue(value && typeof value === 'object' && !Array.isArray(value) && meaningful(value.source))
  if (answer.key === 'progress') requireValue(meaningful(value.description) && validClock(value.actualAt))
  if (answer.key === 'impact') requireValue(meaningful(value.description))
  if (answer.key === 'ownerAction') requireValue(meaningful(value.owner) && meaningful(value.action))
  if (answer.key === 'commitment') requireValue(meaningful(value.owner) && meaningful(value.action) && validClock(value.deadline) &&
    meaningful(value.timezone) && validClock(value.actualAt) && meaningful(value.provenance) && typeof value.evidenced === 'boolean')
}
export function validateCalendar(calendar) {
  if (!calendar) return
  requireValue(['verified', 'partial', 'unknown', 'unavailable'].includes(calendar.status))
  if (calendar.status !== 'verified') return
  requireValue(meaningful(calendar.source) && dateOnly(calendar.from) && dateOnly(calendar.through) && calendar.from <= calendar.through)
  requireValue(Array.isArray(calendar.holidays) && Array.isArray(calendar.leaveDates) && [...calendar.holidays, ...calendar.leaveDates].every(dateOnly))
}
export function validateReceipt(receipt) {
  if (!receipt) return
  requireValue(['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable', 'unknown'].includes(receipt.status))
  requireValue(meaningful(receipt.sourceId))
}

export function validateDiscovery(fact) {
  if (!fact) return
  requireValue(['known', 'unknown', 'not-applicable'].includes(fact.state))
  requireValue(fact.state === 'known' ? actualInstant(fact.value) && meaningful(fact.source) && meaningful(fact.provenance) : meaningful(fact.reason))
}
export function validateReconciliation(value) {
  if (!value) return
  requireValue(/^[a-f0-9]{64}$/.test(value.previousConcernRefDigest) && meaningful(value.source) && meaningful(value.reason))
}
export function validateInvocationTimes(request, now) {
  requireValue(actualInstant(now))
  const instants = [request.urgency?.actualAt, request.discoveryTime?.state === 'known' ? request.discoveryTime.value : null,
    ...request.answers.flatMap(answer => [answer.state === 'correct' ? answer.actualAt : null,
      answer.state === 'known' && actualInstant(answer.value?.actualAt) ? answer.value.actualAt : null])].filter(value => value !== null && value !== undefined)
  requireValue(instants.every(value => Date.parse(value) <= Date.parse(now)))
}
