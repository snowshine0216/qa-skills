// Small pure HTML builders shared by every tab.
import { esc, pct, rateOf } from '../format.js';

export const chip = (text, tone) => `<span class="chip chip-${tone}">${esc(text)}</span>`;

export const ciStrip = (r) =>
  r
    ? `<div class="ci" role="img" aria-label="${pct(r.value)}, 95% interval ${pct(r.lower)} to ${pct(r.upper)}">
         <span class="ci-range" style="left:${r.lower * 100}%;width:${(r.upper - r.lower) * 100}%"></span>
         <span class="ci-point" style="left:calc(${r.value * 100}% - 1px)"></span>
       </div>`
    : '';

const stateChips = (m) =>
  [
    m.guard ? chip('guardrail · lower is better', 'block') : '',
    m.state === 'partial' ? chip('partial', 'pending') : '',
    m.pending ? chip(`${m.pending} pending`, 'pending') : '',
  ].join(' ');

const rateBody = (m) => {
  const r = rateOf(m.k, m.n);
  if (!r) return '<p class="big-number muted">—</p><p class="tile-facts">Nothing to measure in this span.</p>';
  return `<p class="big-number">${pct(r.value)}<small>${m.k} / ${m.n}</small></p>
    ${ciStrip(r)}
    <p class="tile-facts">95% CI ${pct(r.lower)}–${pct(r.upper)}</p>`;
};

const countBody = (m) => {
  const split = (m.split ?? []).map(([label, n]) => `${esc(label)} ${n}`).join(' · ');
  return `<p class="big-number">${m.count}<small>count</small></p><p class="tile-facts">${split}</p>`;
};

const unavailableBody = (m) => `<p class="big-number muted">—</p><p class="tile-facts">${esc(m.reason)}</p>`;

export const metricTile = (m) => {
  const body = m.state === 'unavailable' ? unavailableBody(m) : m.kind === 'count' ? countBody(m) : rateBody(m);
  const reason = m.state === 'partial' && m.reason ? `<p class="tile-facts">Why partial: ${esc(m.reason)}</p>` : '';
  const note = m.note ? `<p class="tile-facts">${esc(m.note)}</p>` : '';
  return `<article class="tile${m.state === 'unavailable' ? ' unavailable' : ''}">
    <div class="tile-head"><span class="mono">${esc(m.id)}</span></div>
    <h3>${esc(m.label)}</h3>
    ${body}${reason}${note}
    <p class="tile-chips">${stateChips(m)}</p>
  </article>`;
};

export const sectionHead = (id, title, text) =>
  `<div class="section-head"><h2 id="${esc(id)}">${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}</div>`;

export const modelChips = (models) => (models ?? []).map((m) => `<span class="chip chip-model mono">${esc(m)}</span>`).join(' ');

export const findMetric = (fn, id) => fn.sections.flatMap((s) => s.metrics).find((m) => m.id === id);
