import { escape } from './render-shell.mjs'
import { formatWhen, toSearch } from './state.mjs'

const link = (filters, patch) => `/${toSearch({ ...filters, ...patch })}`
const rowHtml = (row) => `<tr>
  <td data-label="Issue"><a data-issue-key href="${escape(row.jiraUrl)}" target="_blank" rel="noopener noreferrer">${escape(row.issueKey)}</a><p>${escape(row.summary || '—')}</p></td>
  <td data-label="Responsible QE">${escape(row.responsibleQe?.displayName ?? 'QE not assigned')}<p class="meta">Current assignee: ${escape(row.currentAssignee?.displayName || row.currentAssignee?.accountId || 'Unassigned')}</p></td>
  <td data-label="Inactivity"><strong>${escape(row.inactivityDays)} days</strong></td>
  <td data-label="Last meaningful progress"><time datetime="${escape(row.lastMeaningfulProgressAt)}">${escape(formatWhen(row.lastMeaningfulProgressAt))}</time></td>
</tr>`

const pagesHtml = (group, filters, position) => {
  const from = group.matchingCount ? (group.page - 1) * group.pageSize + 1 : 0
  const to = Math.min(group.page * group.pageSize, group.matchingCount)
  const pageLink = (page, label) => `<a data-view-link href="${escape(link(filters, { page }))}">${label}</a>`
  return `<nav class="np-pages" aria-label="${escape(group.displayName)} pagination ${position}">
    <span>Showing ${from}–${to} of ${group.matchingCount} matching issues</span>
    <span>Page ${group.page} of ${group.pages}</span>
    ${group.page > 1 ? pageLink(group.page - 1, 'Previous page') : ''}
    ${group.page < group.pages ? pageLink(group.page + 1, 'Next page') : ''}</nav>`
}

const groupHtml = (group, filters, index) => `<section class="np-group" role="region" aria-label="${escape(group.displayName)} issues">
  <h3><button type="button" data-owner-identity="${escape(group.responsibleQe)}" data-group-owner="${escape(group.expanded ? '' : group.responsibleQe)}" aria-expanded="${group.expanded}" aria-controls="np-group-${index}" aria-label="${escape(`${group.expanded ? 'Collapse' : 'Expand'} ${group.displayName}`)}">
    <span aria-hidden="true">${group.expanded ? '−' : '+'}</span> ${escape(group.displayName)}
    <span class="np-group-count">${group.count} issues · Oldest ${group.oldestInactivityDays} days</span>
  </button><a class="np-group-link" data-view-link href="${escape(group.href)}">View ${escape(group.displayName)}'s ${group.count} issues</a></h3>
  <div id="np-group-${index}"${group.expanded ? '' : ' hidden'}>
    ${group.expanded ? `${pagesHtml(group, filters, 'top')}<table class="np-table"><caption class="sr-only">${escape(group.displayName)} no-progress issues</caption><thead><tr><th scope="col">Issue / summary</th><th scope="col">Responsible QE</th><th scope="col">Inactivity</th><th scope="col">Last meaningful progress</th></tr></thead><tbody>${group.rows.map(rowHtml).join('')}</tbody></table>${pagesHtml(group, filters, 'bottom')}` : ''}
  </div>
</section>`

export const renderNoProgressGroups = (triage, filters) => {
  if (triage.error) return `<section class="np-view"><h2>Snapshot unavailable</h2><p role="status">This snapshot cannot be read. Its original counts and owners are unavailable.</p><a data-view-link href="/?view=no-progress">Open latest complete snapshot</a></section>`
  const state = { ...filters, snapshot: triage.snapshot?.id }
  return `<section class="np-view" aria-labelledby="np-heading">
    <p class="eyebrow">Confirmed responsible QE · Retained snapshot</p>
    <h2 id="np-heading">No progress ≥14 days</h2>
    <p class="no-progress-note">At least 14 × 24 hours since the last meaningful progress in the current open customer-issue lifecycle, including weekends. Cosmetic comments, fetches, notifications and acknowledgements do not reset the clock.</p>
    <div class="np-overview"><strong>${triage.totalCount} issues</strong><span>As of ${escape(formatWhen(triage.snapshot?.asOf))}</span></div>
    ${triage.humanReviewHref ? `<p><a data-view-link href="${escape(triage.humanReviewHref)}">Needs AI or human schedule in this snapshot</a></p>` : ''}
    <p class="meta">Snapshot ${escape(triage.snapshot?.id?.slice(0, 12))} · ${escape(triage.snapshot?.kind)} · This retained view does not change when live data changes.</p>
    <form class="np-search" role="search"><label for="np-search">Search issue key or summary</label><div><input id="np-search" type="search" name="q" value="${escape(filters.q)}"><button type="submit">Search</button></div></form>
    <p class="meta" role="status">${triage.matchingCount} matching issues across ${triage.groups.length} owner groups</p>
    ${triage.selectedOwnerUnavailable ? '<p role="status">The selected QE has no issues in this snapshot. Choose an owner below.</p>' : ''}
    ${triage.groups.length ? triage.groups.map((g, i) => groupHtml(g, state, i)).join('') : '<p>No issues meet the lifecycle threshold in this snapshot.</p>'}
    <p class="meta"><a data-view-link href="/?view=no-progress">Open latest complete snapshot</a></p>
  </section>`
}
