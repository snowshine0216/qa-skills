import { badge, empty, escapeHtml } from './renderShared.js'

const toneFor = status => status === 'approved' ? 'good' : status === 'candidate' ? 'warn' : ''
const value = input => input ?? 'Unavailable'
const rowId = caseId => `golden-plan-${String(caseId).replaceAll(/[^a-zA-Z0-9_-]/g, '-')}`

const caseRow = item => `<button id="${rowId(item.case_id)}" class="golden-plan-row" data-action="open-golden-plan" data-case-id="${escapeHtml(item.case_id)}">
  <span class="golden-case-identity"><strong>${escapeHtml(item.case_id)}</strong><small>${escapeHtml(value(item.source_kind))}</small></span>
  <span><small>Status</small>${badge(value(item.status), toneFor(item.status))}</span>
  <span><small>Source shape</small><strong>${escapeHtml(value(item.attachment_roots))} XMind attachment${item.attachment_roots === 1 ? '' : 's'} · ${escapeHtml(value(item.terminal_nodes))} terminal nodes</strong></span>
  <span aria-hidden="true">›</span>
</button>`

const skipRow = item => `<article class="golden-skip-row">
  <span><strong>${escapeHtml(item.case_id)}</strong><small>Skipped source</small></span>
  <span><small>Page ID</small><code>${escapeHtml(value(item.page_id))}</code></span>
  <span><small>Reason</small><strong>${escapeHtml(value(item.skip_reason))}</strong></span>
</article>`

export const goldenPlans = state => {
  const catalog = state.goldenCatalog ?? { cases: [], skips: [], comparison: { state: 'unavailable' } }
  return `<section class="golden-plans-page">
    <div class="title-row golden-title"><div><p class="eyebrow">BACKTEST REFERENCE LIBRARY</p><h1>Golden Plans</h1><p>Human-curated reference plans used to compare a generated backtest QA plan—not retrieval evaluation cases.</p></div>${badge(`comparison ${catalog.comparison?.state ?? 'unavailable'}`)}</div>
    <section class="golden-catalog" aria-labelledby="golden-catalog-heading"><header><div><h2 id="golden-catalog-heading">Reference plan catalog</h2><p>Every manifest case is listed, independent of candidate or approved status.</p></div>${badge(`${catalog.cases?.length ?? 0} cases`)}</header>
      <div class="golden-case-list">${catalog.cases?.length ? catalog.cases.map(caseRow).join('') : empty('No Golden Plan cases were found.')}</div>
    </section>
    <section class="golden-skips" aria-labelledby="golden-skips-heading"><header><div><h2 id="golden-skips-heading">Skipped sources</h2><p>Manifest sources excluded before Golden admission. These records are context only and cannot be selected.</p></div>${badge(`${catalog.skips?.length ?? 0} skipped`)}</header>
      <div>${catalog.skips?.length ? catalog.skips.map(skipRow).join('') : empty('No skipped sources were recorded.')}</div>
    </section>
  </section>`
}
