// The coverage heatmap's grid (SPEC formal-integration S3): rows = From states, columns = steps, each cell one
// small square per arrow (different To) coloured by which plan tests it, with row and column totals as numbers
// and small stacked bars. Pure HTML + inline SVG; every square group is an image with a name, every square a
// tooltip with its cases or its "Not tested" reason. Layout lives in formal-model.css.
import { esc, plural } from '../format.js';
import { stackedSvg } from './formalSvg.js';

export const STATUS = {
  both: { cls: 'fv-hm-both', label: 'both plans' },
  model: { cls: 'fv-hm-model', label: 'model plan only' },
  old: { cls: 'fv-hm-old', label: 'old plan only' },
  neither: { cls: 'fv-hm-neither', label: 'neither plan' },
  covered: { cls: 'fv-covered', label: 'covered by a case' },
  'not-tested': { cls: 'fv-not-tested', label: 'not tested' },
};
const SQUARE = 10;
const GAP = 3;

const modelLine = (a) => (a.cases.length ? `Model plan: ${a.cases.join(', ')}` : `Not tested: ${a.notTested}`);
const oldLine = (a, mode) => {
  if (mode === 'plain') return null;
  if (!a.old) return 'Old plan: not exercised';
  const when = a.old.frozen ? 'at freeze' : 'added after the freeze';
  return `Old plan: ${a.old.cases ?? 'exercised'} (${when})`;
};

export const squareTitle = (a, mode) => [`#${a.n} ${a.from} → ${a.step} → ${a.to}`, `Status: ${STATUS[a.status[mode]].label}`, modelLine(a), oldLine(a, mode)].filter(Boolean).join('\n');

const square = (mode) => (a, i) => `<rect x="${i * (SQUARE + GAP)}" y="0" width="${SQUARE}" height="${SQUARE}" rx="2" class="fv-sq ${STATUS[a.status[mode]].cls}" data-status="${a.status[mode]}"><title>${esc(squareTitle(a, mode))}</title></rect>`;

const cell = (row, step, arrows, mode) => {
  if (!arrows.length) return '<div class="fv-hm-cell fv-hm-empty"></div>';
  const width = arrows.length * (SQUARE + GAP) - GAP;
  const label = `${row.from}, ${step}: ${plural(arrows.length, 'arrow')}: ${arrows.map((a) => `to ${a.to}, ${STATUS[a.status[mode]].label}`).join('; ')}`;
  return `<div class="fv-hm-cell"><svg class="fv-hm-squares" viewBox="0 0 ${width} ${SQUARE}" width="${width}" height="${SQUARE}" role="img" aria-label="${esc(label)}" focusable="false">${arrows.map(square(mode)).join('')}</svg></div>`;
};

const totalCell = (counts, what) => {
  const keys = Object.keys(counts);
  const n = keys.reduce((sum, k) => sum + counts[k], 0);
  const parts = keys.map((k) => ({ value: counts[k], cls: STATUS[k].cls, label: `${counts[k]} ${STATUS[k].label}` }));
  return `<div class="fv-hm-total"><b>${n}</b>${stackedSvg(parts, { label: `${what}: ${plural(n, 'arrow')}, ${parts.map((p) => p.label).join(', ')}` })}</div>`;
};

const head = (columns) => `<div class="fv-hm-corner">Start state · step</div>${columns.map((c) => `<div class="fv-hm-col"><span class="fv-hm-step">${esc(c.step)}</span></div>`).join('')}<div class="fv-hm-col fv-hm-col-total"><span>Total</span></div>`;

const bodyRow = (map, mode, byN) => (row) => `<div class="fv-hm-from">${esc(row.from)}</div>${map.columns.map((c, i) => cell(row, c.step, row.cells[i].map((n) => byN.get(n)), mode)).join('')}${totalCell(row.totals[mode], row.from)}`;

const footRow = (map, mode) => `<div class="fv-hm-from fv-hm-foot">Total</div>${map.columns.map((c) => totalCell(c.totals[mode], c.step)).join('')}${totalCell(map.totals[mode], 'All arrows')}`;

// map: heatmapOf(...) (scripts/lib/ui/formalArrows.mjs); mode: 'frozen' | 'final' | 'plain'.
export const heatmapGrid = (map, mode) => {
  const byN = new Map(map.arrows.map((a) => [a.n, a]));
  const style = `grid-template-columns: var(--fv-hm-from-width) repeat(${map.columns.length}, minmax(2.6rem, 1fr)) 4.5rem`;
  return `<p class="note fv-hm-hint">Scroll the grid sideways to see every step.</p><div class="fv-hm-scroll" role="region" tabindex="0" aria-label="Heatmap grid, scrolls sideways on a narrow screen"><div class="fv-hm-grid" style="${style}">
    ${head(map.columns)}${map.rows.map(bodyRow(map, mode, byN)).join('')}${footRow(map, mode)}
  </div></div>`;
};
