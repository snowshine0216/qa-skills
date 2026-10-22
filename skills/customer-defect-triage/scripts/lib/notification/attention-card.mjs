import { attentionFacts, attentionTitle } from './attention-fields.mjs'
import { textBlock } from '../../../../../lib/teams/adaptive-cards.mjs'
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { ATTENTION } from '../view/constants.mjs'
import { issueKindLabel } from '../view/issue-kind.mjs'
import { buildTriageRow } from '../view/row.mjs'
import { resolveAttentionMentionRouting } from './mention-directory.mjs'

const KICKER = `${ATTENTION} · entered`

const mentionBlock = (mentions) => mentions.length === 0
  ? null
  : textBlock(`Mentions: ${mentions.map((mention) => mention.text).join(' ')}`).build()

const incompleteRoutingBlock = (routing) => routing.complete ? null
  : textBlock(`Required project lead mention unavailable (${routing.reason}); this alert was not sent.`)
    .attention().build()

export const buildAttentionCard = ({
  row, directory, approval, jiraBaseUrl,
} = {}) => {
  const view = buildTriageRow(row, jiraBaseUrl)
  const routing = resolveAttentionMentionRouting({ row, directory, approval })
  const mentions = routing.mentions
  const body = [
    textBlock(issueKindLabel(row)).bold().attention().large().build(),
    textBlock(KICKER).subtle().small().build(),
    textBlock(attentionTitle(view)).bold().build(),
    attentionFacts(view, row),
    mentionBlock(mentions),
    incompleteRoutingBlock(routing),
  ].filter(Boolean)
  const actions = []
  return Object.freeze({
    body: Object.freeze(body),
    actions: Object.freeze(actions),
    mentions: Object.freeze(mentions),
    deliveryBlocked: !routing.complete,
    payload: buildAdaptiveCardPayload(body, actions, mentions),
  })
}
