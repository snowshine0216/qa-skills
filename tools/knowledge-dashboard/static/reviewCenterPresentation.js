import { escapeHtml } from './renderShared.js'

const orderedActions = Object.freeze([
  'promote', 'approve', 'request-changes', 'retract-change-request', 'reject',
])

const fallbackMarkup = preview => {
  const notice = preview?.rendered_notice == null
    ? ''
    : `<p class="content-notice">${escapeHtml(preview.rendered_notice)}</p>`
  return `${notice}<pre>${escapeHtml(preview?.content)}</pre>`
}

export const reviewRowKey = row => [row.artifact_id, row.artifact_digest].join('\u0000')

export const resolveGovernanceActions = input => Object.freeze(orderedActions.filter(action => (
  action === 'promote'
    ? input.current === true
      && input.promotion_eligibility?.eligible === true
      && input.promotion_eligibility.artifact_id === input.artifact_id
      && input.promotion_eligibility.digest === input.artifact_digest
      && input.promotion_eligibility.version === input.expected_version
      && input.promotion_eligibility.status === input.projected_status
    : (input.available_actions ?? []).includes(action)
)))

export const artifactActionInput = artifact => Object.freeze({
  artifact_id: artifact.artifact_id,
  artifact_digest: artifact.digest,
  projected_status: artifact.review?.projected_status,
  expected_version: artifact.review?.expected_version,
  current: artifact.review?.current === true,
  promotion_eligibility: artifact.review?.promotion_eligibility,
  available_actions: artifact.review?.available_actions ?? [],
})

export const reviewRowActionInput = row => Object.freeze({
  artifact_id: row.artifact_id,
  artifact_digest: row.artifact_digest,
  projected_status: row.projected_status,
  expected_version: row.expected_version,
  current: row.current === true,
  promotion_eligibility: row.promotion_eligibility,
  available_actions: row.available_actions ?? [],
})

export const actionsForReviewRow = row => resolveGovernanceActions(reviewRowActionInput(row))

export const isReadyPreviewBinding = ({ queue, preview }) => preview?.phase === 'ready'
  && queue.current === true
  && queue.artifact_id === preview.value?.artifact_id
  && queue.artifact_digest === preview.value?.digest
  && queue.projected_status === preview.value?.review?.status
  && queue.expected_version === preview.value?.version

export const contentMarkup = preview => preview?.rendered_format === 'markdown'
  ? String(preview.rendered_content ?? '')
  : fallbackMarkup(preview)
