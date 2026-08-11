import { badge, empty, escapeHtml } from './renderShared.js'
import {
  contentMarkup,
  isReadyPreviewBinding,
  resolveGovernanceActions,
  reviewRowActionInput,
  reviewRowKey,
} from './reviewCenterPresentation.js'

const tabs = Object.freeze([
  ['queue', 'Queue'], ['feedback', 'Feedback'], ['decisions', 'Decision history'],
])
const statusOptions = Object.freeze(['all', 'Draft', 'Needs review', 'Needs process', 'Changes requested', 'Published', 'Processed', 'Rejected'])

const selected = (value, current) => value === current ? ' selected' : ''
const fileName = row => row.file_name ?? [row.source_path, row.path, row.title, row.artifact_id]
  .find(value => value != null && String(value).trim() !== '')?.replace(/\/+$/, '').split('/').at(-1)
const filterRows = (rows, filters, transientIds = []) => rows.filter(row => transientIds.includes(row.artifact_id) || (
  (filters.status === 'all' || row.visible_status === filters.status)
  && (filters.kind === 'all' || row.kind === filters.kind)
  && (filters.current === 'all' || String(row.current) === filters.current)
))
const kinds = rows => [...new Set(rows.map(row => row.kind).filter(Boolean))].sort()
const formatTime = row => row.updated_at ?? row.created_at ?? 'No timestamp recorded'
const idSegment = value => [...String(value)].map(character => character.codePointAt(0).toString(16)).join('-')
const actionLabels = Object.freeze({
  promote: 'Promote', approve: 'Approve', 'request-changes': 'Request changes',
  'retract-change-request': 'Retract request', reject: 'Reject',
})
const actionTones = Object.freeze({
  promote: 'positive', approve: 'positive', 'request-changes': 'warning',
  'retract-change-request': 'warning', reject: 'destructive',
})
const rowDigest = row => row.artifact_digest ?? row.digest ?? ''
const messageText = message => typeof message === 'string' ? message : message?.text ?? message?.message ?? ''
const bindingAttributes = (row, surface = 'queue') => `data-id="${escapeHtml(row.artifact_id)}" data-digest="${escapeHtml(rowDigest(row))}" data-status="${escapeHtml(row.projected_status)}" data-version="${escapeHtml(row.expected_version)}" data-surface="${surface}"`
const retryButton = (row, inline) => inline.attempt && inline.message?.retryable
  ? `<button data-action="inline-review-retry" ${bindingAttributes(row)}>Retry submission</button>`
  : ''
const actionButton = (action, row, inline) => {
  const disabled = !inline.rationale?.trim() || !isReadyPreviewBinding({ queue: row, preview: inline.preview }) || Boolean(inline.attempt)
  return `<button id="review-action-${action}-${idSegment(row.artifact_id)}" class="review-action review-action--${actionTones[action]}" data-action="inline-review-action" data-review-action="${action}" ${bindingAttributes(row)}${disabled ? ' disabled' : ''}>${actionLabels[action]}</button>`
}
const previewMarkup = (row, inline) => {
  const digest = rowDigest(row)
  const attributes = `data-id="${escapeHtml(row.artifact_id)}" data-digest="${escapeHtml(digest)}"`
  const preview = inline.preview
  if (preview?.phase === 'loading') return `<p class="inline-preview-status">Loading knowledge content…</p>`
  if (preview?.phase === 'error') return `<p class="inline-preview-status">${escapeHtml(preview.error)} <button data-action="review-center-retry-preview" ${attributes}>Retry preview</button></p>`
  if (preview?.phase === 'ready') return `<div class="inline-preview-content${preview.value?.rendered_format === 'markdown' ? ' markdown-preview' : ''}">${contentMarkup(preview.value)}</div>`
  return ''
}
const queueContent = (row, inline) => {
  const digest = rowDigest(row)
  const expanded = Boolean(inline.preview?.phase && inline.preview.phase !== 'collapsed')
  const locked = Boolean(inline.attempt) || inline.message?.retryable === true
  const toggle = locked
    ? `<button class="review-content-toggle" disabled aria-expanded="true">Knowledge content locked during submission</button>`
    : `<button class="review-content-toggle" data-action="review-center-expand" data-id="${escapeHtml(row.artifact_id)}" data-digest="${escapeHtml(digest)}" aria-expanded="${expanded}">${expanded ? 'Hide knowledge content' : 'Show knowledge content'}</button>`
  return toggle
}
const queueActions = (row, inline) => resolveGovernanceActions(reviewRowActionInput(row))
  .map(action => actionButton(action, row, inline)).join('')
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

const queueRowMarkup = (row, inline) => {
  const expanded = Boolean(inline.preview?.phase && inline.preview.phase !== 'collapsed')
  const preview = expanded ? `<div class="review-row-preview" role="group" aria-label="Exact review content">${previewMarkup(row, inline)}</div>` : ''
  return `<article class="review-center-row review-center-card${expanded ? ' review-center-row--expanded' : ''}" data-status="${escapeHtml(row.visible_status)}">
  <div class="review-row-title" role="group" aria-label="File name" data-label="File name"><span class="review-cell-label">File name</span><strong>${escapeHtml(fileName(row))}</strong><code>${escapeHtml(row.artifact_id)}</code></div>
  <div class="review-row-status" role="group" aria-label="Status" data-label="Status"><span class="review-cell-label">Status</span>${badge(row.visible_status, row.visible_status === 'Rejected' ? 'bad' : row.visible_status === 'Needs review' || row.visible_status === 'Changes requested' ? 'warn' : 'good')}<small>${row.current ? 'Current digest' : 'Stale digest'}</small></div>
  <div class="review-row-context" role="group" aria-label="Knowledge content" data-label="Knowledge content"><span class="review-cell-label">Knowledge content</span><span>${escapeHtml(row.kind ?? 'Unclassified')}</span><span>${escapeHtml(row.reason ?? row.comment ?? 'No operator comment recorded')}</span>${queueContent(row, inline)}</div>
  ${preview}
  <div class="review-row-evidence" role="group" aria-label="Artifact path" data-label="Artifact path"><span class="review-cell-label">Artifact path</span><code>${escapeHtml(row.source_path ?? 'No source path recorded')}</code>${evidence(row)}</div>
  <time role="group" aria-label="Timestamp" data-label="Timestamp"><span class="review-cell-label">Timestamp</span>${escapeHtml(formatTime(row))}</time>
  <div class="review-row-actions inline-review" role="group" aria-label="Action & rationale" data-label="Action & rationale"><span class="review-cell-label">Action & rationale</span><label><span>Update rationale</span><textarea id="review-center-rationale-${idSegment(row.artifact_id)}" data-action="inline-review-action" ${bindingAttributes(row)} placeholder="Explain this digest-bound decision"${inline.attempt ? ' disabled' : ''}>${escapeHtml(inline.rationale ?? '')}</textarea></label>${queueActions(row, inline)}<p class="action-result" role="status" aria-live="polite">${escapeHtml(messageText(inline.message))}${retryButton(row, inline)}</p></div>
</article>`
}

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
  const rows = filterRows(sourceRows, safeState.reviewCenterView.filters, safeState.reviewCenterView.transientVisibleArtifactIds)
  const inlineByKey = safeState.reviewCenterView.inlineByKey ?? {}
  const markup = tab === 'queue'
    ? row => queueRowMarkup(row, inlineByKey[reviewRowKey(row)] ?? {})
    : row => rowMarkup(row)
  return `<section class="review-center-page" aria-labelledby="review-center-heading">${title(safeState)}${tabMarkup(safeState)}${filters(safeState, sourceRows)}<div id="review-center-panel-${tab}" class="review-center-list" role="tabpanel" aria-labelledby="review-center-tab-${tab}">${rows.length ? rows.map(markup).join('') : empty('No matching Review Center records.')}</div></section>`
}
