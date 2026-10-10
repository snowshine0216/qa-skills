import { escape } from './render-shell.mjs'

export function biScopeHtml(row) {
  if (!row.scopeAssessment) return ''
  return `<p data-issue-type>${escape(row.issueType)}</p>
    <p class="meta" data-scope-verdict="${escape(row.scopeAssessment.verdict)}">${escape(row.scopeAssessment.verdict)} · ${escape(row.scopeAssessment.reason)}</p>`
}
