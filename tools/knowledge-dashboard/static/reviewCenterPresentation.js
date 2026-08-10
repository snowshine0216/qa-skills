import { escapeHtml } from './renderShared.js'

const actionOrder = Object.freeze([
  'promote',
  'approve',
  'request-changes',
  'retract-change-request',
  'reject',
  'feedback',
])

const fallbackMarkup = preview => {
  const notice = preview?.rendered_notice == null
    ? ''
    : `<p class="content-notice">${escapeHtml(preview.rendered_notice)}</p>`
  return `${notice}<pre>${escapeHtml(preview?.content)}</pre>`
}

export const reviewRowKey = row => [row.artifact_id, row.artifact_digest].join('\u0000')

export const actionsForReviewRow = row => Object.freeze(actionOrder.filter(action => (
  (action === 'promote' && row.visible_status === 'Draft')
  || (action === 'feedback' && row.feedback_allowed === true)
  || (row.available_actions ?? []).includes(action)
)))

export const contentMarkup = preview => preview?.rendered_format === 'markdown'
  ? String(preview.rendered_content ?? '')
  : fallbackMarkup(preview)
