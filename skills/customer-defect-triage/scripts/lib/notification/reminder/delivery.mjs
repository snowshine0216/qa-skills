import { postAdaptiveCard } from '../../../../../../lib/teams/client.mjs'

const outcomeOf = (error) => {
  const uncertain = error?.type === 'SEND_FAILURE'
    || /timeout|ECONNRESET|network|429|502|503|504/i.test(error?.message ?? '')
  return { status: uncertain ? 'uncertain' : 'failed', reason: error?.type ?? error?.message ?? 'send_failed', sent: false }
}
export const deliverReminder = async ({ sections, card, clients, env, occurrenceStore, now }) => {
  let outcome
  try {
    if (!env?.TEAMS_WEBHOOK_URL && !clients?.postAdaptiveCard) throw new Error('teams_webhook_missing')
    await (clients?.postAdaptiveCard ?? postAdaptiveCard)(env?.TEAMS_WEBHOOK_URL, card.body, card.actions, [])
    outcome = { status: 'success', reason: null, sent: true }
  } catch (error) { outcome = outcomeOf(error) }
  const occurrences = []
  for (const section of sections) occurrences.push(await occurrenceStore.receipt(section.id,
    { ...outcome, at: now, payload: card.payload }))
  return { status: occurrences[0].status, occurrence: occurrences[0], occurrences }
}
