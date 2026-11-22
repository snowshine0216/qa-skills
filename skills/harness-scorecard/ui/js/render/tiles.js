// Guardrail tiles under the scorecard: one Result each, in any state.
import { esc } from '../format.js';
import { resultCell } from './result.js';

const TITLES = {
  'areview.misclassified': ['Misclassified product issues', 'lower'],
  'areview.fallback': ['Pipeline fallback', 'lower'],
  'areview.unchecked-prod': ['Prod calls left unchecked (2+ days)', 'lower'],
  'fixdirect.false-fix': ['False fixes', 'lower'],
  'fixdirect.unauthorized': ['Unauthorized updates', 'lower'],
  'escape.rate': ['Customer escapes', 'lower'],
  'defect.count': ['AI-claimed defects', null],
};

const tile = (id, r) => {
  const [title, better] = TITLES[id] ?? [id, null];
  return `<article class="tile">
    <div class="tile-head"><span>${esc(id)}</span><span>${better === 'lower' ? '↓ lower is better' : ''}</span></div>
    <h3>${esc(title)}</h3>
    <div class="tile-value">${resultCell(r)}</div>
  </article>`;
};

export const renderTiles = (ids, results) => {
  const byId = new Map(results.map((r) => [r.metricId, r]));
  return ids.map((id) => tile(id, byId.get(id))).join('');
};
