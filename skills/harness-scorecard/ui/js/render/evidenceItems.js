// List items shared by the evidence panels (SPEC-data-accuracy §4.7, §4.9, SPEC-records-only T39). Pure HTML;
// every string escaped. Files are buttons (data-evidence-open) for the viewer; a task-metric record path is text
// to copy (records are never served), never a link.
import { esc, plural, usd } from '../format.js';

const NONE = '<li class="note">none</li>';
export const list = (items) => `<ul class="evidence-list">${items.filter(Boolean).join('') || NONE}</ul>`;
export const nameOf = (path) => String(path).split('/').at(-1);
export const shown = (value) => esc(value ?? '—');

export const openButton = (path, label) => `<button type="button" class="link-button" data-evidence-open="${esc(path)}" aria-expanded="false">${esc(label)}</button>`;
export const fileItem = (path, label) => (path ? `<li>${openButton(path, label)} <span class="mono note evidence-path">${esc(path)}</span></li>` : '');
export const copyButton = (value, label) => `<button type="button" class="ghost-button small" data-copy="${esc(value)}">${esc(label)}</button>`;

// --- unread run folders ------------------------------------------------------------------
// Session receipts exist only in the current run format, so an unread folder with receipts is a run
// that has not written test-results.md yet; without them it is an older format.
const hasReceipts = (r) => (r.session?.receipts ?? []).length > 0;
export const unreadLabel = (r) => (hasReceipts(r) ? 'no test-results.md yet' : 'older format, not read');
export const unreadNote = (r) => `<p class="note">This run folder ${hasReceipts(r)
  ? 'has no test-results.md yet (still running, or stopped before writing it), so it was not read'
  : 'is in an older format and was not read'}: <span class="mono">${esc(r.ref)}</span></p>`;

// --- sessions ------------------------------------------------------------------------------
const cost = (r) => (typeof r.costUsd === 'number' ? usd(r.costUsd) : 'cost not recorded');
const minuteUtc = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : null);
const sessionNote = (r) => [`model ${shown(r.model)}`, esc(cost(r)), minuteUtc(r.startedAt)].filter(Boolean).join(' · ');
const receiptLink = (r) => (r.file ? openButton(r.file, 'receipt') : '<span class="note">no receipt file</span>');

// r: { file, runtime, sessionId, model, costUsd, startedAt?, role? }
export const receiptItem = (r) => `<li>Session <span class="mono">${shown(r.sessionId)}</span>${r.sessionId ? ` ${copyButton(r.sessionId, 'Copy id')}` : ''}
    ${r.role ? `<span class="stage-tag">${esc(r.role)}</span>` : ''}
    <span class="note">${sessionNote(r)}</span> ${receiptLink(r)}</li>`;

export const sessionList = (receipts, laneBrief) => list([
  ...(receipts ?? []).map(receiptItem),
  laneBrief ? fileItem(laneBrief, 'Lane brief (the prompt the lane got)') : '',
]);

// --- task-metric records -------------------------------------------------------------------
// r: { path, skill, taskType, model, costUsd, costSource, attempts } (evidenceParts.mjs recordsUnder).
const recordCost = (r) => (typeof r.costUsd === 'number' ? `${usd(r.costUsd)}${r.costSource ? ` (${r.costSource})` : ''}` : `cost not recorded${r.costSource ? ` (${r.costSource})` : ''}`);
const attemptsOf = (r) => {
  const attempts = r.attempts ?? [];
  const kinds = attempts.map((a) => [a.kind, typeof a.costUsd === 'number' ? usd(a.costUsd) : null].filter(Boolean).join(' ')).join(', ');
  return attempts.length ? `${plural(attempts.length, 'attempt')}${kinds ? `: ${kinds}` : ''}` : 'no attempt';
};
export const recordItem = (r) => `<li>${shown(r.taskType)} <span class="note">${[`model ${shown(r.model)}`, esc(recordCost(r)), esc(attemptsOf(r))].join(' · ')}</span>
    <span class="mono note evidence-path">${shown(r.path)}</span>${r.path ? ` ${copyButton(r.path, 'Copy path')}` : ''}</li>`;

export const recordList = (records) => ((records ?? []).length
  ? list(records.map(recordItem)) : '<p class="note">No task-metric record for this folder.</p>');
