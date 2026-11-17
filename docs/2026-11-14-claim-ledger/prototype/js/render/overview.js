// Overview tab: one card per function, the all-function totals, then the moved utility panels.
import { days, dur, esc, pct, rateOf, usd } from '../format.js';
import { findMetric, modelChips } from './primitives.js';

const headlineItem = (fn, id) => {
  const m = findMetric(fn, id);
  const r = m && m.kind === 'rate' ? rateOf(m.k, m.n) : null;
  const value = r ? `${pct(r.value)} <small>${m.k}/${m.n}</small>` : '<span class="muted">—</span>';
  return `<li><span>${esc(m?.label ?? id)}</span><b>${value}</b></li>`;
};

const firstTurnaround = (fn) => fn.turnaround.find((t) => t.state !== 'unavailable');

const functionCard = (fn) => {
  const t = firstTurnaround(fn);
  return `<article class="fn-card">
    <header><h3>${esc(fn.name)}</h3><a class="fn-link" href="#${fn.id}">Open ${esc(fn.name)} →</a></header>
    <ul class="fn-headline">${fn.headline.map((id) => headlineItem(fn, id)).join('')}</ul>
    <dl class="fn-facts">
      <div><dt>Spend</dt><dd>${usd(fn.totals.usd)}</dd></div>
      <div><dt>AI active time</dt><dd>${dur(fn.totals.activeMs)}</dd></div>
      <div><dt>Turnaround</dt><dd>${t ? `${days(t.median)} <small>${esc(t.label)}</small>` : '—'}</dd></div>
    </dl>
    <p class="fn-models">${modelChips([...new Set(fn.skills.flatMap((s) => s.models))])}</p>
  </article>`;
};

const totalsPanel = (functions, shared) => {
  const spend = functions.reduce((sum, fn) => sum + fn.totals.usd, 0) + shared.usd;
  const active = functions.reduce((sum, fn) => sum + fn.totals.activeMs, 0);
  return `<div class="stat-row">
    <div class="stat"><span class="stat-label">All functions: spend</span><span class="stat-value">${usd(spend)}</span></div>
    <div class="stat"><span class="stat-label">All functions: AI active time</span><span class="stat-value">${dur(active)}</span></div>
    <div class="stat"><span class="stat-label">Shared across functions</span><span class="stat-value">${usd(shared.usd)}</span>
      <span class="stat-detail">${shared.sessions} session (${esc(shared.note)}): in the total, in no function</span></div>
  </div>`;
};

const movedPanel = (title, text) =>
  `<article class="panel"><h3>${esc(title)}</h3><p class="note">${esc(text)}</p></article>`;

export const overview = (functions, shared) => `
  <section class="section" aria-labelledby="h-ov-fn">
    <div class="section-head"><h2 id="h-ov-fn">By function</h2>
      <p>Three headline numbers per function, with spend, active time, turnaround and models. Open a function for every metric and the per-feature table.</p></div>
    <div class="fn-grid">${functions.map(functionCard).join('')}</div>
  </section>
  <section class="section" aria-labelledby="h-ov-total">
    <div class="section-head"><h2 id="h-ov-total">Cost and time, all functions</h2></div>
    ${totalsPanel(functions, shared)}
  </section>
  <section class="section" aria-labelledby="h-ov-util">
    <div class="section-head"><h2 id="h-ov-util">Needs your input · data coverage</h2>
      <p>Moved here from today's page, unchanged.</p></div>
    <div class="two-col">
      ${movedPanel('Needs your input', 'The possible-prod questions and unconfirmed defects, exactly as on today’s page.')}
      ${movedPanel('Data coverage', 'Source receipts, partial sources and quarantined rows, exactly as on today’s page.')}
    </div>
  </section>`;
