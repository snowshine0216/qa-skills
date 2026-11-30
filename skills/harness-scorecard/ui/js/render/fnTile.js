// One metric tile on a function tab (SPEC-by-function §1). Pure HTML from a /api/functions metric Result.
import { esc, pct } from '../format.js';
import { LABELS, NOTES, SUBTITLES, workflowLabel } from './fnConfig.js';
import { resultCell, unitsLink } from './result.js';
import { verifyScopeNote } from './fnVerifyOwners.js';

export const labelOf = (r) => workflowLabel(r) ?? LABELS[r.metricId] ?? r.metricId;
export const LOWER_IS_BETTER = new Set(['fix.false-fix', 'fix.unauthorized', 'verify.fallback', 'verify.not-testable', 'escape.rate',
  'areview.misclassified', 'areview.unchecked-prod', 'areview.fallback', 'areviewhand.blocked-by-scope', 'explore.live-minutes']);

// formal.base.backlog-open: the open count per surface (SPEC-scorecard-formal-tab §2).
const surfaceSplit = (bySurface) => Object.entries(bySurface).map(([surface, n]) => `${surface} ${n}`).join(' · ');

// A tile's extra line from its function (the coverage tile's scope, SPEC defect-verify-auto-mode B2).
const TILE_EXTRAS = Object.freeze({ 'verify.coverage': verifyScopeNote });
const tileExtra = (fn, r) => (TILE_EXTRAS[r.metricId] ? TILE_EXTRAS[r.metricId](fn) : '');

// The tile's body below its value: notes, the function's extra line and the units link.
export const tileNotes = (fn, r) => `${r.bySurface ? `<p class="note">${esc(surfaceSplit(r.bySurface))}</p>` : ''}
    ${NOTES[r.metricId] ? `<p class="note">${esc(NOTES[r.metricId])}</p>` : ''}
    ${tileExtra(fn, r)}
    ${r.kind === 'rate' && ['ok', 'partial'].includes(r.state) ? unitsLink(r) : ''}`;

// after: HTML placed at the end of the tile (an Automation review drill).
export const tile = (fn, { cls = '', after = '' } = {}) => (r) => `<article class="tile${cls}">
    <div class="tile-head"><span>${esc(r.metricId)}</span><span>${LOWER_IS_BETTER.has(r.metricId) ? '↓ lower is better' : ''}</span></div>
    <h3>${esc(labelOf(r))}</h3>
    ${SUBTITLES[r.metricId] ? `<p class="tile-sub">${esc(SUBTITLES[r.metricId])}</p>` : ''}
    <div class="tile-value">${resultCell(r)}</div>
    ${tileNotes(fn, r)}${after}
  </article>`;

// A short value: the rate and its k/n only; any other state keeps the full cell's wording.
export const compact = (r) => (r.kind === 'rate' && (r.state === 'ok' || r.state === 'partial') && r.value !== null
  ? `<b>${esc(pct(r.value))} <small>${r.k}/${r.n}${r.state === 'partial' ? ' · partial' : ''}</small></b>`
  : resultCell(r));
