import { assignControls, comparisonCopy, formatWhen, OVERRIDE_REASONS } from './state.mjs'
import { latestStatusDialogHtml, latestStatusHtml } from './render-latest-status.mjs'
import { escape, optionHtml } from './render-shell.mjs'

const COLUMNS = [
  ['issue', 'Issue / company'],
  ['scope', 'Key / project'],
  ['status', 'Priority / status'],
  ['assignee', 'Current assignee'],
  ['comment', 'Latest comment'],
  ['update', 'Last update'],
  ['proposal', 'AI proposal'],
  ['action', 'Action'],
]

const processorName = (item, names) =>
  names?.[item.accountId] || item.name || item.accountId

const processorHtml = (item, names) => `
  <li data-processor="${escape(item.accountId)}">
    <span>${escape(processorName(item, names))}</span>
    ${(item.reasons ?? []).map((reason) => `<span class="reason">${escape(reason)}</span>`).join('')}
  </li>
`

const commentHtml = (comment) => {
  if (comment?.copy === 'No comments yet') {
    return `<p>No comments yet</p><p class="meta">${escape(formatWhen(comment.createdAt))}</p>`
  }
  const tagged = (comment?.taggedDisplayNames ?? []).filter(Boolean)
  return `<p class="excerpt">${escape(comment?.excerpt ?? '—')}</p>
    <p class="meta">Author ${escape(comment?.authorDisplayName ?? '—')} · ${escape(formatWhen(comment?.at))}</p>
    ${tagged.length ? `<p class="meta">Tagged ${escape(tagged.join(', '))}</p>` : ''}`
}

const provenanceHtml = (row) => {
  const command = row.assignmentCommand
  if (command?.state === 'requested') {
    return `<p class="state">Assigning in Jira…</p>
      <p data-field="selected-account" data-account="${escape(command.selectedAccountId)}">Pending ${escape(command.selectedAccountId)}</p>`
  }
  if (command?.state !== 'completed') return ''
  const name = command.recordedOperator?.displayName ?? command.recordedOperator?.accountId ?? 'unknown'
  const compared = comparisonCopy(row)
  return `<p class="badge">Human assigned</p>
    <p>Recorded operator: ${escape(name)} · ${escape(formatWhen(command.completedAt))}</p>
    ${compared ? `<p class="compare">${escape(compared)}</p>` : ''}`
}

const actionHtml = (row, roster, operator, draft) => {
  const controls = assignControls({ row, operator, draft, roster })
  return `
    <label>
      <span class="cell-label">QE</span>
      <select data-field="assignee-select" aria-label="QE" ${controls.selectDisabled ? 'disabled' : ''}>
        <option value="">Select QE</option>
        ${(roster ?? []).map((item) => optionHtml(item.accountId, item.displayName, item.accountId === controls.selected)).join('')}
      </select>
    </label>
    ${controls.override ? `<label>
      <span class="cell-label">Override reason</span>
      <select data-field="override-reason" aria-label="Override reason">
        <option value="">Select reason</option>
        ${OVERRIDE_REASONS.map(([value, label]) => optionHtml(value, label, draft?.overrideReason === value)).join('')}
      </select>
    </label>` : ''}
    <button type="button" data-action="assign" ${controls.disabled ? 'disabled' : ''}>${escape(controls.label)}</button>
    ${controls.reason ? `<p class="hint" data-assignment-policy="${escape(controls.code ?? '')}">${escape(controls.reason)}</p>` : ''}
    ${draft?.error ? `<p class="error">${escape(draft.error)}</p><button type="button" data-action="refresh">Refresh</button>` : ''}
  `
}

const cell = (field, label, inner, attrs = '') =>
  `<div class="cell" data-field="${field}" data-label="${escape(label)}" ${attrs}><span class="cell-label">${escape(label)}</span>${inner}</div>`

const keyTrail = (row) => {
  const origin = row.originIssueKey ?? row.issueKey
  const current = row.currentIssueKey ?? row.issueKey
  return origin && current && origin !== current ? `${origin} → ${current}` : current
}

const assigneeLabel = (assignee) => {
  if (!assignee?.accountId) return 'Unassigned'
  return assignee.displayName || assignee.accountId.slice(0, 12)
}

export const renderRow = (row, roster, operator, draft) => {
  const assignee = row.currentAssignee
  const names = row.identityNames
  return `<article class="issue-row" data-issue="${escape(row.issueKey)}">
    ${cell('issue', 'Issue / company', `
      <a href="${escape(row.jiraUrl)}" target="_blank" rel="noreferrer"><span class="issue-key">${escape(row.issueKey)}</span> <span class="sr-only">(opens in a new tab)</span></a>
      <p class="company">${escape(row.company ?? '—')}</p>
      <p class="summary">${escape(row.summary ?? '')}</p>
      <p class="category">${escape(row.membershipLabel ?? row.category ?? '')}</p>
    `)}
    ${cell('scope', 'Key / project', `
      <p data-field="key-trail">${escape(keyTrail(row))}</p>
      <p>${escape(row.projectName ?? row.projectKey ?? '—')}</p>
      <p>${escape(row.affectedCustomers ?? '—')}</p>
    `)}
    ${cell('status', 'Priority / status', `
      <p>${escape(row.priority ?? '—')}</p>
      <p>${escape(row.status ?? '—')}</p>
      ${latestStatusHtml(row)}
      <p>${escape(row.processingLabel ?? '')}</p>
      <ul class="processors">${(row.processedBy ?? []).map((item) => processorHtml(item, names)).join('')}</ul>
    `)}
    ${cell('assignee', 'Current assignee', `
      <p>${escape(assigneeLabel(assignee))}${assignee?.team ? ` · ${escape(assignee.team)}` : ''}</p>
      ${provenanceHtml(row)}
    `, `data-account="${escape(assignee?.accountId ?? '')}"`)}
    ${cell('comment', 'Latest comment', commentHtml(row.latestComment))}
    ${cell('update', 'Last update', `<time datetime="${escape(row.lastUpdate?.at ?? '')}" title="${escape(row.lastUpdate?.at ?? '')}">${escape(formatWhen(row.lastUpdate?.at))}</time>`)}
    ${cell('proposal', 'AI proposal', `<p>${escape(row.proposal?.copy ?? 'No proposal')}</p>`)}
    ${cell('action', 'Action', actionHtml(row, roster, operator, draft))}
  </article>`
}

const filterOptions = (values, current) => ['', ...values].map((value) =>
  optionHtml(value, value || 'All', value === current)).join('')

const emptyBoard = '<p class="empty">No rows match the current filters.</p>'

const summaryHeading = (card) => card.key === 'No progress ≥14 days'
  ? `<a href="/?view=no-progress" data-view-link="no-progress">${escape(card.label)}</a>`
  : escape(card.label)

const countOf = (summaries, key) => summaries?.[key]?.count ?? 0

const fallbackStrip = (triage) => [
  { key: 'All tickets', label: 'All tickets', count: triage.totalCount ?? 0 },
  { key: 'Escalated', label: 'Escalated', count: countOf(triage.summaries, 'Escalated') },
  { key: 'Needs AI or human schedule', label: 'Needs AI or human schedule', count: triage.attentionCount ?? 0 },
  { key: 'Unscheduled · AI proposed', label: 'AI proposed', count: countOf(triage.summaries, 'Unscheduled · AI proposed') },
  { key: 'Unscheduled · Needs human review', label: 'Needs Human review', count: countOf(triage.summaries, 'Unscheduled · Needs human review') },
  { key: 'No progress ≥14 days', label: 'No progress ≥14 days', count: countOf(triage.summaries, 'No progress ≥14 days') },
]

const cardsOf = (triage) => triage.metricStrip ?? fallbackStrip(triage)

const renderMetricStrip = (triage) => cardsOf(triage).map((card) => `
    <article data-summary="${escape(card.key)}">
      <h2>${summaryHeading(card)}</h2>
      <p class="count">${escape(card.count)}</p>
    </article>
  `).join('')

const renderRows = (rows, roster, operator, drafts) =>
  (rows ?? []).map((row) => renderRow(row, roster, operator, drafts?.[row.issueKey])).join('')

const renderBoard = (triage, operator, drafts) => {
  const attention = triage.attentionRows ?? []
  const other = triage.otherRows ?? []
  if (!attention.length) return renderRows(triage.rows, triage.roster, operator, drafts) || emptyBoard
  return `<h2 class="board-section">Needs AI or human schedule</h2>
    ${renderRows(attention, triage.roster, operator, drafts)}
    <h2 class="board-section">Other tickets</h2>
    ${renderRows(other, triage.roster, operator, drafts)}`
}

export const renderLive = ({ triage, layout, filters, operator, drafts }) => `
  <section class="summaries" aria-label="Active triage summaries">
    ${renderMetricStrip(triage)}
  </section>
  <section class="processing" aria-label="Processing aggregate">
    <p data-processing="processed">Processed by QE <span>${escape(triage.processingAggregate?.processed ?? 0)}</span></p>
    <p data-processing="none">No QE processing observed <span>${escape(triage.processingAggregate?.noProcessingObserved ?? 0)}</span></p>
    <p data-processing="unresolved">Processing evidence incomplete <span>${escape(triage.processingAggregate?.unresolved ?? 0)}</span></p>
    <p data-processing="multi">Multi-QE <span>${escape(triage.processingAggregate?.multiQe ?? 0)}</span></p>
    <p class="hint">Comment authors missing or roster match could not be evaluated — not Jira status.</p>
  </section>
  <form class="filters" aria-label="Live filters">
    <label>Search <input name="q" type="search" aria-label="Search" value="${escape(filters.q)}"></label>
    <label>Project <select name="project" aria-label="Project">${filterOptions(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'], filters.project)}</select></label>
    <label>Priority <select name="priority" aria-label="Priority">${filterOptions(['Highest', 'High', 'Medium', 'Low'], filters.priority)}</select></label>
    <label>Status <select name="status" aria-label="Status">${filterOptions(['Open', 'In Progress', 'Assignment reconciliation', 'Recently assigned'], filters.status)}</select></label>
    <label>Last update <input name="updated" type="date" aria-label="Last update" value="${escape(filters.updated)}"></label>
    <label>Category
      <select name="category" aria-label="Category">
        ${['', 'Escalated', 'Unscheduled · AI proposed', 'Unscheduled · Needs human review', 'Not active triage', 'Moved out of five projects']
          .map((value) => optionHtml(value, value || 'All', value === (filters.category ?? ''))).join('')}
      </select>
    </label>
    <label>Processing
      <select name="processing" aria-label="Processing">
        ${[['all', 'All tickets'], ['live', 'Active triage only'], ['processed', 'Has rostered QE comment'], ['none', 'No rostered QE comment'], ['unseen', 'No user has processed'], ['unresolved', 'Processing evidence incomplete']]
          .map(([value, label]) => optionHtml(value, label, (filters.processing || 'all') === value)).join('')}
      </select>
    </label>
  </form>
  <div class="triage-board" data-layout="${escape(layout)}">
    <div class="grid-header" data-grid-header>
      ${COLUMNS.map(([, label]) => `<span>${escape(label)}</span>`).join('')}
    </div>
    ${renderBoard(triage, operator, drafts)}
  </div>
  ${latestStatusDialogHtml()}
`
