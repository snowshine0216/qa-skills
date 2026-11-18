// New feature test → Escapes (SPEC-stage-3 §6). Pure HTML from /api/functions → escapes: headline
// counts, the codebook line, escapes by week (and by code once a codebook is signed) and the
// confirmed escape list. English only.
import { esc, whole } from '../format.js';
import { STEP_WORDS, weeklyByCodeTable, weeklyTable } from './fnEscapeWeeks.js';
import { evidenceButton } from './evidencePanel.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';
import { dataTable, newestUpdateFirst, tableView } from './dataTable.js';
import { DEFECT_FILTERS, JIRA_COLUMNS, jiraCells } from './tableCells.js';

export { STEP_WORDS } from './fnEscapeWeeks.js';

const COUNTS = [
  ['candidates', 'Escape candidates waiting', () => 'answer them under Needs your input'],
  ['confirmed', 'Confirmed escapes', (c) => `owner-confirmed · ${whole(c.rejected)} rejected as not an escape`],
  ['customer', 'Customer escapes', () => 'confirmed escapes a customer reported'],
];

const countStrip = (counts) => `<dl class="fn-counts escape-counts">${COUNTS.map(([id, label, sub]) =>
  `<div class="fn-count"><dt>${esc(label)}</dt><dd>${whole(counts[id] ?? 0)}</dd><dd class="fn-count-sub">${esc(sub(counts))}</dd></div>`).join('')}</dl>`;

const codebookLine = (cb) => (cb.signed
  ? '<p class="note escape-codebook">Codebook: signed.</p>'
  : `<p class="note escape-codebook">Codebook: not yet (${whole(cb.confirmed)} of about ${whole(cb.target)} confirmed escapes)</p>`);

const codeText = (e) => (e.code && e.codeRetired ? `${e.code} (retired)` : e.code ?? '—');
const labelCell = (e) => (e.labelInJira ? chip('yes', 'ok') : chip('not yet', 'pending'));

// A Won't Fix confirmed escape stays listed (it is still the owner's answer) but no recall counts it.
const notCountedTag = (e) => (e.counted === false ? ' <span class="stage-tag">Won\'t Fix, not counted</span>' : '');

const escapeRow = (e) => `<tr><th scope="row">${jiraLink(e.key)} ${evidenceButton(`defect:${e.key}`, e.key)}${notCountedTag(e)}</th>${jiraCells(e)}<td class="mono">${esc(e.feature ?? '—')}</td>
    <td class="mono">${esc(e.created)}</td><td class="mono">${esc(e.updated ?? '—')}</td><td>${esc(STEP_WORDS[e.missedAt] ?? e.missedAt)}</td><td class="mono">${esc(codeText(e))}</td>
    <td>${e.customer ? chip('customer', 'fail') : ''}</td><td>${labelCell(e)}</td><td class="escape-reason">${esc(e.reason ?? '—')}</td></tr>`;

const COLUMNS = [
  { key: 'key', label: 'Defect' }, ...JIRA_COLUMNS, { key: 'feature', label: 'Feature' }, { key: 'created', label: 'Created' }, { key: 'updated', label: 'Updated' },
  { key: 'missedAt', label: 'Missed at', sort: (e) => STEP_WORDS[e.missedAt] ?? e.missedAt }, { key: 'code', label: 'Code' },
  { key: 'customer', label: 'Customer', sort: (e) => (e.customer ? 'customer' : null) },
  { key: 'labelInJira', label: 'Label in Jira', sort: (e) => (e.labelInJira ? 'yes' : 'not yet') }, { key: 'reason', label: 'Reason' },
];

const escapeList = (list, tables) => dataTable({
  id: 'escapes', labelledBy: 'h-escape-list', tableClass: 'escape-table', columns: COLUMNS, filterColumns: DEFECT_FILTERS,
  rows: list, view: tableView(tables, 'escapes'), rowHtml: escapeRow, empty: 'No confirmed escapes yet.', defaultSort: newestUpdateFirst,
});

// escapes: the New feature test block from /api/functions; nothing before it exists.
export const escapeSection = (escapes, tables) => {
  if (!escapes) return '';
  return `<div class="escapes">
    ${countStrip(escapes.counts)}
    ${codebookLine(escapes.codebook)}
    <h3 class="sub-head" id="h-escape-weeks">Escapes by week</h3>
    <p class="note">Escape recall = AI-found real defects ÷ (those + confirmed escapes), by the defect's created week. Bars: confirmed escapes by the step they slipped through.</p>
    ${weeklyTable(escapes.weekly)}
    ${weeklyByCodeTable(escapes.weeklyByCode, escapes.codebook.codes)}
    <h3 class="sub-head" id="h-escape-list">Confirmed escapes <span class="muted">(${escapes.list.length})</span></h3>
    ${escapeList(escapes.list, tables)}
  </div>`;
};
