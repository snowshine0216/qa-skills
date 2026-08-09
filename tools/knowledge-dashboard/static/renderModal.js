import { renderArtifactDetail } from './renderArtifactDetail.js'
import { renderEvaluationDraft, renderEvaluationLifecycle } from './renderEvaluationLifecycle.js'
import { renderGoldenPlanDetail } from './renderGoldenPlanDetail.js'
import { escapeHtml } from './renderShared.js'
import { inventoryStatusLabel } from './inventoryStatusPresentation.js'
import { presentSyncTarget } from './syncPresentation.js'

const rootPath = state => state.summary?.roots?.knowledge_root ?? 'knowledge/'
const fileName = artifact => artifact.file_name ?? [artifact.source_path, artifact.path, artifact.title, artifact.artifact_id]
  .find(value => value != null && String(value).trim() !== '')?.replace(/\/+$/, '').split('/').at(-1)
const reviewSourcePath = artifact => artifact.source_path ?? artifact.path ?? 'No source path recorded'
const reviewCurrentStatus = artifact => inventoryStatusLabel(artifact.review?.status ?? artifact.visible_status ?? artifact.status ?? 'Unknown')

const help = state => `<div class="modal-layer" data-modal-layer><section class="dialog help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-heading"><header class="dialog-header"><div><p class="eyebrow">Site introduction</p><h2 id="help-heading">How Knowledge Ops works</h2><p>Where the inventory, evaluation evidence, and retrieval results come from.</p></div><button id="modal-close" data-action="close-modal" aria-label="Close help">Close</button></header><div class="dialog-body"><p class="help-intro">This local control room lets QA operators browse, synchronize, review, evaluate, and retrieve governed knowledge without treating raw source files as published knowledge.</p><div class="help-flow">
  <article><strong>Inventory</strong><p>Reads operator-facing artifacts from <code>${escapeHtml(rootPath(state))}</code>. System manifests, snapshots, digests, indexes, and logs are excluded unless explicitly included.</p></article>
  <article><strong>Sync</strong><p>Scans every configured source tree across releases, reuses unchanged snapshots, and creates concise proposals for changed domain knowledge. It never approves or publishes automatically.</p></article>
  <article><strong>Reviews</strong><p>Approve queues a digest-bound proposal for application. Request changes requires an operator note and can be retracted. Reject preserves source evidence for audit but keeps the proposal out of retrieval.</p></article>
  <article><strong>Evaluations</strong><p>Loads pinned case definitions from <code>skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/*.json</code>, then records the exact query, labels, snapshots, gates, and result for each case.</p></article>
  <article><strong>Golden Plans</strong><p>Shows human-curated reference plans for backtest comparison. They are not retrieval evaluation cases and cannot be replayed or scored here.</p></article>
  <article><strong>Retrieval lab</strong><p>Runs your free-form query against processed searchable knowledge in the inventory. Pending, rejected, source QA plans, and system files are not returned. Results include their artifact source and matching evidence.</p></article>
  <article><strong>Feedback</strong><p>Captures the query, selected result, and expected behavior as a digest-bound review task. Feedback never edits the corpus directly.</p></article>
</div><aside class="help-rule"><strong>Retrieval boundary</strong><p>All dashboard retrieval is local and corpus-backed. This interface does not search the internet or silently use unreviewed proposals.</p></aside></div><footer class="dialog-actions"><button class="primary" data-action="close-modal">Got it</button></footer></section></div>`

const referenceState = reference => reference.truncated ? 'Truncated' : reference.complete ? 'Complete' : 'Partial'
const reference = modal => {
  const state = referenceState(modal.reference)
  const bounded = modal.previewLimit === undefined ? '' : `<p>Bounded to ${escapeHtml(modal.previewLimit)} bytes · ${state}</p>`
  return `<div class="modal-layer nested" data-modal-layer><section class="dialog reference-dialog" role="dialog" aria-modal="true" aria-labelledby="reference-heading"><header class="dialog-header"><div><p class="eyebrow">${escapeHtml(modal.kicker ?? 'EXACT REPOSITORY REFERENCE')}</p><h2 id="reference-heading">${escapeHtml(modal.reference.label)}</h2><p>${escapeHtml(modal.reference.total_bytes)} bytes · ${escapeHtml(modal.reference.digest)}</p>${bounded}</div><button id="modal-close" data-action="close-modal" aria-label="Close exact reference">Close</button></header><div class="dialog-body"><pre class="reference-content" tabindex="0" aria-label="${escapeHtml(modal.reference.label)} content · ${state}">${escapeHtml(modal.reference.content)}</pre></div></section></div>`
}

const syncItem = modal => {
  const item = presentSyncTarget(modal.item)
  const recovery = item.recovery.retryEligible ? `<div class="review-action-bar"><button data-action="retry-sync">Retry failed items</button>${item.recovery.resumeEligible ? '<button data-action="resume-sync">Resume interrupted run</button>' : ''}</div>` : ''
  return `<div class="modal-layer" data-modal-layer><section class="dialog sync-item-dialog" role="dialog" aria-modal="true" aria-labelledby="sync-item-heading"><header class="dialog-header"><div><p class="eyebrow">SYNC ITEM DIAGNOSIS</p><h2 id="sync-item-heading">${escapeHtml(item.title ?? item.id)}</h2><p>${escapeHtml(item.source_id)} · release ${escapeHtml(item.release)} · ${escapeHtml(item.status)}</p></div><button id="modal-close" data-action="close-modal" aria-label="Close sync item details">Close</button></header><div class="dialog-body"><div class="detail-grid"><div><span>Parent run</span><strong>${escapeHtml(modal.run.run_id)}</strong></div><div><span>Result state</span><strong>${escapeHtml(item.status)}</strong></div><div><span>Produced artifacts</span><strong>${escapeHtml(item.produced_artifacts?.length ?? 0)}</strong></div><div><span>Recovery</span><strong>${item.recovery.retryEligible ? 'Retry eligible' : 'Completed; excluded from retry'}</strong></div></div>${item.diagnosis ? `<aside class="diagnosis"><strong>Diagnosis and remediation</strong><p>${escapeHtml(item.diagnosis)}</p></aside>` : '<p>No diagnosis is required. The retained evidence confirms this item completed without a blocking change.</p>'}<div class="reference-list">${(item.references ?? []).map(value => `<button id="sync-reference-${escapeHtml(value.reference_id.replace(':', '-'))}" data-action="open-reference" data-id="${escapeHtml(value.reference_id)}"><span>Open exact evidence</span><code>${escapeHtml(value.label)}</code></button>`).join('')}</div>${recovery}</div></section></div>`
}

const retrievalFeedback = modal => modal.saved
  ? `<div class="modal-layer" data-modal-layer><section class="dialog feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="retrieval-feedback-heading"><header class="dialog-header"><div><p class="eyebrow">FEEDBACK RECORDED</p><h2 id="retrieval-feedback-heading">Ranking unchanged</h2><p>${escapeHtml(modal.result.title)}</p></div><button id="modal-close" data-action="close-modal">Close</button></header><div class="dialog-body"><aside class="help-rule" role="status"><strong>Feedback saved</strong><p>Your note was appended to Activity. It did not edit knowledge, change this ranking, or publish anything.</p></aside></div></section></div>`
  : `<div class="modal-layer" data-modal-layer><section class="dialog feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="retrieval-feedback-heading"><header class="dialog-header"><div><p class="eyebrow">RETRIEVAL FEEDBACK</p><h2 id="retrieval-feedback-heading">${escapeHtml(modal.result.title)}</h2><p>Explain what this result should do differently.</p></div><button id="modal-close" data-action="close-modal">Close</button></header><div class="dialog-body"><div class="feedback-context"><span>Query</span><p>${escapeHtml(modal.query)}</p><span>Selected result</span><code>${escapeHtml(modal.result.artifact_id)}</code></div><label class="review-request"><span>Required feedback</span><textarea id="retrieval-feedback-note" aria-invalid="${Boolean(modal.error)}" placeholder="Describe the expected result or ranking correction">${escapeHtml(modal.note ?? '')}</textarea>${modal.error ? `<span class="field-error" role="alert">${escapeHtml(modal.error)}</span>` : '<small>Feedback is append-only and cannot change the current result.</small>'}</label></div><footer class="dialog-actions"><button data-action="close-modal">Cancel</button><button class="primary" data-action="submit-retrieval-feedback">Submit feedback</button></footer></section></div>`

const reviewAction = modal => {
  const disabled = modal.submitting ? ' disabled' : ''
  const status = modal.error || (modal.submitting ? 'Submitting durable review action…' : `Resulting status: ${modal.resulting_status}`)
  return `<div class="modal-layer" data-modal-layer><section class="dialog review-action-dialog" role="dialog" aria-modal="true" aria-labelledby="review-action-heading" aria-describedby="review-action-context review-action-message"><header class="dialog-header"><div><p class="eyebrow">CONFIRM ${escapeHtml(modal.action)}</p><h2 id="review-action-heading">${escapeHtml(fileName(modal.artifact))}</h2><p id="review-action-context"><span>${escapeHtml(modal.artifact.title ?? modal.artifact.artifact_id)}</span> · <code>${escapeHtml(modal.artifact.artifact_id)}</code> · <span>${escapeHtml(modal.artifact.source ?? 'Repository')}</span> · <code>${escapeHtml(reviewSourcePath(modal.artifact))}</code> · <code>${escapeHtml(modal.artifact.digest)}</code> · <span>Current: ${escapeHtml(reviewCurrentStatus(modal.artifact))}</span> · <span>Result: ${escapeHtml(modal.resulting_status)}</span></p></div><button id="modal-close" data-action="close-review-action" aria-label="Close confirmation"${disabled}>Close</button></header><div class="dialog-body"><label class="review-request"><span>Required operator comment</span><textarea id="review-action-comment" aria-invalid="${Boolean(modal.error)}" aria-describedby="review-action-message"${disabled} placeholder="Record the reason for this ${escapeHtml(modal.action)} action">${escapeHtml(modal.comment)}</textarea>${modal.error ? '' : '<small>The current digest and status will be checked again when you confirm.</small>'}</label><p id="review-action-message" class="action-result" role="status" aria-live="polite">${escapeHtml(status)}</p></div><footer class="dialog-actions"><button data-action="close-review-action"${disabled}>Cancel</button>${modal.stale ? '<button class="primary" data-action="refresh-review-action">Refresh changed artifact</button>' : `<button class="primary" data-action="confirm-review-action"${!modal.comment.trim() || modal.submitting ? ' disabled' : ''}>Confirm ${escapeHtml(modal.action)}</button>`}</footer></section></div>`
}

const renderers = Object.freeze({
  help, artifact: modal => renderArtifactDetail(modal), reference, 'sync-item': syncItem,
  'evaluation-lifecycle': renderEvaluationLifecycle, 'evaluation-draft': renderEvaluationDraft,
  'golden-plan': renderGoldenPlanDetail,
  'retrieval-feedback': retrievalFeedback,
  'review-action': reviewAction,
})

export const renderModal = state => {
  const modal = state.modalStack?.at(-1)
  return modal ? (renderers[modal.id]?.(modal.id === 'help' ? state : modal) ?? '') : ''
}
