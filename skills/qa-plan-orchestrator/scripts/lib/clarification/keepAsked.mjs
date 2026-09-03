import { bindingsMatch } from './digest.mjs'

const CLOSED_STATUSES = new Set(['accepted', 'vacated'])

function decisionFor(decisions, questionId) {
  if (!questionId || !decisions || typeof decisions !== 'object') return null
  if (!Object.prototype.hasOwnProperty.call(decisions, questionId)) return null
  return decisions[questionId]
}

function keepAskedItem(item, decisions) {
  const decision = decisionFor(decisions, item?.question_id)
  if (!decision) return true
  if (!CLOSED_STATUSES.has(decision.status)) return true
  return !bindingsMatch(decision, item)
}

export function keepAskedItems(packetItems, decisions) {
  return (packetItems || []).filter((item) => keepAskedItem(item, decisions))
}
