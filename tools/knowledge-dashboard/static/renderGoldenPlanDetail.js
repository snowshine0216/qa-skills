import { badge, escapeHtml } from './renderShared.js'

const PREVIEW_LIMIT = 512 * 1024
const USED_FOR = 'Compare coverage, organization, and traceability against a QA plan produced during backtesting.'
const NOT_USED_FOR = 'Retrieval evaluation, retrieval scoring, evaluation replay, or changing Golden admission/governance.'
const COMPARISON_PLACEHOLDER = 'No comparison run is configured yet. This placeholder will later show the candidate plan, comparison method, coverage deltas, and persisted result.'
const available = value => value ?? 'Unavailable'
const toneFor = status => status === 'approved' || status === 'available' ? 'good'
  : ['candidate', 'truncated', 'malformed'].includes(status) ? 'warn' : status === 'missing' ? 'bad' : ''

const componentState = component => {
  if (component.state === 'missing') return { id: 'missing', label: 'Component missing' }
  if (component.state === 'truncated' || component.truncated) return { id: 'truncated', label: 'Preview truncated' }
  if (component.content_type === 'application/json') {
    try { JSON.parse(component.content); return { id: 'available', label: 'Available' } } catch { return { id: 'malformed', label: 'Malformed JSON preview' } }
  }
  return { id: 'available', label: 'Available' }
}

const componentId = name => String(name).replaceAll(/[^a-zA-Z0-9_-]/g, '-')
const bytes = component => component.total_bytes === undefined ? '' : `${component.total_bytes} bytes`
const componentBody = component => {
  const state = componentState(component)
  if (state.id === 'missing') return '<p class="golden-component-note bad-text">This component is missing from the manifest case path. Other components remain independently inspectable.</p>'
  const note = state.id === 'truncated'
    ? '<p class="golden-component-note">The bounded preview reached its limit; exact viewing remains capped at the same limit.</p>'
    : state.id === 'malformed' ? '<p class="golden-component-note">The JSON preview is preserved exactly because it could not be parsed.</p>' : ''
  const action = component.reference_id ? `<button id="golden-component-${componentId(component.name)}" data-action="open-golden-component" data-id="${escapeHtml(component.reference_id)}" aria-label="Open exact component ${escapeHtml(component.name)}">Open exact component</button>` : ''
  return `${note}<pre tabindex="0" aria-label="${escapeHtml(component.name)} preview">${escapeHtml(component.content)}</pre><footer><code>${escapeHtml(available(component.digest))}</code>${action}</footer>`
}

const componentDisclosure = component => {
  const state = componentState(component)
  return `<details open class="golden-component" data-component-state="${state.id}"><summary><span><strong>${escapeHtml(component.name)}</strong><small>${escapeHtml(component.content_type)}</small></span><span>${badge(state.label, toneFor(state.id))}<small>${escapeHtml(bytes(component))}</small></span></summary><div>${componentBody(component)}</div></details>`
}

const fact = (label, value) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(available(value))}</dd></div>`
const attachments = values => values?.length
  ? values.map(item => `<li><strong>${escapeHtml(available(item.title))}</strong><code>${escapeHtml(available(item.attachment_id))} · v${escapeHtml(available(item.attachment_version))} · ${escapeHtml(available(item.path))}</code></li>`).join('')
  : '<li>Unavailable</li>'

export const renderGoldenPlanDetail = modal => {
  const detail = modal.detail
  const record = detail.case
  return `<div class="modal-layer" data-modal-layer><section class="dialog golden-plan-dialog" role="dialog" aria-modal="true" aria-labelledby="golden-plan-heading"><header class="dialog-header"><div><p class="eyebrow">GOLDEN PLAN REFERENCE</p><h2 id="golden-plan-heading">${escapeHtml(record.case_id)} Golden Plan</h2><p>${badge(available(record.status), toneFor(record.status))} <span>${escapeHtml(available(record.source_kind))}</span></p></div><button id="modal-close" data-action="close-modal" aria-label="Close Golden Plan details">Close</button></header>
    <div class="dialog-body golden-plan-detail">
      <section class="golden-origin" aria-labelledby="golden-origin-heading"><div><p class="eyebrow">DETERMINISTIC ORIGIN</p><h3 id="golden-origin-heading">Source snapshot metadata</h3></div><dl>${fact('Manifest path', detail.origin?.manifest_path)}${fact('Source kind', detail.origin?.source_kind)}${fact('Source snapshot', detail.origin?.source_snapshot_id)}${fact('Page ID', detail.origin?.page_id)}${fact('Jira keys', detail.origin?.jira_keys?.length ? detail.origin.jira_keys.join(', ') : null)}</dl><div class="golden-attachments"><strong>Attachments</strong><ul>${attachments(detail.origin?.attachments)}</ul></div></section>
      <section class="golden-purpose"><article><strong>Used for</strong><p>${USED_FOR}</p></article><article><strong>Not used for</strong><p>${NOT_USED_FOR}</p></article></section>
      <aside class="golden-comparison"><div>${badge('unavailable')}<h3>Backtest comparison result</h3></div><p>${COMPARISON_PLACEHOLDER}</p><button class="golden-comparator" disabled aria-disabled="true">Compare backtest plan</button></aside>
      <section class="golden-components" aria-labelledby="golden-components-heading"><div class="section-heading"><div><p class="eyebrow">BOUNDED SOURCE COMPONENTS</p><h3 id="golden-components-heading">Expanded reference components</h3></div><small>Preview limit ${PREVIEW_LIMIT} bytes per component</small></div>${detail.components.map(componentDisclosure).join('')}</section>
    </div>
  </section></div>`
}
