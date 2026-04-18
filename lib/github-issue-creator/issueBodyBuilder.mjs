// Pure: format one parsed suggestion into { title, body, labels } ready for `gh issue create`.

const TITLE_MAX = 70

export function buildIssueBody(suggestion, runContext) {
  const rawTitle = suggestion.meta.suggested_issue_title || suggestion.title
  const title = rawTitle.length > TITLE_MAX ? rawTitle.slice(0, TITLE_MAX - 1) + '…' : rawTitle

  const body = [
    `**Source:** qa-browser-test run \`${runContext.runId}\``,
    `**Report:** \`${runContext.runReportRelPath}\``,
    `Category: ${suggestion.meta.category}`,
    `Severity: ${suggestion.meta.severity}`,
    '',
    '---',
    '',
    suggestion.body.trim(),
    '',
    '*Filed automatically by `qa-browser-test` Stage 11.*',
  ].join('\n')

  const labels = [
    'enhancement',
    `category/${suggestion.meta.category}`,
    `severity/${suggestion.meta.severity}`,
  ]

  return { title, body, labels }
}
