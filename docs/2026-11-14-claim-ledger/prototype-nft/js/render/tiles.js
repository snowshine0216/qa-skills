// Count strips and metric tiles (spec §4.7). Pure HTML.
import { esc, newBadge, pct } from '../format.js';

export const countStrip = (counts) => `<dl class="fn-counts">${counts.map((c) => `
  <div class="fn-count${c.isNew ? ' proto-new' : ''}"><dt>${esc(c.label)} ${c.isNew ? newBadge() : ''}</dt>
    <dd class="${c.tone ? `tone-text-${c.tone}` : ''}">${c.value}</dd><dd class="fn-count-sub">${esc(c.sub)}</dd></div>`).join('')}</dl>`;

const value = (t) => (t.n ? `<span class="big-number">${pct(t.k / t.n)}</span> <small>${t.k} / ${t.n}${t.pending ? ` · ${t.pending} pending` : ''}</small>` : '<span class="muted">—</span>');

const change = (t) => (t.change ? `<p class="proto-change">${newBadge('CHANGED')} ${esc(t.change)}${t.before ? ` <span class="muted">· today: ${esc(t.before)}</span>` : ''}</p>` : '');

export const tile = (t) => `<article class="tile">
    <div class="tile-head"><span>${esc(t.id)}</span><span>${t.lower ? '↓ lower is better' : ''}</span></div>
    <h3>${esc(t.label)}</h3>
    <div class="tile-value">${value(t)}</div>
    ${change(t)}
  </article>`;
