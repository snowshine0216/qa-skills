import { postAdaptiveCard } from '../../../../../../lib/teams/client.mjs'
import { dueCycleAt } from './schedule.mjs'

const errorChain = (error) => {
  const chain = []
  const seen = new Set()
  let current = error
  while (current && !seen.has(current) && chain.length < 8) {
    chain.push(current)
    seen.add(current)
    current = current.cause
  }
  return chain
}

const providerFailureOf = (error) => {
  const match = /^Teams webhook (rejected payload|error) \((\d{3})\):/i.exec(error?.message ?? '')
  return match ? { status: Number(match[2]), kind: match[1] === 'error' ? 'error' : 'rejected' } : null
}

const reasonOf = (error, chain, providerFailure) => {
  if (providerFailure) return `teams_webhook_${providerFailure.kind}_${providerFailure.status}`
  if (error?.type) return error.type
  const code = chain.find((entry) => typeof entry.code === 'string')?.code
  if (code) return code
  const nativeName = chain.find((entry) => entry.name === 'AbortError' || entry.name === 'TimeoutError')?.name
  if (nativeName) return nativeName
  if (/teams_webhook_missing/i.test(error?.message ?? '')) return 'teams_webhook_missing'
  if (/Webhook URL must/i.test(error?.message ?? '')) return 'teams_webhook_url_invalid'
  const message = error?.message ?? ''
  if (/https?:\/\/|\b(?:authorization|credential|password|secret|token|webhook)\b/i.test(message)) {
    return error?.name ?? 'send_failed'
  }
  return message || error?.name || 'send_failed'
}

const isUncertain = (chain, providerFailure) => {
  if (providerFailure) return [429, 502, 503, 504].includes(providerFailure.status)
  if (chain.some((entry) => entry.type === 'SEND_FAILURE')) return true
  if (chain.some((entry) => entry.code === 'ERR_INVALID_URL')) return false
  return chain.some((entry) => entry.name === 'AbortError'
    || entry.name === 'TimeoutError'
    || /^(?:UND_ERR_(?:HEADERS_TIMEOUT|CONNECT_TIMEOUT|BODY_TIMEOUT|SOCKET|ABORTED)|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN|ECONNREFUSED)$/i.test(entry.code ?? '')
    || /timeout|ECONNRESET|network|429|502|503|504/i.test(entry.message ?? '')
    || (entry.name === 'TypeError' && /^fetch failed$/i.test(entry.message ?? '')))
}

const outcomeOf = (error) => {
  const chain = errorChain(error)
  const providerFailure = providerFailureOf(error)
  return { status: isUncertain(chain, providerFailure) ? 'uncertain' : 'failed',
    reason: reasonOf(error, chain, providerFailure), sent: false }
}
const saveOutcome = async ({ sections, card, occurrenceStore }, outcome, at) => {
  const occurrences = []
  for (const section of sections) occurrences.push(await occurrenceStore.receipt(section.id,
    { ...outcome, at, ...(card ? { payload: card.payload } : {}) }))
  return { status: occurrences[0].status, occurrence: occurrences[0], occurrences }
}

export const deliverReminder = async ({ sections, card, clients, env, occurrenceStore, now,
  clock = () => now }) => {
  const attemptedAt = clock()
  if (dueCycleAt(attemptedAt) !== sections[0].cycleAt) {
    return saveOutcome({ sections, occurrenceStore }, {
      status: 'missed', reason: 'cycle_expired_before_send', sent: false,
    }, attemptedAt)
  }
  let outcome
  try {
    if (!env?.TEAMS_WEBHOOK_URL && !clients?.postAdaptiveCard) throw new Error('teams_webhook_missing')
    if (clients?.postAdaptiveCard) {
      await clients.postAdaptiveCard(env?.TEAMS_WEBHOOK_URL, card.body, card.actions, [])
    } else {
      // Durable claims own retries so current settings and expiry guard every POST.
      await postAdaptiveCard(env?.TEAMS_WEBHOOK_URL, card.body, card.actions, [], { maxRetries: 0 })
    }
    outcome = { status: 'success', reason: null, sent: true }
  } catch (error) { outcome = outcomeOf(error) }
  return saveOutcome({ sections, card, occurrenceStore }, outcome, clock())
}
