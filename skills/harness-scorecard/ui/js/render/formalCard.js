// The Overview's Formal verification card (SPEC-scorecard-formal-tab §5): plans with a model, PBT runs, the
// model steps' share of plan cost and open base backlog. Pure HTML from the /api/functions block. A value
// nobody recorded reads "not recorded", never 0.
import { esc, pct, whole } from '../format.js';
import { countStrip } from './fnCounts.js';
import { CARD_LABELS, HEADLINE } from './fnConfig.js';
import { errorChip } from './result.js';

const live = (r) => r && (r.state === 'ok' || r.state === 'partial');
const partial = (r) => (r.state === 'partial' ? ' · partial' : '');

export const notRecorded = '<span class="note not-recorded">not recorded</span>';

const valueOf = (r) => {
  if (r?.state === 'error') return errorChip(r);
  if (!live(r)) return notRecorded;
  if (r.kind === 'count') return `<b>${whole(r.count)}</b>${partial(r) ? `<small>${partial(r)}</small>` : ''}`;
  if (r.value === null) return notRecorded;
  const detail = r.share ? `of $${r.share.whole.toFixed(2)}` : `${r.k}/${r.n}`;
  return `<b>${esc(pct(r.value))} <small>${esc(detail)}${partial(r)}</small></b>`;
};

export const formalCard = (fn) => {
  const byId = new Map(fn.metrics.map((r) => [r.metricId, r]));
  const lines = HEADLINE[fn.id].map((id) => `<li><span>${esc(CARD_LABELS[id] ?? id)}</span>${valueOf(byId.get(id))}</li>`).join('');
  return `<article class="fn-card">
    <header><h3>${esc(fn.name)}</h3><a class="fn-link" href="#${fn.id}">Open tab →</a></header>
    ${countStrip(fn)}
    <ul class="fn-headline">${lines}</ul>
    <p class="note">Counts and shares only: no targets.</p>
  </article>`;
};
