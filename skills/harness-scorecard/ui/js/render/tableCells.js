// The Jira display columns every defect and feature table shows (SPEC-nft-authentic §4.8):
// Summary, Project, Release, Assignee, Status, Labels. Pure HTML; every Jira text is escaped.
import { esc } from '../format.js';

export const JIRA_COLUMNS = Object.freeze([
  { key: 'summary', label: 'Summary' }, { key: 'project', label: 'Project' }, { key: 'release', label: 'Release' },
  { key: 'assignee', label: 'Assignee' }, { key: 'status', label: 'Status' }, { key: 'labels', label: 'Labels' },
]);

export const JIRA_FILTERS = Object.freeze([['project', 'Project'], ['release', 'Release'], ['assignee', 'Assignee'], ['status', 'Status'], ['labels', 'Labels']]);
export const DEFECT_FILTERS = Object.freeze([...JIRA_FILTERS, ['feature', 'Feature']]);

const dash = '<span class="muted">—</span>';
const text = (value) => (value === null || value === undefined || value === '' ? dash : esc(value));

// A list column (Release) shown as its values joined, or a dash when it has none.
const listText = (values) => (Array.isArray(values) ? text(values.join(', ')) : text(values));

const summaryCell = (summary) => (summary ? `<td class="cell-summary" title="${esc(summary)}">${esc(summary)}</td>` : `<td class="cell-summary">${dash}</td>`);

export const labelsCell = (labels = []) =>
  `<td class="cell-labels">${labels.length ? labels.map((l) => `<span class="chip chip-model">${esc(l)}</span>`).join(' ') : dash}</td>`;

// A defect's status with its resolution beside it.
export const defectStatus = (r) => `${text(r.status)}${r.resolution ? ` <span class="note">· ${esc(r.resolution)}</span>` : ''}`;

// statusHtml: the status cell's content (default: the status text).
export const jiraCells = (r, statusHtml = text(r.status)) =>
  `${summaryCell(r.summary)}<td class="mono">${text(r.project)}</td><td class="mono">${listText(r.release)}</td><td>${text(r.assignee)}</td><td>${statusHtml}</td>${labelsCell(r.labels)}`;

// Defect rows name their features as a list; the Feature filter matches any of them.
export const withFeature = (keys) => (r) => ({ ...r, feature: r[keys] ?? [] });
