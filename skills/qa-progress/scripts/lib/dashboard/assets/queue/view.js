'use strict'
{
// M4: "Needs your confirmation". Renders the server-built queue (/api/calendar `queue`); every row has one action.
const { html } = globalThis.qaCalendarJsonDisplay
const forms = globalThis.qaQueueForms

const disclosure = (type, label, body) => `<details class="queue-action" data-queue-action="${type}"><summary>${label}</summary>${body}</details>`
const ACTIONS = {
  confirm: action => disclosure('confirm', 'Confirm', forms.confirmHtml(action)),
  target: action => disclosure('target', 'Set target', forms.targetHtml(action)),
  correct: action => `<button type="button" data-queue-action="correct" data-record-id="${encodeURIComponent(action.recordId)}">Correct</button>`,
  trace: action => globalThis.qaRecordTrace?.cellHtml({ trace: action.trace }, { label: 'Open trace', attrs: ' data-queue-action="trace"' }) ?? '',
}

const keyHtml = item => item.url ? `<a href="${html(item.url)}" target="_blank" rel="noopener noreferrer">${html(item.key)}</a>` : html(item.key)
const itemHtml = item => `<li class="queue-item" data-item-id="${html(item.id)}"><div class="queue-what"><b>${keyHtml(item)}</b>
  ${item.title ? `<span class="queue-title">${html(item.title)}</span>` : ''}<span class="muted">${html(item.detail)}</span></div>
  <div class="queue-do">${ACTIONS[item.action?.type]?.(item.action) ?? ''}</div></li>`

const groupHtml = group => `<details class="queue-group" data-kind="${html(group.kind)}"><summary><span class="queue-count">${group.count}</span>
  <span>${html(group.label)}</span></summary>${group.note ? `<p class="queue-note">${html(group.note)}</p>` : ''}
  <ul class="queue-items">${group.items.map(itemHtml).join('')}</ul></details>`

function render(data, document) {
  const section = document.getElementById('confirmation-queue')
  if (!section) return
  const queue = data?.queue ?? { total: 0, groups: [] }
  let heading = section.querySelector('h2')
  if (!heading) { heading = document.createElement('h2'); section.prepend(heading) }
  heading.textContent = `Needs your confirmation (${queue.total})`
  const list = document.getElementById('queue-list')
  list.innerHTML = queue.groups.length ? queue.groups.map(groupHtml).join('') : '<p class="empty">Nothing needs your confirmation in this view.</p>'
}

globalThis.qaQueueView = { render }
}
