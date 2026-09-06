import { ISSUES, VARIANT_NAMES } from './data.js'
import { currentVariant, managerHref, mountSwitcher } from './switcher.js'

const RCA_CLASSES = [
  'missed-test', 'no-test', 'spec-gap', 'environment-bound',
  'unsupported', 'upgrade-path', 'process-gap',
]

const state = {
  selectedKey: ISSUES[0].key,
  groupBy: currentVariant() === 'C',
  form: { ...ISSUES[0].draft },
  stamped: [],
  feedback: [],
  note: '',
}

const selected = () => ISSUES.find((row) => row.key === state.selectedKey)

const loadForm = (issue) => {
  state.form = { ...issue.draft }
  state.note = ''
}

const grouped = () => {
  const map = new Map()
  for (const issue of ISSUES) {
    const list = map.get(issue.customer) ?? []
    map.set(issue.customer, [...list, issue])
  }
  return [...map.entries()]
}

const ticketButton = (issue) => `
  <li>
    <button type="button" data-overlay-key="${issue.key}" aria-current="${issue.key === state.selectedKey}">
      <span class="ticket-key">${issue.key}</span>
      <span class="ticket-summary">${issue.summary}</span>
      <span class="ticket-meta">${issue.customer} · ${issue.status}${issue.escalated ? ' · Escalated' : ''}${issue.regression ? ' · Regression' : ''}</span>
    </button>
  </li>`

const queueHtml = () => {
  if (!state.groupBy) {
    return `<ul class="ticket-hopper">${ISSUES.map(ticketButton).join('')}</ul>`
  }
  return grouped().map(([customer, items]) => `
    <h3 class="group-h">${customer} · ${items.length}</h3>
    <ul class="ticket-hopper">${items.map(ticketButton).join('')}</ul>
  `).join('')
}

const option = (value, selectedValue) =>
  `<option value="${value}"${value === selectedValue ? ' selected' : ''}>${value}</option>`

const workHtml = () => {
  const issue = selected()
  const form = state.form
  const last = state.feedback[0]
  return `
    <section class="source-card">
      <h2>${issue.key}</h2>
      <p class="meta"><strong>Status</strong> ${issue.status} · <strong>Customer</strong> ${issue.customer}</p>
      <div class="source-block"><h3>Summary</h3><pre>${issue.summary}</pre></div>
      <div class="source-block"><h3>Description</h3><pre>${issue.description}</pre></div>
      <div class="source-block"><h3>Comments</h3><pre>${issue.comments}</pre></div>
    </section>
    <form class="stamp-card" data-overlay-form>
      <h2>Stamp overlay</h2>
      <p class="lede">LLM draft already filled every field. Stamp as-is, or edit and stamp — edits become judger feedback.</p>
      <p class="meta">Why this draft: ${issue.draft.why}</p>
      <label>Delivery surface
        <input name="deliverySurface" data-field="deliverySurface" value="${form.deliverySurface}">
      </label>
      <label>Capability
        <input name="capability" data-field="capability" value="${form.capability}">
      </label>
      <label>RCA class
        <select name="rcaClass" data-field="rcaClass">
          <option value="">Unknown</option>
          ${RCA_CLASSES.map((value) => option(value, form.rcaClass)).join('')}
        </select>
      </label>
      <label>RCA gist
        <textarea name="rcaGist" data-field="rcaGist" rows="4">${form.rcaGist}</textarea>
      </label>
      <label>If you changed the draft, tell the judger why (optional)
        <textarea name="note" data-field="note" rows="2" placeholder="e.g. this is environment-bound, not missed-test">${state.note}</textarea>
      </label>
      <button type="submit" data-accept>Stamp overlay</button>
      ${last ? `<p class="meta">Last feedback: ${last.key} changed [${last.fieldsChanged.join(', ') || 'none'}]</p>` : ''}
      <pre class="state-dump">${JSON.stringify({
        selected: issue.key,
        groupBy: state.groupBy,
        stamped: state.stamped,
        feedbackCount: state.feedback.length,
        form,
      }, null, 2)}</pre>
    </form>`
}

const render = () => {
  const variant = currentVariant()
  const banner = document.querySelector('.proto-banner a')
  if (banner) banner.setAttribute('href', managerHref())
  document.getElementById('app').innerHTML = `
    <header class="wrap" style="padding-bottom:8px">
      <h1>Overlay clerk</h1>
      <p class="lede">${VARIANT_NAMES[variant]}. Queue and work pane scroll separately. Status, summary, and customer are on every ticket. Drafts are prefilled.</p>
      <div class="seg" role="group" aria-label="Queue grouping">
        <button type="button" data-group="0" aria-pressed="${!state.groupBy}">Flat list</button>
        <button type="button" data-group="1" aria-pressed="${state.groupBy}">Group by customer</button>
      </div>
    </header>
    <div class="clerk">
      <nav class="queue-rail" aria-label="Overlay queue">
        <h2>Attention set · ${ISSUES.length} (prototype slice)</h2>
        ${queueHtml()}
      </nav>
      <main class="clerk-work">${workHtml()}</main>
    </div>`
}

const changedFields = (issue, form) => {
  const keys = ['deliverySurface', 'capability', 'rcaClass', 'rcaGist']
  return keys.filter((key) => String(form[key] ?? '') !== String(issue.draft[key] ?? ''))
}

const onStamp = (formEl) => {
  const issue = selected()
  const form = {
    deliverySurface: formEl.elements.deliverySurface.value,
    capability: formEl.elements.capability.value,
    rcaClass: formEl.elements.rcaClass.value,
    rcaGist: formEl.elements.rcaGist.value,
  }
  state.form = form
  state.note = formEl.elements.note.value
  state.stamped = [issue.key, ...state.stamped.filter((key) => key !== issue.key)]
  const fieldsChanged = changedFields(issue, form)
  if (fieldsChanged.length > 0 || state.note.trim()) {
    state.feedback = [{
      key: issue.key,
      fieldsChanged,
      note: state.note,
      draft: issue.draft,
      accepted: form,
    }, ...state.feedback]
  }
  const idx = ISSUES.findIndex((row) => row.key === issue.key)
  const next = ISSUES[idx + 1] ?? ISSUES[0]
  state.selectedKey = next.key
  loadForm(next)
  render()
}

const onClick = (event) => {
  const group = event.target.closest('[data-group]')
  if (group) {
    state.groupBy = group.getAttribute('data-group') === '1'
    render()
    return
  }
  const key = event.target.closest('[data-overlay-key]')
  if (!key) return
  state.selectedKey = key.getAttribute('data-overlay-key')
  loadForm(selected())
  render()
}

mountSwitcher()
const app = document.getElementById('app')
app.addEventListener('click', onClick)
app.addEventListener('submit', (event) => {
  const form = event.target.closest('[data-overlay-form]')
  if (!form) return
  event.preventDefault()
  onStamp(form)
})
app.addEventListener('input', (event) => {
  const field = event.target.getAttribute('data-field')
  if (!field) return
  if (field === 'note') state.note = event.target.value
  else state.form = { ...state.form, [field]: event.target.value }
})
window.addEventListener('prototype-variant', render)
render()
