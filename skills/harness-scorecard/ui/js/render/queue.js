// "Needs your input" queue (METRICS-CATALOG §7). Pure HTML builder; main.js posts the answers.
import { esc } from '../format.js';

const KIND_LABEL = { 'defect-verdict': 'Defect', 'risky-approval': 'Risky change', 'plan-match': 'Plan match' };

const card = (item) => `<li class="queue-item">
    <div class="queue-head"><span class="stage-tag">${esc(KIND_LABEL[item.kind] ?? item.kind)}</span> <span class="mono">${esc(item.title)}</span></div>
    <p class="queue-question">${esc(item.question)}</p>
    <p class="note">${esc(item.detail)}</p>
    <label class="queue-reason">Reason (required)
      <textarea rows="2" data-reason-for="${esc(item.id)}" required></textarea>
    </label>
    <div class="queue-answers">${item.answers.map((a) => `<button type="button" class="ghost-button" data-item="${esc(item.id)}" data-answer="${esc(a.id)}">${esc(a.label)}</button>`).join('')}</div>
  </li>`;

export const renderQueue = (items) =>
  items.length
    ? `<ul class="queue">${items.map(card).join('')}</ul>`
    : '<p class="note" role="status">Nothing needs your input right now.</p>';
