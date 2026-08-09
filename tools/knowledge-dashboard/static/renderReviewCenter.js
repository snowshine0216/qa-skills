import { badge, empty, escapeHtml } from './renderShared.js'

const tabs = Object.freeze([
  ['queue', 'Queue'], ['feedback', 'Feedback'], ['decisions', 'Decision history'],
])
const statusOptions = Object.freeze(['all', 'Draft', 'Needs review', 'Needs process', 'Changes requested', 'Published', 'Processed', 'Rejected'])

const selected = (value, current) => value === current ? ' selected' : ''
const fileName = row => row.file_name ?? [row.source_path, row.path, row.title, row.artifact_id]
  .find(value => value != null && String(value).trim() !== '')?.replace(/\/+$/, '').split('/').at(-1)
const filterRows = (rows, filters) => rows.filter(row => (
  (filters.status === 'all' || row.visible_status === filters.status)
  && (filters.kind === 'all' || row.kind === filters.kind)
  && (filters.current === 'all' || String(row.current) === filters.current)
))
const kinds = rows => [...new Set(rows.map(row => row.kind).filter(Boolean))].sort()
const formatTime = row => row.updated_at ?? row.created_at ?? 'No timestamp recorded'
const idSegment = value => [...String(value)].map(character => character.codePointAt(0).toString(16)).join('-')
const actionButton = (action, label, row) => `<button id="review-action-${action}-${idSegment(row.artifact_id)}" class="review-action" data-action="review-center-action" data-review-action="${action}" data-id="${escapeHtml(row.artifact_id)}">${label}</button>`
const queueActions = row => {
  const common = `${actionButton('feedback', 'Feedback', row)}${actionButton('open', 'Open', row)}`
  if (row.visible_status === 'Draft') return `${actionButton('promote', 'Promote', row)}${actionButton('request-changes', 'Request changes', row)}${actionButton('reject', 'Reject', row)}${common}`
  if (row.visible_status === 'Needs review') return `${actionButton('approve', 'Approve', row)}${actionButton('request-changes', 'Request changes', row)}${actionButton('reject', 'Reject', row)}${common}`
  return common
}
const evidenceLabel = value => {
  const parts = String(value).split('/').filter(Boolean)
  const knowledgeIndex = parts.lastIndexOf('knowledge')
  return knowledgeIndex === -1 ? parts.slice(-3).join('/') : parts.slice(knowledgeIndex).join('/')
}
const evidence = row => Object.entries(row.evidence ?? {}).filter(([, value]) => value)
  .map(([label, value]) => `<span><small>${escapeHtml(label.replaceAll('_', ' '))}</small><code title="${escapeHtml(value)}">${escapeHtml(evidenceLabel(value))}</code></span>`).join('')
const historyMetadata = row => `<small>${escapeHtml(row.title ?? row.artifact_id)}</small><code>${escapeHtml(row.artifact_digest ?? row.digest ?? 'No artifact digest recorded')}</code>`
const rowMarkup = (row, actions = '') => `<article class="review-center-row review-center-card" data-status="${escapeHtml(row.visible_status)}">
  <div class="review-row-title"><strong>${escapeHtml(fileName(row))}</strong><code>${escapeHtml(row.artifact_id)}</code>${actions ? '' : historyMetadata(row)}</div>
  <div class="review-row-status">${badge(row.visible_status, row.visible_status === 'Rejected' ? 'bad' : row.visible_status === 'Needs review' || row.visible_status === 'Changes requested' ? 'warn' : 'good')}<small>${row.current ? 'Current digest' : 'Stale digest'}</small></div>
  <div class="review-row-context"><span>${escapeHtml(row.kind ?? 'Unclassified')}</span><span>${escapeHtml(row.reason ?? row.comment ?? 'No operator comment recorded')}</span><code>${escapeHtml(row.source_path ?? 'No source path recorded')}</code></div>
  <div class="review-row-evidence">${evidence(row)}</div>
  <time>${escapeHtml(formatTime(row))}</time>
  ${actions ? `<div class="review-row-actions">${actions}</div>` : ''}
</article>`

const filters = (state, rows) => {
  const current = state.reviewCenterView.filters
  const options = values => values.map(value => `<option value="${escapeHtml(value)}"${selected(value, current.status)}>${escapeHtml(value === 'all' ? 'All statuses' : value)}</option>`).join('')
  return `<div class="review-center-filters" aria-label="Review Center filters">
    <label>Status<select id="review-center-status" data-action="review-center-filter">${options(statusOptions)}</select></label>
    <label>Kind<select id="review-center-kind" data-action="review-center-filter"><option value="all">All kinds</option>${kinds(rows).map(value => `<option value="${escapeHtml(value)}"${selected(value, current.kind)}>${escapeHtml(value)}</option>`).join('')}</select></label>
    <label>Digest<select id="review-center-current" data-action="review-center-filter"><option value="all">Current and stale</option><option value="true"${selected('true', current.current)}>Current only</option><option value="false"${selected('false', current.current)}>Stale only</option></select></label>
  </div>`
}
const tabMarkup = state => `<div class="review-center-tabs" role="tablist" aria-label="Review Center views">${tabs.map(([id, label]) => `<button id="review-center-tab-${id}" role="tab" aria-selected="${state.reviewCenterView.tab === id}" data-action="review-center-tab" data-tab="${id}">${label}</button>`).join('')}</div>`
const title = state => `<header class="title-row review-center-title"><div><p class="eyebrow">GOVERNANCE WORKFLOW</p><h1 id="review-center-heading">Review Center</h1><p>Digest-bound review actions, feedback, and decision evidence.</p></div><span class="attention-badge" aria-label="${escapeHtml(state.reviewCenter.attention_count ?? 0)} items need attention">${escapeHtml(state.reviewCenter.attention_count ?? 0)} attention</span></header>`

export const reviewCenter = state => {
  const center = state.reviewCenter ?? { queue: [], feedback: [], decisions: [], counts: {}, attention_count: 0 }
  const tab = state.reviewCenterView?.tab ?? 'queue'
  const sourceRows = center[tab] ?? []
  const safeState = { ...state, reviewCenterView: state.reviewCenterView ?? { tab, filters: { status: 'all', kind: 'all', current: 'all' } } }
  const rows = filterRows(sourceRows, safeState.reviewCenterView.filters)
  const actions = tab === 'queue' ? queueActions : ''
  return `<section class="review-center-page" aria-labelledby="review-center-heading">${title(safeState)}${tabMarkup(safeState)}${filters(safeState, sourceRows)}<div id="review-center-panel-${tab}" class="review-center-list" role="tabpanel" aria-labelledby="review-center-tab-${tab}">${rows.length ? rows.map(row => rowMarkup(row, actions && actions(row))).join('') : empty('No matching Review Center records.')}</div></section>`
}
