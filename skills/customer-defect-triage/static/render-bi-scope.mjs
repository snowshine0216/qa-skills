import { issueTypeHtml } from './issue-type.mjs'
import { escape } from './render-shell.mjs'

export function biScopeHtml(row) {
  if (!row.scopeAssessment) return ''
  return `${issueTypeHtml(row)}
    <p class="meta" data-scope-verdict="${escape(row.scopeAssessment.verdict)}">${escape(row.scopeAssessment.verdict)} · ${escape(row.scopeAssessment.reason)}</p>`
}
