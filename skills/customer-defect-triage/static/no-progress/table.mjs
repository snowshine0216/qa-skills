import { escape } from '../render-shell.mjs'
import { formatWhen, toSearch } from '../state.mjs'

const processorLabels = (row) => {
  if (!Array.isArray(row.labelProcessors)) return '<p class="meta">Processor label evidence unavailable (unknown)</p>'
  const labels = row.labelProcessors.map((processor) =>
    `<div class="np-processor"><span>${escape(processor.displayName)}</span><div>${processor.labels.map((label) => `<span class="np-processor-label">${escape(label)}</span>`).join('')}</div></div>`).join('')
  return `<div class="np-labels"><p class="meta">QE processor labels</p>${labels || 'No recognized processor label'}</div>`
}

const rowHtml = (row) => `<tr>
  <td data-label="Issue"><a data-issue-key href="${escape(row.jiraUrl)}" target="_blank" rel="noopener noreferrer">${escape(row.issueKey)}</a><p>${escape(row.summary || '—')}</p></td>
  <td data-label="Responsible QE">${escape(row.responsibleQe?.displayName ?? 'QE not assigned')}<p class="meta">Current assignee: ${escape(row.currentAssignee?.displayName || row.currentAssignee?.accountId || 'Unassigned')}</p>${processorLabels(row)}</td>
  <td data-label="Inactivity"><strong>${escape(row.inactivityDays)} days</strong></td>
  <td data-label="Last meaningful progress"><time datetime="${escape(row.lastMeaningfulProgressAt)}">${escape(formatWhen(row.lastMeaningfulProgressAt))}</time></td>
</tr>`

export const tableHtml = (rows, caption) => `<table class="np-table"><caption class="sr-only">${escape(caption)}</caption>
  <thead><tr><th scope="col">Issue / summary</th><th scope="col">Responsible QE / processor labels</th><th scope="col">Inactivity</th><th scope="col">Last meaningful progress</th></tr></thead>
  <tbody>${rows.map(rowHtml).join('')}</tbody></table>`

export const pagesHtml = (group, filters, position) => {
  const from = group.matchingCount ? (group.page - 1) * group.pageSize + 1 : 0
  const to = Math.min(group.page * group.pageSize, group.matchingCount)
  const pageLink = (page, label) => `<a data-view-link href="${escape(`/${toSearch({ ...filters, page })}`)}">${label}</a>`
  return `<nav class="np-pages" aria-label="${escape(group.displayName)} pagination ${position}">
    <span>Showing ${from}–${to} of ${group.matchingCount} matching issues</span>
    <span>Page ${group.page} of ${group.pages}</span>
    ${group.page > 1 ? pageLink(group.page - 1, 'Previous page') : ''}
    ${group.page < group.pages ? pageLink(group.page + 1, 'Next page') : ''}</nav>`
}
