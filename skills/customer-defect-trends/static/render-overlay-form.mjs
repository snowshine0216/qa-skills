import { rcaLabel } from '../scripts/lib/overlay/rcaLabels.mjs'
import { escapeHtml } from './escape.mjs'
import { draftMissing, hideRcaProposal } from './overlay-state.mjs'
import {
  renderBlindAudit,
  renderConfidence,
  renderConflictPanel,
  renderEvidencePacket,
  renderFieldReview,
} from './render-overlay-panels.mjs'

const RCA_CLASSES = Object.freeze([
  'missed-test',
  'no-test',
  'spec-gap',
  'environment-bound',
  'unsupported',
  'upgrade-path',
  'process-gap',
])

const ERROR_COPY = Object.freeze({
  GIST_PII_REJECTED: 'Gist still contains identifiers. Nothing was recorded.',
  gist_required: 'RCA class needs a gist in the same stamp.',
  invalid: 'Overlay was not recorded.',
})

const commentsText = (comments) => {
  if (Array.isArray(comments)) return comments.join('\n')
  return String(comments ?? '')
}

const sourceBlock = (label, text) => `
  <div class="source-block">
    <h3>${escapeHtml(label)}</h3>
    <pre>${escapeHtml(text || '—')}</pre>
  </div>
`

const option = (value, selected) =>
  `<option value="${escapeHtml(value)}"${selected === value ? ' selected' : ''}>${escapeHtml(rcaLabel(value))}</option>`

const errorHtml = (error) => {
  if (!error) return '<p data-accept-error hidden></p>'
  const copy = ERROR_COPY[error] ?? error
  return `<p data-accept-error role="alert">${escapeHtml(copy)}</p>`
}

const customerLabel = (customers) => {
  const names = (customers ?? []).filter((name) => typeof name === 'string' && name.length > 0)
  return names.length > 0 ? names.join(', ') : 'Unassigned'
}

const queueCustomers = (state, key) => {
  const items = [...(state.queue?.attention ?? []), ...(state.queue?.rest ?? [])]
  const match = items.find((item) => item.key === key)
  return match?.customers ?? []
}

const DRAFT_MISSING_COPY =
  'No draft at drafts/<KEY>.json. Generate defaults with draft-overlays, then --resume. Fields stay empty until a draft exists. Stamp remains human.'

const draftMissingHtml = (item) => {
  if (!draftMissing(item)) return ''
  return `<p class="draft-missing" data-draft-missing>${escapeHtml(DRAFT_MISSING_COPY)}</p>`
}

export function renderOverlaySource(item, customers) {
  const source = item?.source ?? { summary: '', description: '', comments: [] }
  const names = Array.isArray(customers) ? customers : item?.customers
  return `
    <section class="source-card">
      <h2>${escapeHtml(item?.key ?? 'Sanitized source')}</h2>
      <p class="meta"><strong>Status</strong> ${escapeHtml(item?.status || '—')} · <strong>Customer</strong> ${escapeHtml(customerLabel(names))}</p>
      <div data-source-pane>
        ${sourceBlock('Summary', source.summary)}
        ${sourceBlock('Description', source.description)}
        ${sourceBlock('Comments', commentsText(source.comments))}
      </div>
    </section>
  `
}

const rcaFieldsHtml = (state, form) => {
  if (hideRcaProposal(state)) return ''
  return `
      <label>RCA class
        <select data-field="rcaClass" name="rcaClass">
          <option value="">Unknown</option>
          ${RCA_CLASSES.map((value) => option(value, form.rcaClass)).join('')}
        </select>
      </label>
      ${renderFieldReview('rca')}
      <label>RCA gist
        <textarea data-field="rcaGist" name="rcaGist" rows="4">${escapeHtml(form.rcaGist)}</textarea>
      </label>
      ${renderConfidence(state)}
  `
}

export function renderOverlayForm(state) {
  const item = state.item
  const form = state.form
  if (!item) {
    return `
      <section class="stamp-card" data-work-empty>
        <h2>Pick a key</h2>
        <p class="lede">Attention set is the hopper. Rest follows. Nothing is recorded until you stamp.</p>
      </section>
    `
  }
  return `
    <div class="source-stack">
      ${renderOverlaySource(item, item.customers ?? queueCustomers(state, item.key))}
      ${renderEvidencePacket(item)}
      ${renderConflictPanel(item)}
      ${renderBlindAudit(state)}
    </div>
    <form class="stamp-card" data-overlay-form>
      <h2>Stamp overlay</h2>
      <p class="lede">Human fill is enough. A draft prefills; you still have to stamp.</p>
      ${draftMissingHtml(item)}
      <label>Delivery surface
        <input data-field="deliverySurface" name="deliverySurface" value="${escapeHtml(form.deliverySurface)}" autocomplete="off">
      </label>
      ${renderFieldReview('deliverySurface')}
      <label>Capability
        <input data-field="capability" name="capability" value="${escapeHtml(form.capability)}" autocomplete="off">
      </label>
      ${renderFieldReview('capability')}
      ${rcaFieldsHtml(state, form)}
      <label>If you changed the draft, tell the judger why (optional)
        <textarea data-field="note" name="note" rows="2" placeholder="e.g. this is environment-bound, not missed-test">${escapeHtml(form.note ?? '')}</textarea>
      </label>
      ${errorHtml(state.error)}
      <button type="submit" data-accept>Stamp overlay</button>
    </form>
  `
}
