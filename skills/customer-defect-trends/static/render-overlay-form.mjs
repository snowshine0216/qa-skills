import { escapeHtml } from './escape.mjs'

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
  `<option value="${escapeHtml(value)}"${selected === value ? ' selected' : ''}>${escapeHtml(value)}</option>`

const errorHtml = (error) => {
  if (!error) return '<p data-accept-error hidden></p>'
  const copy = ERROR_COPY[error] ?? error
  return `<p data-accept-error role="alert">${escapeHtml(copy)}</p>`
}

export function renderOverlaySource(item) {
  const source = item?.source ?? { summary: '', description: '', comments: [] }
  return `
    <section class="source-card">
      <h2>Sanitized source</h2>
      <div data-source-pane>
        ${sourceBlock('Summary', source.summary)}
        ${sourceBlock('Description', source.description)}
        ${sourceBlock('Comments', commentsText(source.comments))}
      </div>
    </section>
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
    ${renderOverlaySource(item)}
    <form class="stamp-card" data-overlay-form>
      <h2>Stamp overlay</h2>
      <p class="lede">Human fill is enough. A draft prefills; you still have to stamp.</p>
      <label>Delivery surface
        <input data-field="deliverySurface" name="deliverySurface" value="${escapeHtml(form.deliverySurface)}" autocomplete="off">
      </label>
      <label>Capability
        <input data-field="capability" name="capability" value="${escapeHtml(form.capability)}" autocomplete="off">
      </label>
      <label>RCA class
        <select data-field="rcaClass" name="rcaClass">
          <option value="">Unknown</option>
          ${RCA_CLASSES.map((value) => option(value, form.rcaClass)).join('')}
        </select>
      </label>
      <label>RCA gist
        <textarea data-field="rcaGist" name="rcaGist" rows="4">${escapeHtml(form.rcaGist)}</textarea>
      </label>
      ${errorHtml(state.error)}
      <button type="submit" data-accept>Stamp overlay</button>
    </form>
  `
}
