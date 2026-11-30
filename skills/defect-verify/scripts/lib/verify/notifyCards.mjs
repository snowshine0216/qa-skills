// notify-owners cards (V4.2): the awaiting-owner defects split, in order, into Teams payloads that each fit
// lib/teams MAX_PAYLOAD_BYTES. A defect too large even alone is its own card, marked tooLarge (never posted). Pure.
import { buildAdaptiveCardPayload, estimatePayloadSize, MAX_PAYLOAD_BYTES } from '../../../../../lib/teams/client.mjs'
import { buildVerifyAwaitingOwnerCard } from '../../../../../lib/teams/templates/verify-awaiting-owner.mjs'

const stringOr = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** Greedy, order-keeping split: an item joins the last chunk while sizeOf(chunk) stays within limit. */
export const chunkBySize = (items, sizeOf, limit) => items.reduce((chunks, item) => {
  const last = chunks.at(-1)
  if (last && sizeOf([...last, item]) <= limit) return [...chunks.slice(0, -1), [...last, item]]
  return [...chunks, [item]]
}, [])

export const payloadOf = (defects, env) => {
  const jiraBaseUrl = (stringOr(env?.JIRA_BASE_URL) ?? '').replace(/\/+$/, '')
  const card = buildVerifyAwaitingOwnerCard({ defects, jiraBaseUrl })
  return buildAdaptiveCardPayload(card.body, card.actions, card.mentionEntities)
}

/** [{ defects, payload, tooLarge }], one per Teams card. */
export const cardsOf = (defects, env, limit = MAX_PAYLOAD_BYTES) => {
  const sizeOf = (chunk) => estimatePayloadSize(payloadOf(chunk, env))
  return chunkBySize(defects, sizeOf, limit).map((chunk) => {
    const payload = payloadOf(chunk, env)
    return { defects: chunk, payload, tooLarge: estimatePayloadSize(payload) > limit }
  })
}
