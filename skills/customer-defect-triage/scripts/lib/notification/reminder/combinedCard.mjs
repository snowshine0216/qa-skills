import { actionOpenUrl, textBlock } from '../../../../../../lib/teams/adaptive-cards.mjs'
import { buildAdaptiveCardPayload, estimatePayloadSize } from '../../../../../../lib/teams/client.mjs'
import { noProgressSection } from '../../snapshot/reminder.mjs'
import { noProgressLink } from '../../view/noProgress.mjs'
import { humanReviewLink } from '../../view/humanReview.mjs'
import { plainReminderText } from './reviewFields.mjs'

const MAX_BYTES = 28_000
const PREVIEW_LIMIT = 20
const clip = (value, limit) => String(plainReminderText(value) ?? '').slice(0, limit)
const displayDate = (value) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value))
const payloadOf = (body, actions) => buildAdaptiveCardPayload(body, actions, [])
const issuePreview = (row) => textBlock(`${clip(row.issueKey, 80)} — ${clip(row.summary, 240)}\n${
  clip(row.schedulingExplanation ?? 'Human review · no accepted AI proposal; human scheduling review required', 600)}`).build()
const omittedBlock = (count) => count > 0
  ? [textBlock(`${count} more scheduling issues · open all scheduling details below.`).subtle().build()] : []
const sectionKeys = ({ queue, snapshot }) => queue === 'no-progress'
  ? noProgressSection(snapshot).rows.map((row) => row.issueKey)
  : snapshot.humanReview.map((row) => row.issueKey)
const sectionsOf = (sections) => ({
  progress: sections.find((item) => item.queue === 'no-progress'),
  review: sections.find((item) => item.queue === 'human-review'),
})
const actionsOf = ({ review, progress }, base) => [
  ...(review ? [actionOpenUrl(`Open all ${review.snapshot.humanReview.length} scheduling issues`,
    new URL(humanReviewLink({ snapshot: review.snapshot.id }), base).toString()).build()] : []),
  ...(progress ? [actionOpenUrl(`Open all ${noProgressSection(progress.snapshot).rows.length} no-progress issues`,
    new URL(noProgressLink({ snapshot: progress.snapshot.id }), base).toString()).build()] : []),
]
const bodyOf = ({ review, progress }, snapshot, nextAt, uniqueCount, shown) => [
  textBlock(review ? 'Needs AI or human schedule' : 'No progress ≥14 days').bold().large().build(),
  textBlock(`As of ${displayDate(snapshot.asOf)} · next reminder ${displayDate(nextAt)} (Asia/Shanghai)`).subtle().build(),
  ...(review ? [textBlock(`Needs AI or human schedule · ${review.snapshot.humanReview.length} issues`).bold().build(),
    ...review.snapshot.humanReview.slice(0, shown).map(issuePreview),
    ...omittedBlock(review.snapshot.humanReview.length - shown)] : []),
  ...(progress ? [textBlock(`No progress ≥14 days · ${noProgressSection(progress.snapshot).rows.length} issues`).bold().build()] : []),
  textBlock(`${uniqueCount} unique issues in enabled reminder sections`).subtle().build(),
]

export const buildCombinedReminderCard = ({ sections, operationalBaseUrl, nextAt }) => {
  if (!sections.length || new Set(sections.map((section) => section.snapshot.id)).size !== 1) {
    throw new Error('reminder_snapshot_mismatch')
  }
  if (!operationalBaseUrl) throw new Error('reminder_link_configuration_required')
  const queues = sectionsOf(sections)
  const actions = actionsOf(queues, operationalBaseUrl)
  const uniqueCount = new Set(sections.flatMap(sectionKeys)).size
  const limit = Math.min(PREVIEW_LIMIT, queues.review?.snapshot.humanReview.length ?? 0)
  for (let shown = limit; shown >= 0; shown -= 1) {
    const body = bodyOf(queues, sections[0].snapshot, nextAt, uniqueCount, shown)
    const payload = payloadOf(body, actions)
    if (estimatePayloadSize(payload) < MAX_BYTES) return { body, actions, mentions: [], payload }
  }
  throw new Error('reminder_card_too_large')
}
