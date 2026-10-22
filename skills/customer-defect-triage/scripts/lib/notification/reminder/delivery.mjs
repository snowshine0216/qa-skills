import { postAdaptiveCard } from '../../../../../../lib/teams/client.mjs'
import { dueCycleAt } from './schedule.mjs'

const outcomeOf = (error) => {
  const uncertain = error?.type === 'SEND_FAILURE'
    || /timeout|ECONNRESET|network|429|502|503|504/i.test(error?.message ?? '')
  return { status: uncertain ? 'uncertain' : 'failed', reason: error?.type ?? error?.message ?? 'send_failed', sent: false }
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
