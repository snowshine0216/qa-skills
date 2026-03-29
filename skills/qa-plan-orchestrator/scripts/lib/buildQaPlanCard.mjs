import { textBlock, factSet, actionOpenUrl } from '../../../../lib/teams/adaptive-cards.mjs'

// Pure: build an Adaptive Card body + actions for a QA plan Teams notification
export function buildQaPlanCard({ issueKey, summaryContent, planUrl, scenarioCount }) {
  const body = [
    textBlock(`QA Plan Ready — ${issueKey}`).bold().accent().build(),
    textBlock(summaryContent.slice(0, 500)).build(),
    factSet().add('Issue', issueKey).add('Scenarios', String(scenarioCount ?? '—')).build(),
  ]
  const actions = planUrl ? [actionOpenUrl('View QA Plan', planUrl).build()] : []
  return { body, actions, mentionEntities: [] }
}
