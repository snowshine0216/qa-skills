import { itemKey } from '../confirm/records.mjs'
import { inWindow, instant } from './window.mjs'
export const confirmationTime = item => item.subject === 'pr' ? item.mergedAt :
  item.subject === 'ai-close' ? item.resolvedAt : item.shown.createdAt
export const dailyQuestions = (items, window) => window ? items.filter(item => inWindow(confirmationTime(item), window)) : items
export const historicalQuestions = (items, window, batches) => items.filter(item => {
  const time = confirmationTime(item)
  return instant(time) && Date.parse(time) < Date.parse(window.start)
}).map(item => {
  const batch = batches.find(batch => batch.batchId === item.firstAskedIn)
  const original = batch?.items.find(original => itemKey(original) === itemKey(item))
  return { ...item, batchId: batch?.batchId ?? null, itemNo: original?.itemNo ?? null }
})

export const candidateTimeGaps = items => items.filter(item => !instant(confirmationTime(item))).map(item => ({
  code: confirmationTime(item) ? 'invalid-event-time' : 'missing-event-time', key: item.ref,
  sourceId: { pr: 'automation-prs', 'ai-close': 'ai-close-candidates', 'ai-label': 'ai-label-candidates' }[item.subject],
  message: 'Confirmation candidate excluded: authoritative event time is missing or invalid.',
}))
