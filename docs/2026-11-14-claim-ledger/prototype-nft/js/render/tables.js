// Defect and feature tables (spec §4.8): Summary, Project, Release, Assignee, Labels; dropdown filters
// (Labels matches any label on the row) and sortable headers. Pure HTML: state in, rows out.
import { applyFilters, optionsFor } from '../filters.js';
import { chip, esc, jiraLink, newBadge, ratioText } from '../format.js';
import { ariaSort, sortRows } from '../sorting.js';

const STEP = { plan: 'plan', run: 'run', misclassified: 'misclassified', filing: 'filing', 'out-of-reach': 'out of reach' };
const STATE_CHIP = { 'ai-found': ['AI-found', 'ok'], confirmed: ['leaked', 'fail'], rejected: ['not an escape', 'pending'], candidate: ['candidate', 'block'] };
const ARROW = { ascending: ' ▲', descending: ' ▼', none: '' };

const select = (tableId, column, label, rows, current) => `<label class="proto-filter">${esc(label)}
    <select data-table="${tableId}" data-column="${column}">
      <option value="">All</option>
      ${optionsFor(rows, column).map((v) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(v)}</option>`).join('')}
    </select></label>`;

const filterBar = (tableId, columns, rows, filters, shown) => `<div class="proto-filters" role="group" aria-label="Filters">
    ${columns.map(([col, label]) => select(tableId, col, label, rows, filters[col])).join('')}
    <button type="button" class="bar-button" data-clear="${tableId}">Clear filters</button>
    <span class="note" aria-live="polite">${shown} of ${rows.length} shown</span>
  </div>`;

// columns: [key, label, extraClass?]; a header is a button that cycles asc → desc → default.
const head = (tableId, columns, sort) => `<thead><tr>${columns.map(([key, label, cls = '']) => {
  const state = ariaSort(sort, key);
  return `<th scope="col" class="${cls}" aria-sort="${state}"><button type="button" class="proto-sort" data-sort-table="${tableId}" data-sort-column="${key}">${esc(label)}${ARROW[state]}</button></th>`;
}).join('')}<th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>`;

const labelsCell = (labels) => `<td class="proto-labels">${labels.length ? labels.map((l) => `<span class="chip chip-model">${esc(l)}</span>`).join(' ') : '<span class="muted">—</span>'}</td>`;
const summaryCell = (text) => `<td class="proto-summary" title="${esc(text)}">${esc(text)}</td>`;
const commonCells = (r) => `${summaryCell(r.summary)}<td class="mono">${esc(r.project)}</td><td class="mono">${esc(r.release)}</td><td>${esc(r.assignee)}</td>`;

const defectRow = (r) => {
  const [text, tone] = STATE_CHIP[r.escapeState] ?? ['—', 'pending'];
  return `<tr><th scope="row">${jiraLink(r.key)}</th>${commonCells(r)}
    <td>${esc(r.status)}${r.resolution && r.resolution !== 'Done' ? ` <span class="note">· ${esc(r.resolution)}</span>` : ''}</td>
    ${labelsCell(r.labels)}
    <td class="mono">${esc(r.feature ?? '—')}</td><td>${r.escapeState ? chip(text, tone) : ''}${r.missedAt ? ` <span class="note">missed at ${esc(STEP[r.missedAt])}</span>` : ''}</td>
    <td class="mono">${esc(r.created)}</td><td></td></tr>`;
};

const DEFECT_COLUMNS = [['key', 'Defect'], ['summary', 'Summary'], ['project', 'Project'], ['release', 'Release'], ['assignee', 'Assignee'],
  ['status', 'Status'], ['labels', 'Labels'], ['feature', 'Feature'], ['escapeState', 'Escape'], ['created', 'Created']];
const DEFECT_FILTERS = [['project', 'Project'], ['release', 'Release'], ['assignee', 'Assignee'], ['status', 'Status'], ['labels', 'Labels'], ['feature', 'Feature']];

const shownRows = (rows, filters, sort) => sortRows(applyFilters(rows, filters), sort);

export const defectTable = ({ id, title, note, rows, filters = {}, sort }) => {
  const shown = shownRows(rows, filters, sort);
  return `<div class="ai-defects">
    <h3 id="h-${id}">${esc(title)} <span class="muted">(${rows.length})</span> ${newBadge('NEW COLUMNS · FILTERS · SORT')}</h3>
    <p class="note">${esc(note)} Click a column header to sort.</p>
    ${filterBar(id, DEFECT_FILTERS, rows, filters, shown.length)}
    <div class="table-scroll"><table class="ai-defect-table proto-table" aria-labelledby="h-${id}">
      ${head(id, DEFECT_COLUMNS, sort)}
      <tbody>${shown.map(defectRow).join('') || '<tr><td colspan="11" class="empty">No rows match these filters.</td></tr>'}</tbody></table></div>
  </div>`;
};

const planCell = (r) => `${r.plan ? ratioText(r.plan) : '<span class="note">no frozen draft</span>'}${r.rebuilt ? ` ${chip('rebuilt', 'block')}` : ''}`;

const featureRow = (r) => `<tr><th scope="row">${jiraLink(r.key)}</th>${commonCells(r)}<td>${esc(r.status)}</td>${labelsCell(r.labels)}
    <td class="num">${planCell(r)}</td>
    <td class="num">${r.aiFound}</td><td class="num${r.leaked ? ' tone-text-fail' : ''}">${r.leaked}</td>
    <td class="num">${ratioText(r.recall)}</td><td class="num">${ratioText(r.customer)}</td>
    <td><button type="button" class="row-action link-button">Filter to this</button></td></tr>`;

const FEATURE_COLUMNS = [['key', 'Feature'], ['summary', 'Summary'], ['project', 'Project'], ['release', 'Release'], ['assignee', 'Assignee'],
  ['status', 'Status'], ['labels', 'Labels'], ['plan', 'Plan recall', 'num'], ['aiFound', 'AI-found real', 'num'], ['leaked', 'Leaked', 'num'],
  ['recall', 'Escape recall', 'num'], ['customer', 'Customer escapes', 'num']];
const FEATURE_FILTERS = [['project', 'Project'], ['release', 'Release'], ['assignee', 'Assignee'], ['status', 'Status'], ['labels', 'Labels']];

export const featureTable = ({ rows, filters = {}, sort }) => {
  const shown = shownRows(rows, filters, sort);
  return `<section class="section" aria-labelledby="h-by-feature">
    <div class="section-head"><h2 id="h-by-feature">By feature ${newBadge('ESCAPE COLUMNS · FILTERS · SORT')}</h2>
      <p>AI-found real, Leaked and Escape recall come from the defects on each feature (escape population). Customer escapes is the old “Escapes” column. Click a column header to sort.</p></div>
    ${filterBar('features', FEATURE_FILTERS, rows, filters, shown.length)}
    <div class="table-scroll"><table class="feature-table proto-table" aria-labelledby="h-by-feature">
      ${head('features', FEATURE_COLUMNS, sort)}
      <tbody>${shown.map(featureRow).join('') || '<tr><td colspan="13" class="empty">No rows match these filters.</td></tr>'}</tbody></table></div>
  </section>`;
};
