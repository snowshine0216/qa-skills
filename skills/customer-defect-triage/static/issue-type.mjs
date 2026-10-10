import { escape } from './render-shell.mjs'

export function issueTypeHtml(row) {
  const kind = row.customerIssueKind === 'enhancement' ? ' · Customer enhancement' : ''
  return `<p data-issue-type>${escape(row.issueType)}${kind}</p>`
}
