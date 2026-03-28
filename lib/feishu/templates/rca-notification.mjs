// Pure: build a Feishu interactive card for RCA notifications
// Returns Feishu card JSON (elements array)
export function buildFeishuRcaCard({ title, issues }) {
  const elements = [
    {
      tag: 'div',
      text: { tag: 'lark_md', content: `**${title}**` },
    },
    { tag: 'hr' },
    ...issues.flatMap(buildIssueElements),
  ]

  const header = {
    title: { tag: 'plain_text', content: title },
    template: 'blue',
  }

  return { header, elements }
}

function buildIssueElements(issue) {
  const assigneeText = issue.assignee ? `<at id=${issue.assignee}></at>` : 'Unassigned'

  return [
    {
      tag: 'div',
      text: { tag: 'lark_md', content: `**${issue.issueKey}**` },
    },
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**Root Cause**\n${issue.rootCause}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**Impact**\n${issue.impact}` } },
        { is_short: false, text: { tag: 'lark_md', content: `**Recommendation**\n${issue.recommendation}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**Assignee**\n${assigneeText}` } },
      ],
    },
    {
      tag: 'action',
      actions: [
        {
          tag: 'button',
          text: { tag: 'plain_text', content: `View ${issue.issueKey} in Jira` },
          url: issue.jiraUrl,
          type: 'default',
        },
      ],
    },
    { tag: 'hr' },
  ]
}
