// "Show the N behind this" (SPEC-data-accuracy §4.5): every unit of a rate, grouped as hit, miss,
// pending and left out, each with the reason the server gave. Pure HTML from /api/rows plus the
// dialog's own table state ({ filters, sorts, pages } per table id); unitsController.js owns the DOM.
import { esc } from '../format.js';
import { dataTable, tableView } from './dataTable.js';
import { LABELS } from './fnConfig.js';
import { jiraLink, jiraSearchUrl } from './jira.js';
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
  'areview.coverage': 'Failed TCs the review classed ÷ failed TCs. NOT ASSESSED is a miss; MultiJob parents are left out (their failures are their children’s).',
  'areview.fallback': 'Failed TCs whose hand check fell back or that were NOT ASSESSED ÷ failed TCs. MultiJob parents and IMAGE calls are left out.',
  'areview.field-completeness': 'Possible-prod calls with every STR field resolved, or reproduced by their own conclusive hand check ÷ possible-prod calls. A quarantined case file is pending.',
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

// A fix unit's PR under its key (SPEC-areview-metric-fixes ask 5): the link, then its days.
const prDays = (pr) => [pr.openedAt ? `opened ${pr.openedAt}` : '', pr.mergedAt ? `merged ${pr.mergedAt}` : pr.state === 'CLOSED' ? 'not merged' : '']
  .filter(Boolean).join(' · ');
const prLines = (pr) => {
  if (!pr?.url) return '';
  const days = prDays(pr);
  return `<a class="units-pr mono" href="${esc(pr.url)}" target="_blank" rel="noopener noreferrer">${esc(pr.ref)}</a>${days ? `<span class="note units-pr-days">${esc(days)}</span>` : ''}`;
};

// A delivery defect's PRs (T4): repo#number linked to the PR, then its author class and state.
const PR_CLASS = Object.freeze({ moss: () => 'MOSS', person: (p) => `person (${p.author})` });
// T5: a closed MOSS PR also shows its close reason (moss.close-reason), or that it is still asked.
const closeNote = (p) => (p.closeReason ? ` · close reason: ${p.closeReason}` : '');
const defectPrLine = (p) => `<span class="units-pr-line">${p.url ? `<a class="units-pr mono" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.ref)}</a>` : `<span class="mono">${esc(p.ref)}</span>`} <span class="note">${esc(`${(PR_CLASS[p.authorClass] ?? (() => p.authorClass))(p)} · ${p.state}${closeNote(p)}`)}</span></span>`;
const defectPrs = (prs) => (prs?.length ? prs.map(defectPrLine).join('') : '<span class="note units-pr-line">no PR found</span>');

// T6: the method of an attributed defect (customer.by-feature), or "not mapped".
const methodLine = (u) => (Object.hasOwn(u, 'method') ? `<span class="note units-method">${esc(u.method ? `method: ${u.method}` : 'not mapped')}</span>` : '');

const keyCell = (u) => {
  const lane = laneOf(u);
  if (lane === 'defect' || lane === 'delivery-feature') return jiraLink(u.key);
  // A delivery defect (T3): its status, resolution and Regression under the key, then its PRs (T4).
  if (lane === 'delivery-defect') return `${jiraLink(u.key)}${u.run ? `<span class="note units-run">${esc(u.run)}</span>` : ''}${defectPrs(u.prs)}`;
  // T6: a customer defect (or one only a causation.json names): its state, then its attribution method.
  if (lane === 'delivery-customer' || lane === 'delivery-causation') return `${jiraLink(u.key)}${u.run ? `<span class="note units-run">${esc(u.run)}</span>` : ''}${methodLine(u)}`;
  return `<span class="mono">${esc(u.key ?? u.rowId)}</span>${u.run ? `<span class="note units-run">${esc(u.run)}</span>` : ''}${prLines(u.pr)}`;
};

// The server sets evidenceId only where it builds a bundle (SPEC-unit-details §1 N1).
const evidenceCell = (u) => (u.evidenceId
  ? `<button type="button" class="ghost-button small" data-evidence="${esc(u.evidenceId)}" aria-label="Evidence for ${esc(u.key ?? u.rowId)}">Evidence</button>`
  : '<span class="muted">—</span>');

// The owner's notes (SPEC-unit-details §2.1): under the Why, each with its day; a Note button per
// row opens the note form (unitsController.js). Notes never change a number.
const noteLine = (n) => `<p class="units-note"><span class="note">Your note, ${esc(String(n.at ?? '').slice(0, 10))}:</span> ${esc(n.note).replace(/\n/g, '<br>')}</p>`;
const noteButton = (u) => `<button type="button" class="ghost-button small units-note-button" data-note-row="${esc(u.rowId)}"${u.noteDetail ? ` data-note-detail="${esc(u.noteDetail)}"` : ''} aria-label="Add a note on ${esc(u.key ?? u.rowId)}">Note</button>`;

// The form a Note button opens under its row; unitsController.js inserts it and posts it.
export const noteForm = (rowId, detail = '') => `<div class="units-note-form" data-note-form="${esc(rowId)}" data-note-detail="${esc(detail)}">
    <label class="note">Your note (saved with your answers; it changes no number)
      <textarea rows="3" maxlength="2000"></textarea></label>
    <p><button type="button" class="ghost-button small" data-note-save>Save note</button>
      <button type="button" class="ghost-button small" data-note-cancel>Cancel</button></p>
    <p class="note" role="status" data-note-status></p>
  </div>`;

// Lanes whose key cell holds long lines (a delivery defect's state and PRs) wrap, so the Why stays in view.
const WRAPPED = new Set(['delivery-defect', 'delivery-pr', 'delivery-customer', 'delivery-causation']);
const rowHtml = (u) => `<tr>
    <th scope="row" class="units-key${WRAPPED.has(laneOf(u)) ? ' units-key-wrap' : ''}">${keyCell(u)}</th>
    <td class="cell-summary" title="${esc(u.title)}">${esc(u.title)}</td>
    <td class="mono">${esc(u.feature)}</td>
    <td class="mono">${esc(u.date)}</td>
    <td class="units-why">${esc(u.reason?.text ?? '—')} ${tags(u)}${(u.notes ?? []).map(noteLine).join('')} ${noteButton(u)}</td>
    <td>${evidenceCell(u)}</td>
  </tr>`;

const COLUMNS = Object.freeze([
  { key: 'key', label: 'Key' }, { key: 'title', label: 'Title', cls: 'cell-summary' }, { key: 'feature', label: 'Feature' },
  { key: 'date', label: 'Date' }, { key: 'why', label: 'Why', sort: (u) => u.reason?.text ?? '' }, { key: 'evidenceId', label: 'Evidence', sortable: false },
]);
const FILTERS = Object.freeze([['feature', 'Feature']]);

const newestFirst = (a, b) => String(b.date ?? '').localeCompare(String(a.date ?? ''))
  || String(a.key ?? '').localeCompare(String(b.key ?? ''), 'en', { numeric: true });

// rows.labels (Feature delivery: Measured, Looped back …) renames the groups and hides the empty ones.
const groupLabel = (rows, g) => rows.labels?.[g.field] ?? (g.field === 'hits' && rows.display?.hitsLabel ? rows.display.hitsLabel : g.label);
const group = (rows, tables) => (g) => {
  const list = rows[g.field] ?? [];
  if ((g.hideEmpty || rows.labels) && !list.length) return '';
  const label = groupLabel(rows, g);
  const table = dataTable({
    id: g.id, labelledBy: `${g.id}-h`, tableClass: 'units-table', columns: COLUMNS, filterColumns: FILTERS, rows: list,
    view: tableView(tables, g.id), rowHtml, empty: 'None.', defaultSort: newestFirst,
  });
  return `<section class="units-group" aria-labelledby="${g.id}-h">
      <h3 id="${g.id}-h">${chip(String(list.length), g.tone)} ${esc(label)}</h3>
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

// A hits-only rate (SPEC-unit-details §2.2): the server's display block names the hit group and
// counts the units it does not list; only the hit group is drawn.
const notListedLine = (display) => `<p class="note units-not-listed">${esc(String(display.notListed.count))} ${esc(display.notListed.text)}</p>`;
// The population of a hits-only rate as a Jira filter (customer escapes): text, copy, open in Jira.
const populationBlock = (p) => (p?.jql ? `<div class="units-population"><p class="note">${esc(p.note ?? '')}</p>
    <pre class="evidence-text units-jql">${esc(p.jql)}</pre>
    <p><button type="button" class="ghost-button small" data-copy="${esc(p.jql)}">Copy JQL</button>
      <a class="link-button" href="${esc(jiraSearchUrl(p.jql))}" target="_blank" rel="noopener noreferrer">Open in Jira</a></p></div>` : '');
const groupsOf = (rows) => (rows.display ? GROUPS.filter((g) => g.field === 'hits') : GROUPS);

// meta: { title, formula }; rows: the /api/rows body; tables: { filters, sorts, pages }.
// A Feature delivery panel (rows.labels) has no By feature table: every unit is a feature.
export const unitsDialog = (meta, rows, tables) => `${head(meta)}${rows.labels ? '' : byFeatureTable(rows, chosenFeature(tables))}${groupsOf(rows).map(group(rows, tables)).join('')}${rows.display ? `${notListedLine(rows.display)}${populationBlock(rows.display.population)}` : ''}`;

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
