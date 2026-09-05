import { escapeHtml } from './escape.mjs'

const isUnlabeled = (item) =>
  Boolean(item.unlabeled?.deliverySurface || item.unlabeled?.capability || item.unlabeled?.rcaClass)

const keyButton = (item, selectedKey) => {
  const current = item.key === selectedKey
  const unlabeled = isUnlabeled(item)
  return `<li>
    <button type="button" data-overlay-key="${escapeHtml(item.key)}" data-unlabeled="${unlabeled}" aria-current="${current}">
      <span class="ticket-key">${escapeHtml(item.key)}</span>
      <span class="ticket-flags">${item.escalated ? 'Escalated' : ''}${item.escalated && item.regression ? ' · ' : ''}${item.regression ? 'Regression' : ''}</span>
    </button>
  </li>`
}

const section = (name, title, items, selectedKey) => `
  <section data-queue="${escapeHtml(name)}">
    <h2>${escapeHtml(title)}</h2>
    <ul class="ticket-hopper">${items.map((item) => keyButton(item, selectedKey)).join('')}</ul>
  </section>
`

export function renderOverlayQueue(queue, selectedKey) {
  return `
    <nav class="queue-rail" aria-label="Overlay queue">
      ${section('attention', 'Attention set', queue.attention ?? [], selectedKey)}
      ${section('rest', 'Rest', queue.rest ?? [], selectedKey)}
    </nav>
  `
}
