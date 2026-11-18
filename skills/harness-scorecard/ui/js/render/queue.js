// "Needs your input" queue (METRICS-CATALOG §7). Pure HTML builder; main.js posts the answers.
// Possible-prod questions are grouped by their latest call day; each day offers one bulk answer.
// Escape cards (SPEC-stage-3 §3) show the key as a Jira link and a customer chip when set.
import { esc } from '../format.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';

const KIND_LABEL = {
  'defect-verdict': 'Defect', 'risky-approval': 'Risky change', 'plan-match': 'Plan match', 'prod-call': 'Possible prod',
  'escape-candidate': 'Escape candidate', 'escape-reason': 'Escape: where was it missed?', 'escape-label-retry': 'Label not in Jira yet',
  'escape-code': 'Escape code', 'finding-verdict': 'Run finding',
};
const ESCAPE_KINDS = new Set(['escape-candidate', 'escape-reason', 'escape-label-retry', 'escape-code']);
const titleOf = (item) => (ESCAPE_KINDS.has(item.kind) ? jiraLink(item.title) : `<span class="mono">${esc(item.title)}</span>`);

const answerButtons = (item) =>
  item.answers.map((a) => `<button type="button" class="ghost-button" data-item="${esc(item.id)}" data-answer="${esc(a.id)}">${esc(a.label)}</button>`).join('');

// Answers that record no correction need no reason (the server agrees): no box, and main.js skips
// the reason check for a card without one.
const RECORDS_NOTHING = new Set(['escape-label-retry']);
const reasonBox = (item) => (RECORDS_NOTHING.has(item.kind) ? '' : `<label class="queue-reason">Reason (required)
      <textarea rows="2" data-reason-for="${esc(item.id)}" required></textarea>
    </label>`);

const card = (item) => `<li class="queue-item" data-item-id="${esc(item.id)}">
    <div class="queue-head"><span class="stage-tag">${esc(KIND_LABEL[item.kind] ?? item.kind)}</span> ${titleOf(item)}${item.customer ? ` ${chip('customer', 'fail')}` : ''}</div>
    <p class="queue-question">${esc(item.question)}</p>
    <p class="note">${esc(item.detail)}</p>
    ${reasonBox(item)}
    <div class="queue-answers">${answerButtons(item)}</div>
  </li>`;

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
