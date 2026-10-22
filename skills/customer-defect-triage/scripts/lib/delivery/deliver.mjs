import { createFeishuClient, sendMessage } from '../../../../../lib/feishu/client.mjs'
import { postAdaptiveCard, postMessage } from '../../../../../lib/teams/client.mjs'
import { buildDeliveryPayload } from './payload.mjs'

const renderPlain = (payload) => JSON.stringify({
  kind: payload.kind,
  title: payload.title,
  summaryDate: payload.summaryDate ?? null,
  compact: payload.compact === true,
  itemCount: payload.items?.length ?? null,
  processedIssueCount: payload.counts?.processedIssueCount ?? null,
})

const defaultPostTeams = async (payload, env = process.env) => {
  await postMessage(env.TEAMS_WEBHOOK_URL, renderPlain(payload))
}

const defaultSendFeishu = async (payload, env = process.env) => {
  const client = createFeishuClient(env.FEISHU_APP_ID, env.FEISHU_APP_SECRET)
  await sendMessage(client, env.FEISHU_CHAT_ID, renderPlain(payload))
}

const receipt = (item, fields) => Object.freeze({
  kind: 'delivery-receipt',
  dedupeKey: item.dedupeKey,
  channel: item.channel,
  summaryDate: item.summaryDate ?? null,
  ...fields,
})

const classifyError = (error) => {
  const type = error?.type
  const retryable = type === 'SEND_FAILURE'
    || /timeout|ECONNRESET|network|429|502|503|504/i.test(error?.message ?? '')
  return {
    status: retryable ? 'uncertain' : 'failed',
    reason: type ?? (retryable ? 'timeout' : 'send_failed'),
    sent: false,
  }
}

const sendPayload = async (item, payload, clients) => {
  if (item.channel === 'teams') {
    await (clients.postTeams ?? defaultPostTeams)(payload)
    return
  }
  await (clients.sendFeishu ?? defaultSendFeishu)(payload)
}

const attentionPayload = (built) => built?.payload ?? built

const sendAttentionCard = async (card, clients, env) => {
  const post = clients.postAdaptiveCard
  const url = env?.TEAMS_WEBHOOK_URL
  if (!post && !url) return { skipped: true }
  const mentions = [...(card.mentions ?? [])]
  if (post) await post(url, card.body, card.actions ?? [], mentions)
  else await postAdaptiveCard(url, card.body, card.actions ?? [], mentions)
  return { skipped: false }
}

export const deliverOutboxItem = async ({
  item, payload, actions, previous, next, story, health, clients = {}, now,
  mentionDirectory, mentionApproval, env = process.env,
} = {}) => {
  if (!item) throw new Error('deliverOutboxItem requires an outbox item')
  if ((item.kind === 'hourly' || item.kind === 'attention-entry') && item.channel !== 'teams') {
    return receipt(item, { status: 'skipped', reason: 'hourly_teams_only', sent: false })
  }
  if (item.status === 'delivered') {
    return receipt(item, { status: 'success', reason: 'already_delivered', sent: false })
  }
  const built = payload ?? buildDeliveryPayload({
    item, actions, previous, next, story, health, mentionDirectory, mentionApproval,
  })
  if (item.kind === 'hourly' && (item.actionIds ?? []).length === 0) {
    return receipt(item, { status: 'skipped', reason: 'no_material_delta', sent: false, payload: built })
  }
  try {
    if (item.kind === 'attention-entry') {
      if (built?.deliveryBlocked === true) {
        return receipt(item, {
          status: 'failed', reason: 'required_project_lead_unavailable', sent: false,
          payload: attentionPayload(built), recordedAt: now ?? null,
        })
      }
      const sent = await sendAttentionCard(built, clients, env)
      if (sent.skipped) {
        return receipt(item, {
          status: 'skipped', reason: 'missing_webhook', sent: false, payload: attentionPayload(built),
        })
      }
      return receipt(item, {
        status: 'success', reason: null, sent: true, payload: attentionPayload(built), recordedAt: now ?? null,
      })
    }
    await sendPayload(item, built, clients)
    return receipt(item, { status: 'success', reason: null, sent: true, payload: built, recordedAt: now ?? null })
  } catch (error) {
    return receipt(item, { ...classifyError(error), payload: attentionPayload(built), recordedAt: now ?? null })
  }
}
