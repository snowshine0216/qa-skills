import { badge, empty, escapeHtml } from './renderShared.js'

const explanation = match => `<span class="match-chip"><strong>${escapeHtml(match.field)}</strong> ${escapeHtml(match.tokens.join(', '))}</span>`
const resultCard = (result, index) => `<article class="retrieval-result" data-result-id="${escapeHtml(result.artifact_id)}">
  <div class="result-rank"><span>${index + 1}</span><small>score ${escapeHtml(result.score)}</small></div>
  <div class="result-copy"><div class="title-row"><div><h2>${escapeHtml(result.title)}</h2><code>${escapeHtml(result.path)}</code></div>${badge(result.category)}</div><p>${escapeHtml(String(result.content ?? '').replace(/^#+\s*/gm, '').slice(0, 240))}</p><div class="match-list">${result.matches.map(explanation).join('')}</div></div>
  <div class="result-actions"><button id="retrieval-detail-${index}" data-action="open-artifact" data-id="${escapeHtml(result.artifact_id)}">Open details</button><button id="retrieval-feedback-${index}" data-action="open-retrieval-feedback" data-id="${escapeHtml(result.artifact_id)}">Give feedback</button></div>
</article>`

export const retrieval = state => `<section class="retrieval-page">
  <div class="title-row"><div><p class="eyebrow">APPROVED INVENTORY · LOCAL ONLY</p><h1>Retrieval lab</h1><p>Type any operator question. Results come only from processed, searchable knowledge—not cases, proposals, rejected items, or system files.</p></div>${state.retrieval?.results ? badge(`${state.retrieval.results.length} results`) : ''}</div>
  <form class="retrieval-query" data-action="retrieve" aria-label="Search approved knowledge"><label><span>Ask the knowledge inventory</span><textarea id="retrieval-query" placeholder="e.g. How should a recoverable error be dismissed and retried?">${escapeHtml(state.retrievalQuery)}</textarea></label><label>Result limit<select id="retrieval-limit">${[3, 5, 10, 20].map(value => `<option value="${value}" ${state.retrievalLimit === value ? 'selected' : ''}>${value}</option>`).join('')}</select></label><button class="primary" type="submit">Retrieve knowledge</button></form>
  <section class="retrieval-results" aria-live="polite">${state.retrieval ? state.retrieval.results.length ? state.retrieval.results.map(resultCard).join('') : empty(`No approved knowledge matched “${state.retrieval.query}”.`) : empty('Enter any query to inspect ranked approved knowledge and its match explanation.')}</section>
</section>`
