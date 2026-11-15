// Small pure HTML builders shared by every section.
import { esc, pct, share } from '../format.js';

export const ciStrip = (r) =>
  r
    ? `<div class="ci" role="img" aria-label="${pct(r.value)}, 95% interval ${pct(r.lower)} to ${pct(r.upper)}">
         <span class="ci-range" style="left:${r.lower * 100}%;width:${(r.upper - r.lower) * 100}%"></span>
         <span class="ci-point" style="left:calc(${r.value * 100}% - 1px)"></span>
       </div>`
    : '';

// rows: [{ label, n, tone? }]; max: value that fills the track; detail(row) -> extra text.
export const barList = (rows, { max, detail = () => '', value = (row) => row.n, label = 'Values' } = {}) => {
  const top = max ?? Math.max(...rows.map((row) => row.n), 1);
  const items = rows
    .map(
      (row) => `<li>
        <span>${esc(row.label)}</span>
        <span class="bar-track" aria-hidden="true"><span class="bar-fill ${row.tone ? `tone-${row.tone}` : ''}" style="width:${share(row.n, top) * 100}%"></span></span>
        <span class="bar-value"><b>${esc(value(row))}</b>${detail(row) ? ` · ${esc(detail(row))}` : ''}</span>
      </li>`,
    )
    .join('');
  return `<ul class="bars" aria-label="${esc(label)}">${items}</ul>`;
};

// parts: [{ label, n, tone }]
export const stackedBar = (parts, label) => {
  const total = parts.reduce((t, p) => t + p.n, 0) || 1;
  const segments = parts
    .map((p) => `<span class="tone-${p.tone}" style="width:${(p.n / total) * 100}%" title="${esc(p.label)}: ${p.n}"></span>`)
    .join('');
  const legend = parts.map((p) => `<li><i class="tone-${p.tone}"></i>${esc(p.label)} ${p.n}</li>`).join('');
  return `<div class="stacked" role="img" aria-label="${esc(label)}">${segments}</div><ul class="legend">${legend}</ul>`;
};

export const chip = (text, tone) => `<span class="chip chip-${tone}">${esc(text)}</span>`;

export const panel = (title, body, note = '') =>
  `<article class="panel"><h3>${esc(title)}</h3>${body}${note ? `<p class="note">${esc(note)}</p>` : ''}</article>`;
