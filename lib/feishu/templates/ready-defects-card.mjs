const RISK_COLOR = { Critical: 'red', High: 'orange', Medium: 'yellow', Low: 'green' }

// Pure: build a Feishu interactive card for a ready-defects aggregate summary
export function buildReadyDefectsCard({ defects, priority, runKey, reportPath, jiraBaseUrl }) {
  const color = RISK_COLOR[priority] ?? 'grey'
  const total = defects.length

  const elements = [
    {
      tag: 'div',
      text: {
        tag: 'lark_md',
        content: `**Run:** ${runKey} | **Defects Analyzed:** ${total} | **Top Risk:** ${priority}`,
      },
    },
    { tag: 'hr' },
    ...defects.map((d) => ({
      tag: 'div',
      fields: [
        {
          is_short: true,
          text: {
            tag: 'lark_md',
            content: `**Issue**\n[${d.issueKey}](${jiraBaseUrl}/browse/${d.issueKey})`,
          },
        },
        {
          is_short: true,
          text: { tag: 'lark_md', content: `**Status**\n${d.status ?? 'Open'}` },
        },
        {
          is_short: false,
          text: { tag: 'lark_md', content: `**Summary**\n${d.summary ?? '—'}` },
        },
      ],
    })),
    { tag: 'hr' },
    {
      tag: 'div',
      text: {
        tag: 'lark_md',
        content: `**Full Report:** \`${reportPath}\``,
      },
    },
  ]

  const header = {
    title: { tag: 'plain_text', content: `Ready Defects — ${priority} Risk Alert` },
    template: color,
  }

  return { header, elements }
}
