import { actionOpenUrl, textBlock } from '../../../../../../lib/teams/adaptive-cards.mjs'
import { buildAdaptiveCardPayload, estimatePayloadSize } from '../../../../../../lib/teams/client.mjs'
import { noProgressSection } from '../../snapshot/reminder.mjs'
import { buildNoProgressReminderCard } from './card.mjs'
import { humanReviewLink } from '../../view/humanReview.mjs'

export const buildCombinedReminderCard = ({ sections, operationalBaseUrl, nextAt }) => {
  if (new Set(sections.map((section) => section.snapshot.id)).size !== 1) throw new Error('reminder_snapshot_mismatch')
  const progress = sections.find((item) => item.queue === 'no-progress')
  const review = sections.find((item) => item.queue === 'human-review')
  const base = progress ? buildNoProgressReminderCard({ snapshot: noProgressSection(progress.snapshot),
    operationalBaseUrl, nextAt }) : null
  const keys = sections.flatMap(({ queue, snapshot }) => queue === 'no-progress'
    ? noProgressSection(snapshot).rows.map((row) => row.issueKey)
    : snapshot.humanReview.map((row) => row.issueKey))
  const body = base ? [...base.body] : [textBlock('Needs human review').bold().large().build(),
    textBlock(`As of ${review.snapshot.asOf} · next reminder ${nextAt} (Asia/Shanghai)`).subtle().build()]
  body.push(textBlock(`${new Set(keys).size} unique issues in enabled reminder sections`).bold().build())
  const actions = base ? [...base.actions] : []
  if (review) {
    body.push(textBlock(`Needs human review · ${review.snapshot.humanReview.length} issues`).bold().build())
    actions.push(actionOpenUrl(`Review all ${review.snapshot.humanReview.length} issues`,
      new URL(humanReviewLink({ snapshot: review.snapshot.id }), operationalBaseUrl).toString()).build())
  }
  const payload = buildAdaptiveCardPayload(body, actions, [])
  if (estimatePayloadSize(payload) > 28_000) throw new Error('reminder_card_too_large')
  return { body, actions, mentions: [], payload }
}
