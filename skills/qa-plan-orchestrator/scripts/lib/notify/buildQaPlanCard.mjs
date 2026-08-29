import { textBlock, factSet, actionOpenUrl } from '../../../../../lib/teams/adaptive-cards.mjs'
import { buildCapabilityPendingReviewNoticeText } from '../capability/capabilityPendingReviewNotice.mjs'
import { formatWarnFindingsCardText } from './promotedWarnFindings.mjs'

function warnFindingsBlocks(warnFindings) {
  if (!Array.isArray(warnFindings) || warnFindings.length === 0) return []
  return [textBlock(formatWarnFindingsCardText(warnFindings)).warning().bold().build()]
}

// Pure: build an Adaptive Card body + actions for a QA plan Teams notification.
// Item 5.5: `pendingReview` renders as its OWN dedicated warning TextBlock —
// never relying on `summaryContent.slice(0, 500)` happening to still contain
// the notice by the time it is truncated.
export function buildQaPlanCard({ issueKey, summaryContent, planUrl, scenarioCount, pendingReview = null, warnFindings = [] }) {
  const body = [
    textBlock(`QA Plan Ready — ${issueKey}`).bold().accent().build(),
    textBlock(summaryContent.slice(0, 500)).build(),
    factSet().add('Issue', issueKey).add('Scenarios', String(scenarioCount ?? '—')).build(),
    ...warnFindingsBlocks(warnFindings),
    ...(pendingReview ? [textBlock(buildCapabilityPendingReviewNoticeText(pendingReview, issueKey)).warning().bold().build()] : []),
  ]
  const actions = planUrl ? [actionOpenUrl('View QA Plan', planUrl).build()] : []
  return { body, actions, mentionEntities: [] }
}
