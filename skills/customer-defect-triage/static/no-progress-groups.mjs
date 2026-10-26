import { escape } from './no-progress/format.mjs'
import { toSearch } from './state.mjs'
import { exportActions, queryPanel } from './no-progress/jql-export.mjs'
import { tableHtml } from './no-progress/table.mjs'

const groupHtml = (group, index) => {
  const id = `np-query-${index}`, sectionId = `qe-${index}`
  return `<section class="qe-section" id="${sectionId}" data-section="${escape(group.groupId)}" data-jql-export aria-labelledby="qe-title-${index}"${group.matchingCount === 0 ? ' hidden' : ''}>
    <header class="section-head"><div class="section-title"><span class="section-index">${String(index + 1).padStart(2, '0')}</span>
    <h2 id="qe-title-${index}">${escape(group.displayName)}</h2><span class="count-pill" data-count>${group.matchingCount} ${group.matchingCount === 1 ? 'issue' : 'issues'}</span></div>
    ${exportActions(group.sourceFilter, id)}</header>${queryPanel(group.sourceFilter, id)}
    ${tableHtml(group.rows, `${group.displayName} no-progress issues`)}</section>`
}
const statsHtml = (triage) => `<div class="stats" aria-label="Snapshot totals">
  <div><strong>${triage.totalCount ?? 0}</strong><span>unique issues</span></div>
  <div><strong>${triage.namedQeCount ?? 0}</strong><span>named QEs</span></div>
  <div><strong>${triage.unlabelledCount ?? 0}</strong><span>no recognized QE label</span></div></div>`
const latestHref = (triage, filters) => triage.latestSnapshotHref
  ?? `/${toSearch({ view: 'no-progress', groupBy: 'processor', q: filters.q })}`

export const renderNoProgressGroups = (triage, filters) => {
  if (triage.error) return `<section class="np-view"><div class="intro"><h1>Snapshot unavailable</h1></div>
    <p role="status">This snapshot cannot be read. Its original counts and processor labels are unavailable.</p>
    <a data-view-link href="${escape(latestHref(triage, filters))}">Open latest complete snapshot</a></section>`
  const groups = triage.qeSections ?? []
  const membership = triage.membershipCount ?? groups.reduce((sum, group) => sum + group.matchingCount, 0)
  return `<section class="np-view" aria-labelledby="np-heading">
    <div class="intro"><div><p class="eyebrow">No-progress queue <span>·</span> ≥ 14 days</p>
    <h1 id="np-heading">Defects by QE</h1><p class="subhead">A working view of every issue with no meaningful movement in the last two weeks.</p></div>${statsHtml(triage)}</div>
    <aside class="query-note"><span class="note-icon" aria-hidden="true">i</span><p>Jira query uses the source scope and QE labels. This dashboard calculates 14-day meaningful inactivity from history, so Jira may return more issues. BI classification is also computed locally.<span class="sr-only"> Search filters retained rows only; source filters stay unchanged.</span></p></aside>
    ${triage.processorEvidenceAvailable === false ? '<p class="unknown-note" role="status">Processor label evidence is unavailable for some retained rows. Their grouping is unknown; all details are preserved.</p>' : ''}
    <div data-jql-export class="root-export"><div class="toolbar"><form class="np-search searchbox" role="search">
      <span aria-hidden="true">⌕</span><input id="np-search" type="search" name="q" aria-label="Search issue key or summary" placeholder="Search issue key or summary" value="${escape(filters.q)}"><kbd aria-hidden="true">⌘ K</kbd></form>
      <div class="toolbar-end">${exportActions(triage.sourceFilter, 'np-query-all', { root: true })}
      <p id="search-status" data-search-status role="status">Showing ${filters.q ? '' : 'all '}${membership} QE memberships across ${triage.matchingCount ?? 0} ${filters.q ? 'matching ' : ''}unique issues${filters.q ? ' · JQL scope is unchanged' : ''}</p></div></div>
      ${queryPanel(triage.sourceFilter, 'np-query-all')}</div>
    <nav class="jumpbar" aria-label="Jump to QE">${groups.map((group, index) => `<a class="jump-chip ${group.groupId === 'unlabelled' ? 'unlabelled' : ''}" href="#qe-${index}" data-jump="${escape(group.groupId)}">${escape(group.groupId === 'unlabelled' ? 'No QE label' : group.displayName)}<em>${group.matchingCount}</em></a>`).join('')}</nav>
    <div class="sections">${groups.map(groupHtml).join('')}</div>
    <p class="np-empty" data-empty role="status"${triage.matchingCount ? ' hidden' : ''}>${triage.totalCount ? 'No issues match this search in this snapshot.' : 'No issues meet the lifecycle threshold in this snapshot.'}</p>
    <footer><span>Retained snapshot · ${escape(triage.snapshot?.id?.slice(0, 12))}</span><a data-view-link href="${escape(latestHref(triage, filters))}">Open latest complete snapshot</a>
    ${triage.humanReviewHref ? `<a data-view-link href="${escape(triage.humanReviewHref)}">Needs AI or human schedule</a>` : ''}</footer>
  </section>`
}
