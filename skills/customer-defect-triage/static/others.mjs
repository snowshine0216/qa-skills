import { escape } from './render-shell.mjs'

const rowHtml = (row) => `<article class="others-row" data-issue="${escape(row.issueKey)}">
  <div class="others-identity">
    <a href="${escape(row.jiraUrl)}" target="_blank" rel="noreferrer"><span class="issue-key">${escape(row.issueKey)}</span> <span class="sr-only">(opens in a new tab)</span></a>
    <span class="others-type">${escape(row.issueType)}</span>
    <p class="summary">${escape(row.summary)}</p>
  </div>
  <div class="others-assessment">
    <p class="others-verdict" data-scope-verdict="${escape(row.scopeAssessment.verdict)}">${escape(row.scopeVerdict)}</p>
    <p class="others-reason">${escape(row.scopeReason)}</p>
  </div>
</article>`

export const renderOthers = (triage) => `<section class="others-section" aria-labelledby="others-heading">
  <div class="others-heading"><h2 id="others-heading">Others</h2>
    <p class="hint">Customer issues outside managed scope or awaiting ownership evidence. Excluded from active triage counts and assignment.</p>
  </div>
  <div class="others-board">${(triage.othersRows ?? []).map(rowHtml).join('') ||
    '<p class="empty">No out-of-scope or unclear customer issues match the current filters.</p>'}</div>
</section>`
