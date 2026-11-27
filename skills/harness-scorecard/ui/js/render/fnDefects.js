// AI-discovered defect lists by the Jira Regression field (owner 2026-11-17). Pure HTML from
// /api/ai-defects: Regression = Yes on Automation review, Found by new feature testing on New feature test.
// Jira columns, filters and sorts per SPEC-nft-authentic §4.8; newest Jira update first, paged
// (SPEC-data-accuracy §4.6).
import { esc } from '../format.js';
import { dataTable, newestUpdateFirst, tableView } from './dataTable.js';
import { evidenceButton } from './evidencePanel.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';
import { DEFECT_FILTERS, JIRA_COLUMNS, defectStatus, jiraCells, withFeature } from './tableCells.js';

const LINKED_BY = {
  'pipeline-tc': ['Pipeline TC', 'ok'], 'ticket-tc': ['TC in the ticket', 'ok'], run: ['qa-test-run finding', 'ok'],
  'regression-field': ['Regression field only', 'pending'],
};
const linkedText = (basis) => (LINKED_BY[basis] ?? ['Not linked'])[0];
const linkedChip = (basis) => {
  const [text, tone] = LINKED_BY[basis] ?? ['Not linked', 'block'];
  return chip(text, tone);
};

// The new-feature list opens each defect's evidence (SPEC-data-accuracy §4.7); the regression list
// does not (its sources are Automation review triage, out of scope).
const keyCell = (d, withEvidence) => `<th scope="row">${jiraLink(d.key)}${withEvidence ? ` ${evidenceButton(`defect:${d.key}`, d.key)}` : ''}</th>`;

const defectRow = (withEvidence) => (d) => `<tr>${keyCell(d, withEvidence)}${jiraCells(d, defectStatus(d))}<td class="mono">${esc(d.created)}</td><td class="mono">${esc(d.updated ?? '—')}</td>
    <td>${linkedChip(d.linkedBy)}${d.tcIds.length ? ` <span class="note mono">${esc(d.tcIds.join(', '))}</span>` : ''}</td>
    <td class="mono">${esc(d.featureKeys.join(', ') || '—')}</td></tr>`;

const COLUMNS = [
  { key: 'key', label: 'Defect' }, ...JIRA_COLUMNS, { key: 'created', label: 'Created' }, { key: 'updated', label: 'Updated' },
  { key: 'linkedBy', label: 'Linked by', sort: (d) => linkedText(d.linkedBy) }, { key: 'feature', label: 'Feature' },
];

const KINDS = {
  regression: { table: 'ai-regression', id: 'h-ai-regression', title: 'Regression defects found by AI', note: 'ai-discovered and Jira Regression = Yes, by created date.' },
  newFeature: { table: 'ai-new-feature', id: 'h-ai-new-feature', title: 'New-feature defects found by AI', note: 'ai-discovered and Jira Regression = Found by new feature testing, by created date.' },
};

const SPLIT = [['yes', 'Yes'], ['new-feature', 'Found by new feature testing'], ['no', 'No'], ['other', 'Other'], ['unset', 'Not set']];
const splitLine = (counts) => SPLIT.filter(([k]) => k !== 'other' || counts.other)
  .map(([k, label]) => `${label} ${counts[k] ?? 0}`).join(' · ');

const heading = (tag, k, list) => `<${tag} id="${k.id}">${esc(k.title)} <span class="muted">(${list.length})</span></${tag}>`;
const noteText = (k, body) => `${esc(k.note)} By the Jira Regression field: ${esc(splitLine(body.byRegression ?? {}))} (every AI-claimed defect in this span).`;
const defectTable = (kind, k, list, tables) => dataTable({ id: k.table, labelledBy: k.id, tableClass: 'ai-defect-table', columns: COLUMNS, filterColumns: DEFECT_FILTERS, rows: list.map(withFeature('featureKeys')), view: tableView(tables, k.table), rowHtml: defectRow(kind === 'newFeature'), empty: 'None in this span.', defaultSort: newestUpdateFirst });

// kind: 'regression' | 'newFeature'; tables: the page's table filters and sorts. A list under a section's tiles.
export const aiDefectList = (kind, body, tables) => {
  const k = KINDS[kind];
  const list = body[kind] ?? [];
  return `<div class="ai-defects">
    ${heading('h3', k, list)}
    <p class="note">${noteText(k, body)}</p>
    ${defectTable(kind, k, list, tables)}
  </div>`;
};

// The same list as a section of its own, titled with its count (SPEC-nft-tab-layout L1: New feature test's last
// section). One heading: the h2 keeps the list's heading id, so the table stays labelled by it.
export const aiDefectSection = (kind, body, tables) => {
  const k = KINDS[kind];
  const list = body[kind] ?? [];
  return `<section class="section" aria-labelledby="${k.id}">
    <div class="section-head">${heading('h2', k, list)}<p>${noteText(k, body)}</p></div>
    ${defectTable(kind, k, list, tables)}
  </section>`;
};
