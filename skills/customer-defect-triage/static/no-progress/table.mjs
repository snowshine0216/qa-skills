import { escape, safeUrl } from './format.mjs'

const processorTokens = (row) => {
  if (!Array.isArray(row.labelProcessors)) return '<span class="muted">Processor label evidence unavailable (unknown)</span>'
  const labels = [...new Set(row.labelProcessors.flatMap((processor) => processor.labels))]
  return labels.length ? `<div class="label-stack">${labels.map((label) => `<span class="label-token">${escape(label)}</span>`).join('')}</div>`
    : '<span class="muted">No recognized QE label</span>'
}
const assigneeCell = (row) => `<span class="assignee">${escape(row.currentAssignee?.displayName || row.currentAssignee?.accountId || 'Unassigned')}</span>
  <span class="qe-confirmed">Confirmed QE · ${escape(row.responsibleQe?.displayName || '—')}</span>`
const issueLink = (row) => {
  const url = safeUrl(row.jiraUrl)
  return url ? `<a class="issue-key" data-issue-key href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(row.issueKey)}</a>`
    : `<span class="issue-key" data-issue-key title="Jira issue URL unavailable">${escape(row.issueKey)}</span>`
}
const progress = (row) => `<div class="progress"><strong>${escape(row.inactivityDays)}d</strong>
  <time datetime="${escape(row.lastMeaningfulProgressAt)}">${escape(row.lastMeaningfulProgressAt?.slice(0, 10) || '—')}</time></div>`
const attributes = (row) => `data-row-key="${escape(row.issueKey)}" data-search="${escape(`${row.issueKey} ${row.summary ?? ''}`.toLowerCase())}"`
const rowHtml = (row) => `<tr ${attributes(row)}><td>${issueLink(row)}</td>
  <td><div class="summary">${escape(row.summary || '—')}</div></td><td>${assigneeCell(row)}</td>
  <td>${processorTokens(row)}</td><td>${progress(row)}</td></tr>`
const mobileRowHtml = (row) => `<article class="mobile-row" ${attributes(row)}>
  <div class="mobile-top">${issueLink(row)}${progress(row)}</div><div class="summary">${escape(row.summary || '—')}</div>
  <div class="mobile-meta"><div><span class="cell-title">Current assignee / confirmed QE</span>${assigneeCell(row)}</div>
  <div><span class="cell-title">Processor labels</span>${processorTokens(row)}</div></div></article>`

export const tableHtml = (rows, caption) => `<div class="table-wrap"><table class="issue-table">
  <caption class="sr-only">${escape(caption)}</caption><thead><tr>${['Issue', 'Summary', 'Current assignee / confirmed QE',
  'Processor labels', 'Days / last meaningful progress'].map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(rowHtml).join('')}</tbody></table></div><div class="mobile-rows">${rows.map(mobileRowHtml).join('')}</div>`
