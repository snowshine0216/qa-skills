// Pure: build a Feishu interactive card for QA daily summaries
export function buildFeishuQaSummaryCard({ date, totalIssues, resolved, newDefects, rcaCount }) {
  const trend = newDefects > resolved ? 'increasing' : 'improving'
  const trendColor = newDefects > resolved ? 'red' : 'green'

  const elements = [
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**Total Issues**\n${totalIssues}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**Resolved**\n${resolved}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**New Defects**\n${newDefects}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**RCA Completed**\n${rcaCount}` } },
      ],
    },
    {
      tag: 'note',
      elements: [
        { tag: 'plain_text', content: `Defect trend: ${trend}` },
      ],
    },
  ]

  const header = {
    title: { tag: 'plain_text', content: `QA Summary — ${date}` },
    template: trendColor,
  }

  return { header, elements }
}

// Pure: build a Feishu interactive card for a per-feature QA summary publication
export function buildFeishuQaSummaryPublishedCard({ featureKey, confluenceUrl, finalPath }) {
  const hasUrl = confluenceUrl && confluenceUrl !== 'none' && confluenceUrl !== ''
  const elements = [
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**Feature**\n${featureKey}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**Status**\nPublished` } },
      ],
    },
    ...(hasUrl ? [{
      tag: 'div',
      fields: [{ is_short: false, text: { tag: 'lark_md', content: `**Confluence**\n${confluenceUrl}` } }],
    }] : []),
  ]
  const header = {
    title: { tag: 'plain_text', content: `📊 QA Summary Published — ${featureKey}` },
    template: 'green',
  }
  return { header, elements }
}
