// Pure: build Feishu interactive card for Jenkins analysis results
export function buildJenkinsAnalysisCard({ overview, topReviewItems = [], reportPath = '', ci = 'unknown', view = 'unknown', runKey = '' }) {
  const hasRegressions = (overview?.realRegressions ?? 0) > 0
  return {
    header: {
      title: { tag: 'plain_text', content: `Jenkins Analysis: ${view}` },
      template: hasRegressions ? 'red' : 'green',
    },
    elements: [
      {
        tag: 'div',
        fields: [
          { is_short: true, text: { tag: 'lark_md', content: `**CI:** ${ci}` } },
          { is_short: true, text: { tag: 'lark_md', content: `**View:** ${view}` } },
          { is_short: true, text: { tag: 'lark_md', content: `**Images Analyzed:** ${overview?.imagesAnalyzed ?? 0}` } },
          { is_short: true, text: { tag: 'lark_md', content: `**Real Regressions:** ${overview?.realRegressions ?? 0}` } },
          { is_short: true, text: { tag: 'lark_md', content: `**Flakes:** ${overview?.flakes ?? 0}` } },
          { is_short: true, text: { tag: 'lark_md', content: `**Needs Review:** ${overview?.needsReview ?? 0}` } },
        ],
      },
      ...(topReviewItems.length > 0 ? [
        { tag: 'hr' },
        { tag: 'div', text: { tag: 'lark_md', content: `**Top items needing review:**\n${topReviewItems.slice(0, 3).map(i => `- ${i.testName}: ${i.reasoning}`).join('\n')}` } },
      ] : []),
      ...(reportPath ? [
        { tag: 'hr' },
        { tag: 'div', text: { tag: 'lark_md', content: `**Report:** ${reportPath}` } },
      ] : []),
    ],
  }
}
