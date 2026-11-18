// "Show the N behind this" (SPEC-data-accuracy §4.5): every unit of a rate, grouped as hit, miss,
// pending and left out, each with the reason the server gave. Pure HTML from /api/rows plus the
// dialog's own table state ({ filters, sorts, pages } per table id); unitsController.js owns the DOM.
import { esc } from '../format.js';
import { dataTable, tableView } from './dataTable.js';
import { LABELS } from './fnConfig.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';
import { clearTable, setFilter } from './tableFilters.js';
import { nextSort } from './tableSort.js';
import { byFeatureTable } from './unitsByFeature.js';

const GROUPS = Object.freeze([
  { field: 'hits', id: 'units-hits', label: 'Counted as a hit', tone: 'ok' },
  { field: 'misses', id: 'units-misses', label: 'Counted as a miss', tone: 'fail' },
  { field: 'pending', id: 'units-pending', label: 'Pending', tone: 'pending' },
  { field: 'leftOut', id: 'units-left-out', label: 'Left out', tone: 'block', hideEmpty: true },
]);

// The one-line definition per rate (wording from METRICS-CATALOG.md); other rates show none.
const FORMULAS = Object.freeze({
  'plan.coverage.precision': 'Generated ÷ (generated + noise): AI draft scenarios kept or edited, against those deleted. A plan not approved yet is pending.',
  'plan.coverage.recall': 'Generated ÷ (generated + missing): scenarios in the approved plan that the AI draft already had.',
  'run.detection.precision': 'Confirmed findings ÷ findings with a verdict. A finding without a verdict yet is pending.',
  'run.detection.recall-observed': 'Found ÷ (found + missed at run + misclassified). Escapes missed at plan, filing or out of reach, and Won’t Fix, are left out.',
  'escape.recall': 'AI-found real defects ÷ (AI-found + confirmed escapes). Rejected, not-real, archived and Won’t Fix defects are left out.',
});

export const metricText = (metricId) => ({ title: LABELS[metricId] ?? metricId, formula: FORMULAS[metricId] ?? '' });

const answersTitle = (answers) => answers.map((a) => `${a.field} → ${a.to}${a.reason ? ` (“${a.reason}”)` : ''}`).join('\n');

const tags = (u) => {
  const answers = u.answers ?? [];
  return [
    u.corrected ? `<span class="stage-tag" title="${esc(answersTitle(answers))}">corrected</span>` : '',
    !u.corrected && answers.length ? `<span class="note" title="${esc(answersTitle(answers))}">answer on file, changes nothing</span>` : '',
    u.counted === false ? '<span class="chip chip-block">Won’t Fix, not counted</span>' : '',
  ].filter(Boolean).join(' ');
};

const laneOf = (u) => String(u.rowId ?? '').split(':')[0];
const HAS_EVIDENCE = new Set(['defect', 'run-finding', 'plan-scenario']);

const keyCell = (u) => {
  const lane = laneOf(u);
  if (lane === 'defect') return jiraLink(u.key);
  if (lane === 'run-finding') return `<span class="mono">${esc(u.key)}</span>${u.run ? `<span class="note units-run">${esc(u.run)}</span>` : ''}`;
  return `<span class="mono">${esc(u.key ?? u.rowId)}</span>`;
};

const evidenceCell = (u) => (HAS_EVIDENCE.has(laneOf(u))
  ? `<button type="button" class="ghost-button small" data-evidence="${esc(u.evidenceId)}" aria-label="Evidence for ${esc(u.key ?? u.rowId)}">Evidence</button>`
  : '<span class="muted">—</span>');

const rowHtml = (u) => `<tr>
    <th scope="row" class="units-key">${keyCell(u)}</th>
    <td class="cell-summary" title="${esc(u.title)}">${esc(u.title)}</td>
    <td class="mono">${esc(u.feature)}</td>
    <td class="mono">${esc(u.date)}</td>
    <td class="units-why">${esc(u.reason?.text ?? '—')} ${tags(u)}</td>
    <td>${evidenceCell(u)}</td>
  </tr>`;

const COLUMNS = Object.freeze([
  { key: 'key', label: 'Key' }, { key: 'title', label: 'Title', cls: 'cell-summary' }, { key: 'feature', label: 'Feature' },
  { key: 'date', label: 'Date' }, { key: 'why', label: 'Why', sort: (u) => u.reason?.text ?? '' }, { key: 'evidenceId', label: 'Evidence', sortable: false },
]);
const FILTERS = Object.freeze([['feature', 'Feature']]);

const newestFirst = (a, b) => String(b.date ?? '').localeCompare(String(a.date ?? ''))
  || String(a.key ?? '').localeCompare(String(b.key ?? ''), 'en', { numeric: true });

const group = (rows, tables) => (g) => {
  const list = rows[g.field] ?? [];
  if (g.hideEmpty && !list.length) return '';
  const table = dataTable({
    id: g.id, labelledBy: `${g.id}-h`, tableClass: 'units-table', columns: COLUMNS, filterColumns: FILTERS, rows: list,
    view: tableView(tables, g.id), rowHtml, empty: 'None.', defaultSort: newestFirst,
  });
  return `<section class="units-group" aria-labelledby="${g.id}-h">
      <h3 id="${g.id}-h">${chip(String(list.length), g.tone)} ${esc(g.label)}</h3>
      ${table}
    </section>`;
};

const head = ({ title, formula }) => `<header class="units-head">
    <div><p class="eyebrow">The units behind this number</p><h2 id="units-title">${esc(title)}</h2>
      ${formula ? `<p class="note">${esc(formula)}</p>` : ''}</div>
    <button type="button" class="ghost-button" data-units-close>Close</button>
  </header>`;

// The feature every group is filtered to (set by the By feature table), else null.
const chosenFeature = (tables) => {
  const values = GROUPS.map((g) => tables?.filters?.[g.id]?.feature ?? null);
  return values[0] && values.every((v) => v === values[0]) ? values[0] : null;
};

// meta: { title, formula }; rows: the /api/rows body; tables: { filters, sorts, pages }.
export const unitsDialog = (meta, rows, tables) => `${head(meta)}${byFeatureTable(rows, chosenFeature(tables))}${GROUPS.map(group(rows, tables)).join('')}`;

// Loading or failure, in the same frame so the dialog keeps its title and Close button.
export const unitsStatus = (meta, text) => `${head(meta)}<p class="note units-status" role="status">${esc(text)}</p>`;

const withPage = (tables, table, page) => ({ ...tables, pages: { ...tables.pages, [table]: page } });

// Every group filtered to one feature (or cleared with ''), each back on page 1.
const forFeature = (tables, value) => GROUPS.reduce((t, g) => withPage({ ...t, filters: setFilter(t.filters, g.id, 'feature', value) }, g.id, 1), tables);

// The dialog's table state → the next one. A sort, filter or clear returns that table to page 1.
export const nextUnitsTables = (tables, action) => {
  const { type, table } = action;
  if (type === 'page') return withPage(tables, table, Math.max(1, Math.trunc(Number(action.page)) || 1));
  if (type === 'sort') return withPage({ ...tables, sorts: nextSort(tables.sorts, table, action.column) }, table, 1);
  if (type === 'filter') return withPage({ ...tables, filters: setFilter(tables.filters, table, action.column, action.value) }, table, 1);
  if (type === 'clear') return withPage({ ...tables, filters: clearTable(tables.filters, table) }, table, 1);
  if (type === 'feature') return forFeature(tables, String(action.value ?? ''));
  return tables;
};
