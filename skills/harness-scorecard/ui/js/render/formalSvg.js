// Shared builders for the Formal verification visuals (SPEC-scorecard-formal-tab §4). Pure HTML strings.
// Bars are inline SVG (viewBox 0 0 100 10, stretched to the row); labels and numbers stay HTML so they
// read at any width. Every visual is a <figure> named by its caption, with a <table> fallback in a
// <details>. Unknown (null) reads "not recorded", never 0. Colours come from formal.css classes.
import { esc, whole } from '../format.js';

export const NOT_RECORDED = 'not recorded';
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const num = (v, suffix = '') => (isNum(v) ? `${whole(v)}${suffix}` : NOT_RECORDED);
export const minutes = (ms) => (isNum(ms) ? `${Math.round(ms / 60_000)} min` : NOT_RECORDED);
export const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const notRecorded = (what = NOT_RECORDED) => `<span class="note not-recorded">${esc(what)}</span>`;

// parts: [{ value, cls, label, data? }] laid end to end; scale: the value that fills the row (default the sum).
// A part with an unknown value is skipped (the caller shows "not recorded" beside the bar).
export const stackedSvg = (parts, { label, scale, height = 10 } = {}) => {
  const known = parts.filter((p) => isNum(p.value) && p.value > 0);
  const total = scale ?? known.reduce((sum, p) => sum + p.value, 0);
  const rects = known.reduce((acc, p) => {
    const width = total > 0 ? (p.value / total) * 100 : 0;
    const data = Object.entries(p.data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
    const rect = `<rect x="${acc.x.toFixed(3)}" y="0" width="${width.toFixed(3)}" height="${height}" class="${esc(p.cls)}"${data}><title>${esc(p.label)}</title></rect>`;
    return { x: acc.x + width, out: [...acc.out, rect] };
  }, { x: 0, out: [] }).out;
  return `<svg class="fv-bar" viewBox="0 0 100 ${height}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}" focusable="false"><rect class="fv-track" x="0" y="0" width="100" height="${height}"></rect>${rects.join('')}</svg>`;
};

// One labelled bar row: label | bar | value text.
export const barRow = (label, svg, valueHtml, cls = '') => `<div class="fv-row ${cls}"><span class="fv-label">${esc(label)}</span>${svg}<span class="fv-value">${valueHtml}</span></div>`;

// A legend: [{ cls, label }].
export const legend = (items, label = 'Legend') =>
  `<ul class="fv-legend" aria-label="${esc(label)}">${items.map((i) => `<li><i class="fv-swatch ${esc(i.cls)}" aria-hidden="true"></i>${esc(i.label)}</li>`).join('')}</ul>`;

// headers: [text]; rows: [[cell html or text]]; the first cell of each row is its header.
export const tableFallback = (caption, headers, rows) => `<details class="fv-table"><summary>Show as a table</summary>
    <div class="table-scroll"><table>
      <caption class="note">${esc(caption)}</caption>
      <thead><tr>${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([head, ...cells]) => `<tr><th scope="row">${head}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div></details>`;

// id: unique in the page; name: the accessible name; body: the visual; table: its fallback.
export const figure = (id, name, body, table, note = '') => `<figure class="fv-visual" id="${esc(id)}" aria-labelledby="${esc(id)}-name">
    <figcaption id="${esc(id)}-name" class="fv-caption">${esc(name)}</figcaption>
    ${body}
    ${note ? `<p class="note">${esc(note)}</p>` : ''}
    ${table}
  </figure>`;

export const empty = (text) => `<p class="note fv-empty">${esc(text)}</p>`;

// Summary tiles: [[label text, value html]]; a null value reads "not recorded".
export const tileList = (items) => `<dl class="fv-hm-tiles">${items.map(([label, value]) =>
  `<div><dt>${esc(label)}</dt> <dd>${value ?? notRecorded()}</dd></div>`).join('')}</dl>`;

// A plan's heading inside a figure that shows several plans.
export const planTitle = (folder) => `<h3 class="fv-plan-title">${esc(folder)}</h3>`;
