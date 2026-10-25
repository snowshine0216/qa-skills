import { itemKey } from '../confirm/records.mjs'
import { inWindow, instant } from './window.mjs'
export function confirmationTime(item, candidateEvents = []) {
  const precise = candidateEvents.find(event => event.kind === item.subject && event.key === item.ref)
  if (precise) return precise.time
  return item.subject === 'pr' ? item.mergedAt : item.subject === 'ai-close' ? item.resolvedAt : item.shown.createdAt
}
export const dailyQuestions = (items, window, candidateEvents) => window ? items.filter(item => inWindow(confirmationTime(item, candidateEvents), window)) : items
export const historicalQuestions = (items, window, batches, candidateEvents) => items.filter(item => {
  const time = confirmationTime(item, candidateEvents)
  return instant(time) && Date.parse(time) < Date.parse(window.start)
}).map(item => {
  const batch = batches.find(batch => batch.batchId === item.firstAskedIn)
  const original = batch?.items.find(original => itemKey(original) === itemKey(item))
  return { ...item, batchId: batch?.batchId ?? null, itemNo: original?.itemNo ?? null }
})

export const candidateTimeGaps = (items, candidateEvents) => items.filter(item => !instant(confirmationTime(item, candidateEvents))).map(item => ({
  code: confirmationTime(item, candidateEvents) ? 'invalid-event-time' : 'missing-event-time', key: item.ref,
  sourceId: { pr: 'automation-prs', 'ai-close': 'ai-close-candidates', 'ai-label': 'ai-label-candidates' }[item.subject],
  message: 'Confirmation candidate excluded: authoritative event time is missing or invalid.',
}))
