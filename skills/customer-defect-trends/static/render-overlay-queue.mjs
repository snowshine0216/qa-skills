import { escapeHtml } from './escape.mjs'
import { groupItemsByCustomer, UNASSIGNED_CUSTOMER } from './overlay-state.mjs'

const isUnlabeled = (item) =>
  Boolean(item.unlabeled?.deliverySurface || item.unlabeled?.capability || item.unlabeled?.rcaClass)

const flagText = (item) =>
  [item.escalated ? 'Escalated' : '', item.regression ? 'Regression' : ''].filter(Boolean).join(' · ')

const customerText = (item) => {
  const names = (item.customers ?? []).filter((name) => typeof name === 'string' && name.length > 0)
  return names.length > 0 ? names.join(', ') : UNASSIGNED_CUSTOMER
}

const metaText = (item) =>
  [customerText(item), item.status, flagText(item)].filter(Boolean).join(' · ')

const keyButton = (item, selectedKey) => {
  const current = item.key === selectedKey
  const unlabeled = isUnlabeled(item)
  return `<li>
    <button type="button" data-overlay-key="${escapeHtml(item.key)}" data-unlabeled="${unlabeled}" aria-current="${current}">
      <span class="ticket-key">${escapeHtml(item.key)}</span>
      <span class="ticket-summary">${escapeHtml(item.summary ?? '')}</span>
      <span class="ticket-meta">${escapeHtml(metaText(item))}</span>
    </button>
  </li>`
}

const hopper = (items, selectedKey) =>
  `<ul class="ticket-hopper">${items.map((item) => keyButton(item, selectedKey)).join('')}</ul>`

const groupedHopper = (items, selectedKey) =>
  groupItemsByCustomer(items).map((group) => `
    <h3 class="group-h">${escapeHtml(group.customer)} · ${group.count}</h3>
    ${hopper(group.items, selectedKey)}
  `).join('')

const section = (name, title, items, selectedKey, groupBy) => `
  <section data-queue="${escapeHtml(name)}">
    <h2>${escapeHtml(title)}</h2>
    ${groupBy ? groupedHopper(items, selectedKey) : hopper(items, selectedKey)}
  </section>
`

export function renderOverlayQueue(queue, selectedKey, groupBy = true) {
  return `
    <nav class="queue-rail" aria-label="Overlay queue">
      ${section('attention', 'Attention set', queue.attention ?? [], selectedKey, groupBy)}
      ${section('rest', 'Rest', queue.rest ?? [], selectedKey, groupBy)}
    </nav>
  `
}
