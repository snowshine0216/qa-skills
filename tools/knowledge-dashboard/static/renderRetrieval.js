import { badge, empty, escapeHtml } from './renderShared.js'

const explanation = match => `<span class="match-chip"><strong>${escapeHtml(match.field)}</strong> ${escapeHtml((match.tokens ?? []).join(', '))}</span>`
const resultCard = (result, index) => `<article class="retrieval-result" data-result-id="${escapeHtml(result.artifact_id)}">
  <div class="result-rank"><span>${index + 1}</span><small>score ${escapeHtml(result.score)}</small></div>
  <div class="result-copy"><div class="title-row"><div><h2>${escapeHtml(result.title)}</h2><code>${escapeHtml(result.path)}</code></div>${badge(result.category)}</div><p>${escapeHtml(String(result.content ?? '').replace(/^#+\s*/gm, '').slice(0, 240))}</p><div class="match-list">${result.matches.map(explanation).join('')}</div></div>
  <div class="result-actions"><button id="retrieval-detail-${index}" data-action="open-artifact" data-id="${escapeHtml(result.artifact_id)}">Open details</button><button id="retrieval-feedback-${index}" data-action="open-retrieval-feedback" data-id="${escapeHtml(result.artifact_id)}">Give feedback</button></div>
</article>`

const feedbackDetails = entry => {
  const result = entry.selected_result
  return result ? `<div class="feedback-snapshot"><dl><div><dt>Rank</dt><dd>${escapeHtml(result.rank)}</dd></div><div><dt>Score</dt><dd>${escapeHtml(result.score)}</dd></div><div><dt>Title</dt><dd>${escapeHtml(result.title)}</dd></div><div><dt>Path</dt><dd><code>${escapeHtml(result.path)}</code></dd></div><div><dt>Artifact ID</dt><dd><code>${escapeHtml(result.artifact_id)}</code></dd></div><div><dt>Digest</dt><dd><code>${escapeHtml(result.artifact_digest)}</code></dd></div><div><dt>Category</dt><dd>${escapeHtml(result.category)}</dd></div></dl><p><strong>Excerpt</strong> ${escapeHtml(result.excerpt)}</p><div class="match-list"><strong>Match explanation</strong>${result.matches.map(explanation).join('')}</div></div>`
    : `<aside class="feedback-limitation">${escapeHtml(entry.limitation)}</aside>`
}

const feedbackRow = (entry, expanded) => {
  const detailId = `retrieval-feedback-detail-${entry.event_id.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  return `<article class="retrieval-feedback-entry ${expanded ? 'expanded' : ''}"><div class="feedback-row"><div><p>${escapeHtml(entry.note)}</p><span>${escapeHtml(entry.query)} · ${escapeHtml(entry.reviewer)} · <time>${escapeHtml(entry.created_at)}</time></span></div><button data-action="toggle-retrieval-feedback" data-id="${escapeHtml(entry.event_id)}" aria-expanded="${expanded}" aria-controls="${detailId}">${expanded ? 'Hide snapshot' : 'Show snapshot'}</button></div><div id="${detailId}" class="feedback-detail" ${expanded ? '' : 'hidden'}>${feedbackDetails(entry)}</div></article>`
}

const feedbackLedger = state => {
  const all = state.retrievalFeedback ?? []
  const current = state.retrieval?.query ?? state.retrievalQuery
  const entries = state.retrievalFeedbackFilter === 'all' ? all : all.filter(entry => entry.query === current)
  const expanded = new Set(state.expandedRetrievalFeedback ?? [])
  const diagnostics = state.retrievalFeedbackDiagnostics ?? []
  return `<section class="retrieval-feedback-ledger" aria-labelledby="retrieval-feedback-ledger-heading"><header><div><p class="eyebrow">PERSISTED REVIEW SNAPSHOTS</p><h2 id="retrieval-feedback-ledger-heading">Feedback in context</h2><p>Feedback is append-only and never changes this result ranking.</p></div><label>Feedback scope<select id="retrieval-feedback-filter"><option value="current-query" ${state.retrievalFeedbackFilter !== 'all' ? 'selected' : ''}>Current query</option><option value="all" ${state.retrievalFeedbackFilter === 'all' ? 'selected' : ''}>All feedback</option></select></label></header><div class="feedback-list">${entries.length ? entries.map(entry => feedbackRow(entry, expanded.has(entry.event_id))).join('') : empty(state.retrievalFeedbackFilter === 'all' ? 'No retrieval feedback has been saved.' : 'No feedback has been saved for the current query.')}</div>${diagnostics.length ? `<aside class="feedback-diagnostics" role="status">${escapeHtml(`${diagnostics.length} invalid feedback record${diagnostics.length === 1 ? '' : 's'} omitted from this ledger.`)}</aside>` : ''}</section>`
}

export const retrieval = state => `<section class="retrieval-page">
  <div class="title-row"><div><p class="eyebrow">APPROVED INVENTORY · LOCAL ONLY</p><h1>Retrieval lab</h1><p>Type any operator question. Results come only from processed, searchable knowledge—not cases, proposals, rejected items, or system files.</p></div>${state.retrieval?.results ? badge(`${state.retrieval.results.length} results`) : ''}</div>
  <form class="retrieval-query" data-action="retrieve" aria-label="Search approved knowledge"><label><span>Ask the knowledge inventory</span><textarea id="retrieval-query" placeholder="e.g. How should a recoverable error be dismissed and retried?">${escapeHtml(state.retrievalQuery)}</textarea></label><label>Result limit<select id="retrieval-limit">${[3, 5, 10, 20].map(value => `<option value="${value}" ${state.retrievalLimit === value ? 'selected' : ''}>${value}</option>`).join('')}</select></label><button class="primary" type="submit">Retrieve knowledge</button></form>
  <section class="retrieval-results" aria-live="polite">${state.retrieval ? state.retrieval.results.length ? state.retrieval.results.map(resultCard).join('') : empty(`No approved knowledge matched “${state.retrieval.query}”.`) : empty('Enter any query to inspect ranked approved knowledge and its match explanation.')}</section>
  ${feedbackLedger(state)}
</section>`
