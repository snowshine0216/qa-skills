import { textBlock, factSet, actionOpenUrl, TextColor } from '../adaptive-cards.mjs'
import { createMentionEntity, mentionText } from '../mentions.mjs'

// Pure: build a Teams RCA notification card
// Accepts 1..N issues — all rendered in a single card
export function buildRcaCard({ title, issues }) {
  const mentionEntities = issues
    .filter((i) => i.assignee)
    .map((i) => createMentionEntity(i.assignee, i.assignee))

  const body = [
    textBlock(title).bold().accent().build(),
    ...issues.flatMap((issue) => buildIssueBlock(issue)),
  ]

  const actions = issues.map((issue) =>
    actionOpenUrl(`View ${issue.issueKey} in Jira`, issue.jiraUrl).build()
  )

  return { body, actions, mentionEntities }
}

function buildIssueBlock(issue) {
  const assigneeText = issue.assignee
    ? `Assignee: ${mentionText(issue.assignee)}`
    : 'Assignee: Unassigned'

  return [
    textBlock(issue.issueKey).bold().build(),
    factSet()
      .add('Root Cause', issue.rootCause)
      .add('Impact', issue.impact)
      .add('Recommendation', issue.recommendation)
      .build(),
    textBlock(assigneeText).subtle().small().build(),
  ]
}
