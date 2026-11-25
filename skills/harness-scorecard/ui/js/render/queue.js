// "Needs your input" queue (METRICS-CATALOG §7). Pure HTML builder; main.js posts the answers.
// Possible-prod questions are grouped by their latest call day; each day offers one bulk answer.
// Escape cards (SPEC-stage-3 §3) show the key as a Jira link and a customer chip when set.
// Match cards (SPEC-data-accuracy §4.3) list their candidates and an "Another key" input; the
// button carries data-answer-input, so main.js sends `other:<typed key>`.
// MOSS close cards (SPEC-feature-delivery §5.2, T5) link the PR and show the defect and the last comment.
import { esc } from '../format.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';
import { MOSS_CLOSE_KIND, mossCloseBody, mossCloseTitle } from './queueMossClose.js';

const KIND_LABEL = {
  'defect-verdict': 'Defect', 'risky-approval': 'Risky change', 'plan-match': 'Plan match', 'prod-call': 'Possible prod',
  'escape-candidate': 'Escape candidate', 'escape-reason': 'Escape: where was it missed?', 'escape-label-retry': 'Label not in Jira yet',
  'escape-code': 'Escape code', 'finding-verdict': 'Run finding', 'finding-match': 'Run finding', 'finding-unfiled': 'Run finding', 'escape-restep': 'Escape step',
  'fix-proposal': 'Fix: proposal only', 'image-call': 'IMAGE call', [MOSS_CLOSE_KIND]: 'MOSS PR closed',
  'attribution-check': 'Attribution check',
};
const ESCAPE_KINDS = new Set(['escape-candidate', 'escape-reason', 'escape-label-retry', 'escape-code', 'escape-restep']);
const titleOf = (item) => {
  if (item.kind === MOSS_CLOSE_KIND) return mossCloseTitle(item);
  return ESCAPE_KINDS.has(item.kind) ? jiraLink(item.title) : `<span class="mono">${esc(item.title)}</span>`;
};
// A MOSS close card (T5) shows the defect and the last reviewer comment instead of the one-line detail.
const bodyOf = (item) => (item.kind === MOSS_CLOSE_KIND ? mossCloseBody(item) : `<p class="note">${esc(item.detail)}</p>`);

const answerButtons = (item) =>
  item.answers.map((a) => `<button type="button" class="ghost-button" data-item="${esc(item.id)}" data-answer="${esc(a.id)}">${esc(a.label)}</button>`).join('');

// Answers that record no correction need no reason (the server agrees): no box, and main.js skips
// the reason check for a card without one.
const RECORDS_NOTHING = new Set(['escape-label-retry']);
// A proposal-only fix card (SPEC-verify-areview-cost D7): the free text is the answer itself.
const REASON_LABEL = { 'fix-proposal': 'Why (required)', [MOSS_CLOSE_KIND]: 'Why (required)', 'attribution-check': 'Why (required)' };
const reasonBox = (item) => (RECORDS_NOTHING.has(item.kind) ? '' : `<label class="queue-reason">${esc(REASON_LABEL[item.kind] ?? 'Reason (required)')}
      <textarea rows="2" data-reason-for="${esc(item.id)}" required></textarea>
    </label>`);

const card = (item) => `<li class="queue-item" data-item-id="${esc(item.id)}">
    <div class="queue-head"><span class="stage-tag">${esc(KIND_LABEL[item.kind] ?? item.kind)}</span> ${titleOf(item)}${item.customer ? ` ${chip('customer', 'fail')}` : ''}</div>
    <p class="queue-question">${esc(item.question)}</p>
    ${bodyOf(item)}
    ${isMatch(item) ? candidateList(item.candidates ?? []) : ''}
    ${reasonBox(item)}
    <div class="queue-answers">${answerButtons(item)}</div>
    ${isMatch(item) ? anotherKey(item) : ''}
  </li>`;

const isMatch = (item) => item.kind === 'finding-match';
const ESCAPE_WORDS = { confirmed: 'confirmed escape', candidate: 'escape candidate', rejected: 'not an escape', 'ai-found': 'AI found it' };
const escapeNote = (c) => (c.escapeState
  ? ` · ${ESCAPE_WORDS[c.escapeState] ?? c.escapeState}${c.missedAt ? `, missed at ${c.missedAt}` : ''}` : '');
const candidateLine = (c) => `<li>${jiraLink(c.key)} ${esc(c.summary)} <span class="note">· overlap ${esc(c.score.toFixed(2))}${esc(escapeNote(c))}</span></li>`;

const candidateList = (candidates) => (candidates.length
  ? `<ul class="queue-candidates">${candidates.map(candidateLine).join('')}</ul>`
  : '<p class="note">No defect on this feature has a similar title.</p>');

const anotherKey = (item) => `<div class="queue-answers queue-other-key">
      <label class="queue-reason">Or type a Jira key <input type="text" inputmode="text" autocapitalize="characters" autocomplete="off" placeholder="BCIN-1234" data-key-for="${esc(item.id)}"></label>
      <button type="button" class="ghost-button" data-item="${esc(item.id)}" data-answer="other" data-answer-input="${esc(item.id)}">Another key</button>
    </div>`;

const groupsOf = (items) => [...new Set(items.map((i) => i.group))].map((group) => ({ group, items: items.filter((i) => i.group === group) }));

const bulkBox = ({ group, items }) => `<div class="queue-bulk">
    <label class="queue-reason">Reason for answering all ${items.length} at once
      <textarea rows="2" data-reason-for="group:${esc(group)}"></textarea>
    </label>
    <div class="queue-answers">${items[0].answers.map((a) =>
      `<button type="button" class="ghost-button" data-bulk-group="${esc(group)}" data-bulk-answer="${esc(a.id)}">${esc(a.label)}: all ${items.length}</button>`).join('')}</div>
  </div>`;

const dayGroup = (g, index) => `<details class="queue-group" data-group="${esc(g.group)}"${index === 0 ? ' open' : ''}>
    <summary>Possible-prod calls last seen ${esc(g.group)} (${g.items.length} TC${g.items.length === 1 ? '' : 's'})</summary>
    ${g.items.length > 1 ? bulkBox(g) : ''}
    <ul class="queue">${g.items.map(card).join('')}</ul>
  </details>`;

export const renderQueue = (items) => {
  if (!items.length) return '<p class="note" role="status">Nothing needs your input right now.</p>';
  const single = items.filter((i) => i.kind !== 'prod-call');
  const prod = items.filter((i) => i.kind === 'prod-call');
  return `${single.length ? `<ul class="queue">${single.map(card).join('')}</ul>` : ''}${groupsOf(prod).map(dayGroup).join('')}`;
};
