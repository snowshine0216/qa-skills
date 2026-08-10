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

const fallbackWarning = preview => preview.fallback_reason
  ? `<aside class="candidate-warning" role="note"><strong>Preview fallback used</strong><p>The referenced body could not be read (${escapeHtml(preview.fallback_reason)}), so the shared publication resolver used the proposal's bounded body preview.</p></aside>`
  : ''

const relativeLocalPath = value => {
  const normalized = String(value ?? 'Unavailable').replaceAll('\\', '/')
  const knowledgeIndex = normalized.lastIndexOf('/knowledge/')
  if (knowledgeIndex !== -1) return normalized.slice(knowledgeIndex + 1)
  return normalized.startsWith('/') ? normalized.split('/').filter(Boolean).slice(-3).join('/') : normalized.replace(/^\.\//, '')
}

const proposalMarkup = artifact => {
  const preview = artifact.promotion_preview
  const metadata = value => escapeHtml(value ?? 'Unavailable')
  const bounded = artifact.truncated
    ? `Showing the first ${escapeHtml(artifact.bytes)} of ${escapeHtml(artifact.total_bytes)} source bytes.`
    : `${escapeHtml(artifact.total_bytes ?? artifact.bytes ?? 0)} source bytes.`
  return `<div class="proposal-preview">
    <section class="candidate-publication" aria-label="Candidate publication">
      <div class="exact-toolbar"><div><strong>Candidate publication</strong><small>Exact bytes the shared publisher resolver would apply</small></div><code>${escapeHtml(relativeLocalPath(preview.target_path))}</code></div>
      <dl class="candidate-meta" aria-label="Candidate publication provenance">
        <div><dt>Source artifact title</dt><dd>${metadata(preview.source_artifact_title)}</dd></div>
        <div><dt>Source artifact ID</dt><dd><code>${metadata(preview.source_artifact_id)}</code></dd></div>
        <div><dt>Source snapshot / digest</dt><dd><code>${metadata(preview.source_snapshot)}</code></dd></div>
        <div><dt>Target path</dt><dd><code>${escapeHtml(relativeLocalPath(preview.target_path))}</code></dd></div>
        <div><dt>Candidate digest</dt><dd><code>${metadata(preview.candidate_digest)}</code></dd></div>
        <div><dt>Body source</dt><dd><code>${metadata(preview.body_source)}</code></dd></div>
        <div><dt>Body source path</dt><dd><code>${escapeHtml(relativeLocalPath(preview.body_source_path))}</code></dd></div>
      </dl>
      ${fallbackWarning(preview)}
      <pre>${escapeHtml(preview.candidate_content)}</pre>
    </section>
    <section class="source-proposal" aria-label="Bounded source proposal JSON">
      <div class="exact-toolbar"><div><strong>Bounded source proposal JSON</strong><small>${bounded}</small></div><code>${escapeHtml(relativeLocalPath(artifact.path))}</code></div>
      <pre>${escapeHtml(artifact.content ?? 'Source proposal content is not rendered.')}</pre>
    </section>
  </div>`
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

export const contentMarkup = preview => preview?.promotion_preview
  ? proposalMarkup(preview)
  : preview?.rendered_format === 'markdown' ? String(preview.rendered_content ?? '') : fallbackMarkup(preview)
