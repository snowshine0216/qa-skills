import { escapeHtml } from './renderShared.js'
import {
  artifactActionInput,
  contentMarkup,
  isReadyPreviewBinding,
  resolveGovernanceActions,
} from './reviewCenterPresentation.js'

const TABS = Object.freeze([
  ['content', 'Knowledge content'],
  ['lineage', 'Lineage'],
])

const selectedTab = modal => TABS.some(([id]) => id === modal.tab) ? modal.tab : 'content'

const tabs = selected => TABS.map(([id, label]) => `<button id="artifact-tab-${id}" data-action="artifact-tab" data-tab="${id}" role="tab" aria-selected="${selected === id}" aria-controls="artifact-tabpanel" tabindex="${selected === id ? '0' : '-1'}">${escapeHtml(label)}</button>`).join('')

const exactContent = artifact => `<section class="exact-content">
  <div class="exact-toolbar"><strong>Exact source content</strong><code>${escapeHtml(artifact.path)}</code></div>
  <div class="artifact-source-content">${contentMarkup(artifact)}</div>
</section>`

const fallbackWarning = preview => preview.fallback_reason
  ? `<aside class="candidate-warning" role="note"><strong>Preview fallback used</strong><p>The referenced body could not be read (${escapeHtml(preview.fallback_reason)}), so the shared publication resolver used the proposal's bounded body preview.</p></aside>`
  : ''

const proposalContent = artifact => {
  const preview = artifact.promotion_preview
  const metadata = value => escapeHtml(value ?? 'Unavailable')
  const bounded = artifact.truncated
    ? `Showing the first ${escapeHtml(artifact.bytes)} of ${escapeHtml(artifact.total_bytes)} source bytes.`
    : `${escapeHtml(artifact.total_bytes ?? artifact.bytes ?? 0)} source bytes.`
  return `<div class="proposal-preview">
    <section class="candidate-publication" aria-labelledby="candidate-publication-heading">
      <div class="exact-toolbar"><div><strong id="candidate-publication-heading">Candidate publication</strong><small>Exact bytes the shared publisher resolver would apply</small></div><code>${escapeHtml(preview.target_path)}</code></div>
      <dl class="candidate-meta" aria-label="Candidate publication provenance">
        <div><dt>Source artifact title</dt><dd>${metadata(preview.source_artifact_title)}</dd></div>
        <div><dt>Source artifact ID</dt><dd><code>${metadata(preview.source_artifact_id)}</code></dd></div>
        <div><dt>Source snapshot / digest</dt><dd><code>${metadata(preview.source_snapshot)}</code></dd></div>
        <div><dt>Target path</dt><dd><code>${metadata(preview.target_path)}</code></dd></div>
        <div><dt>Candidate digest</dt><dd><code>${metadata(preview.candidate_digest)}</code></dd></div>
        <div><dt>Body source</dt><dd><code>${metadata(preview.body_source)}</code></dd></div>
        <div><dt>Body source path</dt><dd><code>${metadata(preview.body_source_path)}</code></dd></div>
      </dl>
      ${fallbackWarning(preview)}
      <pre>${escapeHtml(preview.candidate_content)}</pre>
    </section>
    <section class="source-proposal" aria-labelledby="source-proposal-heading">
      <div class="exact-toolbar"><div><strong id="source-proposal-heading">Bounded source proposal JSON</strong><small>${bounded}</small></div><code>${escapeHtml(artifact.path)}</code></div>
      <pre>${escapeHtml(artifact.content ?? 'Source proposal content is not rendered.')}</pre>
    </section>
  </div>`
}

const contentPane = (artifact, modal) => `${artifact.promotion_preview ? proposalContent(artifact) : exactContent(artifact)}${reviewPane(artifact, modal.inlineReview ?? {})}`

const lineagePane = artifact => `<dl class="lineage"><div><dt>Artifact ID</dt><dd><code>${escapeHtml(artifact.artifact_id)}</code></dd></div><div><dt>Digest</dt><dd><code>${escapeHtml(artifact.digest)}</code></dd></div><div><dt>Repository path</dt><dd><code>${escapeHtml(artifact.path)}</code></dd></div></dl><div class="reference-list">${(artifact.references ?? []).map(reference => `<button id="reference-${escapeHtml(reference.reference_id.replace(':', '-'))}" data-action="open-reference" data-id="${escapeHtml(reference.reference_id)}"><span>Open exact reference</span><code>${escapeHtml(reference.label)}</code></button>`).join('')}</div>`

const actionMetadata = Object.freeze({
  promote: ['promote', 'Promote', 'positive'],
  approve: ['approve', 'Approve', 'positive'],
  'request-changes': ['request-changes', 'Request changes', 'warning'],
  'retract-change-request': ['retract', 'Retract request', 'warning'],
  reject: ['reject', 'Reject', 'destructive'],
})

const messageText = message => typeof message === 'string' ? message : message?.text ?? message?.message ?? ''
const bindingAttributes = artifact => `data-id="${escapeHtml(artifact.artifact_id)}" data-digest="${escapeHtml(artifact.digest)}" data-status="${escapeHtml(artifact.review?.projected_status)}" data-version="${escapeHtml(artifact.review?.expected_version)}" data-surface="inventory"`
const retryButton = (artifact, inline) => inline.attempt && inline.message?.retryable
  ? `<button data-action="inline-review-retry" ${bindingAttributes(artifact)}>Retry submission</button>`
  : ''

const governanceButton = (artifact, action, disabled) => {
  const [id, label, tone] = actionMetadata[action]
  return `<button id="artifact-${id}-${escapeHtml(artifact.artifact_id.replaceAll(':', '-'))}" class="review-action review-action--${tone}" data-action="inline-review-action" data-review-action="${action}" ${bindingAttributes(artifact)}${disabled ? ' disabled' : ''}>${label}</button>`
}

const governanceCopy = artifact => {
  const actions = resolveGovernanceActions(artifactActionInput(artifact))
  if (!actions.length) {
    if (artifact.review?.status === 'approved') return '<p><strong>Approved.</strong> This digest-bound decision is queued for the separate apply workflow. No knowledge file was published or changed by this review.</p>'
    if (artifact.review?.status === 'rejected') return '<p><strong>Rejected.</strong> The candidate remains preserved for audit, is excluded from retrieval, and no source evidence was deleted.</p>'
    return ''
  }
  return `<p>Review this digest directly. Approval queues a decision for the separate apply workflow; rejection preserves source evidence and removes the candidate from retrieval.</p>
    ${artifact.review.active_change_request ? `<aside class="active-request"><strong>Changes requested</strong><p>${escapeHtml(artifact.review.active_change_request.reason)}</p></aside>` : ''}`
}

const reviewPane = (artifact, inline) => {
  const actions = resolveGovernanceActions(artifactActionInput(artifact))
  const governance = governanceCopy(artifact)
  if (!actions.length) return governance ? `<section class="artifact-governance" aria-labelledby="artifact-governance-heading"><h3 id="artifact-governance-heading">Governance review</h3>${governance}</section>` : ''
  const ready = isReadyPreviewBinding({ queue: artifactActionInput(artifact), preview: inline.preview })
  const disabled = !ready || !inline.rationale?.trim() || Boolean(inline.attempt)
  return `<section class="artifact-governance inline-review" aria-labelledby="artifact-governance-heading">
    <h3 id="artifact-governance-heading">Governance review</h3>${governance}
    <label class="review-request"><span>Update rationale</span><textarea id="inventory-review-rationale" data-action="inline-review-action" ${bindingAttributes(artifact)} placeholder="Explain this digest-bound decision"${inline.attempt ? ' disabled' : ''}>${escapeHtml(inline.rationale ?? '')}</textarea></label>
    <div class="review-action-bar">${actions.map(action => governanceButton(artifact, action, disabled)).join('')}</div>
    <p class="action-result" role="status" aria-live="polite">${escapeHtml(messageText(inline.message))}${retryButton(artifact, inline)}</p>
  </section>`
}

export const renderArtifactDetail = modal => {
  const artifact = modal.artifact
  const selected = selectedTab(modal)
  const panes = { content: item => contentPane(item, modal), lineage: lineagePane }
  const system = artifact.category === 'system'
  const closeDisabled = modal.inlineReview?.attempt ? ' disabled' : ''
  return `<div class="modal-layer" data-modal-layer><section class="dialog artifact-dialog" role="dialog" aria-modal="true" aria-labelledby="artifact-heading"><header class="dialog-header"><div><p class="eyebrow">${system ? 'READ-ONLY SYSTEM FILE' : 'KNOWLEDGE ARTIFACT'}</p><h2 id="artifact-heading">${escapeHtml(artifact.title)}</h2><p>${escapeHtml(artifact.source)} · ${escapeHtml(artifact.review?.status ?? artifact.status)}</p></div><button id="modal-close" data-action="close-modal" aria-label="Close artifact details"${closeDisabled}>Close</button></header><nav class="dialog-tabs" role="tablist" aria-label="Artifact details">${tabs(selected)}</nav><div id="artifact-tabpanel" class="dialog-body" role="tabpanel" aria-labelledby="artifact-tab-${selected}">${panes[selected](artifact)}</div></section></div>`
}
