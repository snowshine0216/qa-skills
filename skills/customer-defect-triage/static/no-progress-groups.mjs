import { escape } from './render-shell.mjs'
import { formatWhen, toSearch } from './state.mjs'
import { jqlExportHtml } from './no-progress/jql-export.mjs'
import { pagesHtml, tableHtml } from './no-progress/table.mjs'

const link = (filters, patch) => `/${toSearch({ ...filters, ...patch })}`

const groupHtml = (group, filters, index) => {
  const identity = group.groupId ?? group.responsibleQe
  return `<section class="np-group" role="region" aria-label="${escape(group.displayName)} issues">
  <h3><button type="button" data-owner-identity="${escape(identity)}" data-group-owner="${escape(group.expanded ? '' : identity)}" aria-expanded="${group.expanded}" aria-controls="np-group-${index}" aria-label="${escape(`${group.expanded ? 'Collapse' : 'Expand'} ${group.displayName}`)}">
    <span aria-hidden="true">${group.expanded ? '−' : '+'}</span> ${escape(group.displayName)}
    <span class="np-group-count">${group.count} issues · Oldest ${group.oldestInactivityDays} days</span>
  </button><a class="np-group-link" data-view-link href="${escape(group.href)}">View ${escape(group.displayName)}'s ${group.count} issues</a></h3>
  ${jqlExportHtml(group.jqlExport, `np-jql-group-${index}`, group.displayName)}
  <div id="np-group-${index}"${group.expanded ? '' : ' hidden'}>
    ${group.expanded ? `${pagesHtml(group, filters, 'top')}${tableHtml(group.rows, `${group.displayName} no-progress issues`)}${pagesHtml(group, filters, 'bottom')}` : ''}
  </div>
</section>`
}

const groupingHtml = (filters) => `<nav class="np-grouping" aria-label="Group by"><span>Group by</span>${[
  ['assignee', 'Current QE assignee'], ['processor', 'QE processor labels'],
].map(([groupBy, label]) => `<a data-view-link aria-current="${filters.groupBy === groupBy ? 'page' : 'false'}" href="${escape(link(filters, { groupBy, responsibleQe: '', processorQe: '', page: '' }))}">${label}</a>`).join('')}</nav>`

const detailsHtml = (triage, state) => {
  const selected = triage.groups.some((group) => group.expanded)
  const back = state.responsibleQe || state.processorQe || selected
    ? `<p><a data-view-link href="${escape(link(state, { responsibleQe: '', processorQe: '', page: '' }))}">All matching defects</a></p>` : ''
  if (selected) return back
  return `${back}<section class="np-all" aria-label="All matching defects">
    <h3>${triage.matchingCount} matching defects</h3>
    ${tableHtml(triage.allMatchingRows ?? [], 'All matching no-progress defects')}
  </section>`
}

const groupsHtml = (triage, state, unavailable) => {
  if (unavailable) return '<p role="status">Processor label evidence is unavailable in this retained snapshot. Its processor grouping is unknown. Open the latest complete snapshot to view processor labels.</p>'
  const processor = state.groupBy === 'processor'
  const empty = triage.totalCount && state.q
    ? 'No issues match this search in this snapshot.' : 'No issues meet the lifecycle threshold in this snapshot.'
  return `<p class="meta" role="status">${triage.matchingCount} ${processor ? 'unique matching issues' : 'matching issues'} across ${triage.groups.length} ${processor ? 'processor' : 'owner'} groups</p>
    ${processor ? '<p class="meta">Processor groups may overlap. Overall counts and exports contain each matching issue once.</p>' : ''}
    ${triage.selectedOwnerUnavailable ? '<p role="status">The selected QE has no issues in this snapshot. Choose a group below.</p>' : ''}
    ${triage.groups.length ? triage.groups.map((g, i) => groupHtml(g, state, i)).join('') : `<p>${empty}</p>`}`
}

export const renderNoProgressGroups = (triage, filters) => {
  const groupBy = triage.groupBy ?? filters.groupBy ?? 'assignee'
  const latestHref = triage.latestSnapshotHref ?? link({ view: 'no-progress', groupBy, q: filters.q }, {})
  if (triage.error) return `<section class="np-view"><h2>Snapshot unavailable</h2><p role="status">This snapshot cannot be read. Its original counts and owners are unavailable.</p><a data-view-link href="${escape(latestHref)}">Open latest complete snapshot</a></section>`
  const state = { ...filters, groupBy, snapshot: triage.snapshot?.id }
  const unavailable = groupBy === 'processor' && triage.processorEvidenceAvailable === false
  return `<section class="np-view" aria-labelledby="np-heading">
    <p class="eyebrow">${groupBy === 'processor' ? 'QE processor labels' : 'Confirmed responsible QE'} · Retained snapshot</p>
    <h2 id="np-heading">No progress ≥14 days</h2>
    <p class="no-progress-note">At least 14 × 24 hours since the last meaningful progress in the current open customer-issue lifecycle, including weekends. Cosmetic comments, fetches, notifications and acknowledgements do not reset the clock.</p>
    <div class="np-overview"><strong>${triage.totalCount} issues</strong><span>As of ${escape(formatWhen(triage.snapshot?.asOf))}</span></div>
    ${triage.humanReviewHref ? `<p><a data-view-link href="${escape(triage.humanReviewHref)}">Needs AI or human schedule in this snapshot</a></p>` : ''}
    <p class="meta">Snapshot ${escape(triage.snapshot?.id?.slice(0, 12))} · ${escape(triage.snapshot?.kind)} · This retained view does not change when live data changes.</p>
    ${groupingHtml(state)}
    <form class="np-search" role="search"><label for="np-search">Search issue key or summary</label><div><input id="np-search" type="search" name="q" value="${escape(filters.q)}"><button type="submit">Search</button></div></form>
    ${detailsHtml(triage, state)}
    ${jqlExportHtml(triage.jqlExport, 'np-jql-all', 'All matching issues')}
    <p class="meta">JQL exports include all matching snapshot issues across pages. Jira opens this retained issue set with current details.</p>
    ${groupsHtml(triage, state, unavailable)}
    <p class="meta"><a data-view-link href="${escape(latestHref)}">Open latest complete snapshot</a></p>
  </section>`
}
