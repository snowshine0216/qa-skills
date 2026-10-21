import { actionOpenUrl, textBlock } from '../../../../../../lib/teams/adaptive-cards.mjs'
import { buildAdaptiveCardPayload, estimatePayloadSize } from '../../../../../../lib/teams/client.mjs'
import { UNASSIGNED } from '../../snapshot/schema.mjs'
import { buildNoProgressView, noProgressLink } from '../../view/noProgress.mjs'

const GROUP_LIMIT = 16
const MAX_BYTES = 28_000
const safeText = (value) => String(value ?? '').replace(/<[^>]*>/g, '').replaceAll('@', '＠').slice(0, 100)
const linkFor = (route, base) => new URL(route, base).toString()
const displayDate = (value) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value))

export const buildNoProgressReminderCard = ({ snapshot, operationalBaseUrl, nextAt } = {}) => {
  if (!snapshot?.id || !operationalBaseUrl) throw new Error('reminder_link_configuration_required')
  const allHref = linkFor(noProgressLink({ snapshot: snapshot.id }), operationalBaseUrl)
  const view = buildNoProgressView(snapshot)
  const shown = view.groups.slice(0, GROUP_LIMIT)
  const remaining = Math.max(0, view.groups.length - shown.length)
  const remainingCount = view.groups.slice(GROUP_LIMIT).reduce((count, group) => count + group.count, 0)
  const body = [
    textBlock('No progress ≥14 days').bold().large().build(),
    textBlock(`As of ${displayDate(snapshot.asOf)} (Asia/Shanghai)`).subtle().build(),
    textBlock(`${view.totalCount} issues · next reminder ${displayDate(nextAt)} Asia/Shanghai`).build(),
    textBlock('QE group counts and oldest inactivity').bold().build(),
    ...shown.map((group) => textBlock(`${safeText(group.displayName)} · ${group.count} issues · oldest ${group.oldestInactivityDays} days`).build()),
    ...(remaining ? [textBlock(`${remaining} remaining QE groups · ${remainingCount} issues are available from the all-groups view.`).build()] : []),
  ]
  const actions = [actionOpenUrl(`Open all ${view.totalCount} issues`, allHref).build(),
    ...shown.map((group) => actionOpenUrl(`Open ${safeText(group.displayName)} (${group.count})`,
      linkFor(noProgressLink({ snapshot: snapshot.id, responsibleQe: group.responsibleQe === UNASSIGNED
        ? UNASSIGNED : group.responsibleQe }), operationalBaseUrl)).build())]
  const payload = buildAdaptiveCardPayload(body, actions, [])
  if (estimatePayloadSize(payload) > MAX_BYTES) throw new Error('reminder_card_too_large')
  return Object.freeze({ body: Object.freeze(body), actions: Object.freeze(actions), mentions: Object.freeze([]), payload })
}
