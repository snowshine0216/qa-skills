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

const actionAllowed = (row, action) => {
  if (action === 'promote') return row.visible_status === 'Draft'
  if (action === 'feedback') return row.feedback_allowed === true
  return (row.available_actions ?? []).includes(action)
}

export const reviewRowKey = row => [row.artifact_id, row.artifact_digest].join('\u0000')

export const actionsForReviewRow = row => Object.freeze(actionOrder.filter(action => actionAllowed(row, action)))

export const contentMarkup = preview => preview?.rendered_format === 'markdown'
  ? String(preview.rendered_content ?? '')
  : fallbackMarkup(preview)
