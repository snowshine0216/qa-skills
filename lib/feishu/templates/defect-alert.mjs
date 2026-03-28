const PRIORITY_COLOR = { Critical: 'red', High: 'orange', Medium: 'yellow', Low: 'green' }

// Pure: build a Feishu interactive card for defect alerts
export function buildFeishuDefectAlertCard({ defects, priority, jiraBaseUrl }) {
  const color = PRIORITY_COLOR[priority] ?? 'grey'

  const elements = [
    {
      tag: 'div',
      text: { tag: 'lark_md', content: `**${priority} Priority** — ${defects.length} defect(s)` },
    },
    { tag: 'hr' },
    ...defects.map((d) => ({
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**Issue**\n[${d.issueKey}](${jiraBaseUrl}/browse/${d.issueKey})` } },
        { is_short: true, text: { tag: 'lark_md', content: `**Status**\n${d.status ?? 'Open'}` } },
        { is_short: false, text: { tag: 'lark_md', content: `**Summary**\n${d.summary ?? '—'}` } },
      ],
    })),
  ]

  const header = {
    title: { tag: 'plain_text', content: `${priority} Defect Alert` },
    template: color,
  }

  return { header, elements }
}
