// AI-discovered defect lists by the Jira Regression field (owner 2026-11-17). Pure HTML from
// /api/ai-defects: Regression = Yes on Automation review, Found by new feature testing on New feature test.
import { esc } from '../format.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';

const LINKED_BY = {
  'pipeline-tc': ['Pipeline TC', 'ok'], 'ticket-tc': ['TC in the ticket', 'ok'], run: ['qa-test-run finding', 'ok'],
  'regression-field': ['Regression field only', 'pending'],
};
const linkedChip = (basis) => {
  const [text, tone] = LINKED_BY[basis] ?? ['Not linked', 'block'];
  return chip(text, tone);
};

const defectRow = (d) => `<tr><th scope="row">${jiraLink(d.key)}</th><td class="mono">${esc(d.created)}</td>
    <td>${esc(d.status ?? '')}${d.resolution ? ` <span class="note">· ${esc(d.resolution)}</span>` : ''}</td>
    <td>${linkedChip(d.linkedBy)}${d.tcIds.length ? ` <span class="note mono">${esc(d.tcIds.join(', '))}</span>` : ''}</td>
    <td class="mono">${esc(d.featureKeys.join(', ') || '—')}</td></tr>`;

const KINDS = {
  regression: { id: 'h-ai-regression', title: 'Regression defects found by AI', note: 'ai-discovered and Jira Regression = Yes, by created date.' },
  newFeature: { id: 'h-ai-new-feature', title: 'New-feature defects found by AI', note: 'ai-discovered and Jira Regression = Found by new feature testing, by created date.' },
};

const SPLIT = [['yes', 'Yes'], ['new-feature', 'Found by new feature testing'], ['no', 'No'], ['other', 'Other'], ['unset', 'Not set']];
const splitLine = (counts) => SPLIT.filter(([k]) => k !== 'other' || counts.other)
  .map(([k, label]) => `${label} ${counts[k] ?? 0}`).join(' · ');

// kind: 'regression' | 'newFeature'
export const aiDefectList = (kind, body) => {
  const k = KINDS[kind];
  const list = body[kind] ?? [];
  return `<div class="ai-defects">
    <h3 id="${k.id}">${esc(k.title)} <span class="muted">(${list.length})</span></h3>
    <p class="note">${esc(k.note)} By the Jira Regression field: ${esc(splitLine(body.byRegression ?? {}))} (every AI-claimed defect in this span).</p>
    ${list.length ? `<div class="table-scroll"><table class="ai-defect-table" aria-labelledby="${k.id}">
      <thead><tr><th scope="col">Defect</th><th scope="col">Created</th><th scope="col">Status</th><th scope="col">Linked by</th><th scope="col">Feature</th></tr></thead>
      <tbody>${list.map(defectRow).join('')}</tbody></table></div>` : '<p class="empty">None in this span.</p>'}
  </div>`;
};
