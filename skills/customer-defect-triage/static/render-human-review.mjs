import { escape } from './render-shell.mjs'
import { formatWhen, toSearch } from './state.mjs'

const paging = (triage, filters, position) => {
  const href = (page) => escape(`/${toSearch({ ...filters, snapshot: triage.snapshot?.id, page })}`)
  return `<nav class="np-pages" aria-label="Scheduling pagination ${position}">
    <span>Page ${triage.page} of ${triage.pages} · ${triage.matchingCount} matching issues</span>
    ${triage.page > 1 ? `<a data-view-link href="${href(triage.page - 1)}">Previous page</a>` : ''}
    ${triage.page < triage.pages ? `<a data-view-link href="${href(triage.page + 1)}">Next page</a>` : ''}</nav>`
}
const reviewCard = (row) => `<article class="review-card" data-review-issue="${escape(row.issueKey)}">
  <p class="eyebrow">${escape(row.label)} · ${escape(row.schedulingKind === 'ai-proposed' ? 'AI proposed' : 'Human review')} · reminder</p>
  <h3><a href="${escape(row.jiraUrl)}" target="_blank" rel="noopener noreferrer">${escape(row.issueKey)}<span class="sr-only"> (opens in a new tab)</span></a> — ${escape(row.summary ?? '')}</h3>
  <p class="review-explanation">${escape(row.schedulingExplanation ?? 'Human review · human scheduling review required')}</p>
  <dl>${row.facts.map((fact) => `<div><dt>${escape(fact.title)}</dt><dd>${escape(fact.value)}</dd></div>`).join('')}</dl>
</article>`
export const renderHumanReview = (triage, filters) => {
  if (triage.error) return `<section class="np-view"><h2>Snapshot unavailable</h2><p role="status">This scheduling snapshot cannot be read. Its original details are unavailable.</p><a data-view-link href="/?view=human-review">Open latest complete snapshot</a></section>`
  return `<section class="np-view" aria-labelledby="review-heading">
    <p class="eyebrow">Retained snapshot · reminder</p><h2 id="review-heading">Needs AI or human schedule</h2>
    <div class="np-overview"><strong>${triage.totalCount} issues</strong><span>As of ${escape(formatWhen(triage.snapshot?.asOf))}</span></div>
    <p class="meta">Snapshot ${escape(triage.snapshot?.id?.slice(0, 12))} · This retained view does not change when live data changes.</p>
    <div class="review-links"><a data-view-link href="/?view=no-progress&amp;snapshot=${escape(triage.snapshot?.id)}">No progress in this snapshot</a>
      <a data-view-link href="/?view=human-review">Open latest complete snapshot</a></div>
    <form class="np-search" role="search"><label for="review-search">Search issue key or summary</label><div><input id="review-search" type="search" name="q" value="${escape(filters.q)}"><button type="submit">Search</button></div></form>
    ${paging(triage, filters, 'top')}
    <div class="review-cards">${triage.rows?.map(reviewCard).join('') || '<p>No issues need AI or human scheduling in this snapshot.</p>'}</div>
    ${paging(triage, filters, 'bottom')}</section>`
}
