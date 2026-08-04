import { escapeHtml } from './renderShared.js'

const rootPath = state => state.summary?.roots?.knowledge_display_root ?? state.summary?.roots?.knowledge_root ?? 'knowledge/'

const help = state => `<div class="modal-layer" data-modal-layer>
  <section class="dialog help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-heading">
    <header class="dialog-header"><div><p class="eyebrow">Site introduction</p><h2 id="help-heading">How Knowledge Ops works</h2><p>Where the inventory, evaluation evidence, and retrieval results come from.</p></div><button id="modal-close" data-action="close-modal" aria-label="Close help">Close</button></header>
    <div class="dialog-body">
      <p class="help-intro">This local control room lets QA operators browse, synchronize, review, evaluate, and retrieve governed knowledge without treating raw source files as published knowledge.</p>
      <div class="help-flow">
        <article><strong>Inventory</strong><p>Reads operator-facing artifacts from <code>${escapeHtml(rootPath(state))}</code>. System manifests, snapshots, digests, indexes, and logs are excluded unless explicitly included.</p></article>
        <article><strong>Sync</strong><p>Scans every configured source tree across releases, reuses unchanged snapshots, and creates concise proposals for changed domain knowledge. It never approves or publishes automatically.</p></article>
        <article><strong>Reviews</strong><p>Approve queues a digest-bound proposal for application. Request changes requires an operator note and can be retracted. Reject preserves source evidence for audit but keeps the proposal out of retrieval.</p></article>
        <article><strong>Evaluations</strong><p>Loads pinned case definitions from <code>skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/*.json</code>, then records the exact query, labels, snapshots, gates, and result for each case.</p></article>
        <article><strong>Retrieval lab</strong><p>Runs your free-form query against processed searchable knowledge in the inventory. Pending, rejected, source QA plans, and system files are not returned. Results include their artifact source and matching evidence.</p></article>
        <article><strong>Feedback</strong><p>Captures the query, selected result, and expected behavior as a digest-bound review task. Feedback never edits the corpus directly.</p></article>
      </div>
      <aside class="help-rule"><strong>Retrieval boundary</strong><p>All dashboard retrieval is local and corpus-backed. This interface does not search the internet or silently use unreviewed proposals.</p></aside>
    </div>
    <footer class="dialog-actions"><button class="primary" data-action="close-modal">Got it</button></footer>
  </section>
</div>`

const tabs = (modal, system) => ['summary', 'content', 'lineage', ...(system ? [] : ['review'])].map(tab => `<button data-action="artifact-tab" data-tab="${tab}" role="tab" aria-selected="${modal.tab === tab}">${tab === 'content' ? 'Knowledge content' : tab[0].toUpperCase() + tab.slice(1)}</button>`).join('')

const summaryPane = artifact => `<div class="detail-grid"><div><span>Status</span><strong>${escapeHtml(artifact.status)}</strong></div><div><span>Type</span><strong>${escapeHtml(artifact.category)}</strong></div><div><span>Source</span><strong>${escapeHtml(artifact.source)}</strong></div><div><span>Updated</span><strong>${escapeHtml(artifact.updated_at ?? 'Not recorded')}</strong></div></div><p>${artifact.searchable ? 'Processed and eligible for local retrieval.' : artifact.category === 'system' ? 'Read-only repository infrastructure. Excluded from retrieval and governance.' : 'Not eligible for retrieval until its review state permits it.'}</p>`

const contentPane = artifact => `<div class="exact-content"><div class="exact-toolbar"><strong>Exact source content</strong><code>${escapeHtml(artifact.path)}</code></div><pre>${escapeHtml(artifact.content ?? 'Binary content is not rendered.')}</pre></div>`

const lineagePane = artifact => `<dl class="lineage"><div><dt>Artifact ID</dt><dd><code>${escapeHtml(artifact.artifact_id)}</code></dd></div><div><dt>Digest</dt><dd><code>${escapeHtml(artifact.digest)}</code></dd></div><div><dt>Repository path</dt><dd><code>${escapeHtml(artifact.path)}</code></dd></div></dl><div class="reference-list">${(artifact.references ?? []).map(reference => `<button id="reference-${escapeHtml(reference.reference_id.replace(':', '-'))}" data-action="open-reference" data-id="${escapeHtml(reference.reference_id)}"><span>Open exact reference</span><code>${escapeHtml(reference.label)}</code></button>`).join('')}</div>`

const reviewPane = (artifact, modal) => artifact.review?.governable
  ? `<p>Review this digest directly. Approval queues a decision for the separate apply workflow; rejection preserves source evidence and removes the candidate from retrieval.</p>
    ${artifact.review.active_change_request ? `<aside class="active-request"><strong>Changes requested</strong><p>${escapeHtml(artifact.review.active_change_request.reason)}</p></aside>` : ''}
    ${modal.reviewMode === 'request' ? `<label class="review-request"><span>Required change request</span><textarea id="change-request-reason" aria-invalid="${Boolean(modal.reviewError)}" placeholder="Describe the reusable correction that is required">${escapeHtml(modal.reviewReason ?? '')}</textarea>${modal.reviewError ? `<span class="field-error" role="alert">${escapeHtml(modal.reviewError)}</span>` : '<small>This note is recorded in Activity and can be retracted later.</small>'}</label>` : ''}
    <div class="review-action-bar">
      ${artifact.review.available_actions.includes('approve') ? '<button data-action="artifact-review" data-review-action="approve">Approve</button>' : ''}
      ${artifact.review.available_actions.includes('request-changes') && modal.reviewMode !== 'request' ? '<button data-action="show-change-request">Request changes</button>' : ''}
      ${modal.reviewMode === 'request' ? '<button class="primary" data-action="submit-change-request">Submit request</button><button data-action="cancel-change-request">Cancel</button>' : ''}
      ${artifact.review.available_actions.includes('retract-change-request') ? '<button id="retract-change-request" data-action="artifact-review" data-review-action="retract-change-request">Retract request</button>' : ''}
      ${artifact.review.available_actions.includes('reject') ? '<button data-action="artifact-review" data-review-action="reject">Reject</button>' : ''}
    </div>`
  : artifact.review?.status === 'approved'
    ? '<p><strong>Approved.</strong> This digest-bound decision is queued for the separate apply workflow. No knowledge file was published or changed by this review.</p>'
    : artifact.review?.status === 'rejected'
      ? '<p><strong>Rejected.</strong> The candidate remains preserved for audit, is excluded from retrieval, and no source evidence was deleted.</p>'
      : '<p>This artifact is immutable or already processed. It can receive feedback, but it cannot be approved or rejected from this panel.</p>'

const artifact = (state, modal) => {
  const item = modal.artifact
  const system = item.category === 'system'
  const panes = { summary: summaryPane, content: contentPane, lineage: lineagePane, review: item => reviewPane(item, modal) }
  return `<div class="modal-layer" data-modal-layer><section class="dialog artifact-dialog" role="dialog" aria-modal="true" aria-labelledby="artifact-heading"><header class="dialog-header"><div><p class="eyebrow">${system ? 'READ-ONLY SYSTEM FILE' : 'KNOWLEDGE ARTIFACT'}</p><h2 id="artifact-heading">${escapeHtml(item.title)}</h2><p>${escapeHtml(item.source)} · ${escapeHtml(item.review?.status ?? item.status)}</p></div><button id="modal-close" data-action="close-modal" aria-label="Close artifact details">Close</button></header><nav class="dialog-tabs" role="tablist">${tabs(modal, system)}</nav><div class="dialog-body" role="tabpanel">${panes[modal.tab](item)}</div></section></div>`
}

const reference = modal => `<div class="modal-layer nested" data-modal-layer><section class="dialog reference-dialog" role="dialog" aria-modal="true" aria-labelledby="reference-heading"><header class="dialog-header"><div><p class="eyebrow">EXACT REPOSITORY REFERENCE</p><h2 id="reference-heading">${escapeHtml(modal.reference.label)}</h2><p>${escapeHtml(modal.reference.total_bytes)} bytes · ${escapeHtml(modal.reference.digest)}</p></div><button id="modal-close" data-action="close-modal" aria-label="Close exact reference">Close</button></header><div class="dialog-body"><pre class="reference-content">${escapeHtml(modal.reference.content)}</pre></div></section></div>`

const syncItem = modal => `<div class="modal-layer" data-modal-layer><section class="dialog sync-item-dialog" role="dialog" aria-modal="true" aria-labelledby="sync-item-heading"><header class="dialog-header"><div><p class="eyebrow">SYNC ITEM DIAGNOSIS</p><h2 id="sync-item-heading">${escapeHtml(modal.item.title ?? modal.item.item_id)}</h2><p>${escapeHtml(modal.item.source_id)} · release ${escapeHtml(modal.item.release)} · ${escapeHtml(modal.item.state)}</p></div><button id="modal-close" data-action="close-modal" aria-label="Close sync item details">Close</button></header><div class="dialog-body"><div class="detail-grid"><div><span>Parent run</span><strong>${escapeHtml(modal.run.run_id)}</strong></div><div><span>Result state</span><strong>${escapeHtml(modal.item.state)}</strong></div><div><span>Produced artifacts</span><strong>${escapeHtml(modal.item.produced_artifacts?.length ?? 0)}</strong></div><div><span>Recovery</span><strong>${modal.item.retry_eligible ? 'Retry eligible' : 'Completed; excluded from retry'}</strong></div></div>${modal.item.diagnosis ? `<aside class="diagnosis"><strong>Diagnosis and remediation</strong><p>${escapeHtml(modal.item.diagnosis)}</p></aside>` : '<p>No diagnosis is required. The retained evidence confirms this item completed without a blocking change.</p>'}<div class="reference-list">${(modal.item.references ?? []).map(reference => `<button id="sync-reference-${escapeHtml(reference.reference_id.replace(':', '-'))}" data-action="open-reference" data-id="${escapeHtml(reference.reference_id)}"><span>Open exact evidence</span><code>${escapeHtml(reference.label)}</code></button>`).join('')}</div>${modal.item.retry_eligible ? `<div class="review-action-bar"><button data-action="retry-sync">Retry failed items</button>${modal.item.resume_eligible ? '<button data-action="resume-sync">Resume interrupted run</button>' : ''}</div>` : ''}</div></section></div>`

export const renderModal = state => {
  const modal = state.modalStack?.at(-1)
  if (!modal) return ''
  if (modal.id === 'help') return help(state)
  if (modal.id === 'artifact') return artifact(state, modal)
  if (modal.id === 'reference') return reference(modal)
  if (modal.id === 'sync-item') return syncItem(modal)
  return ''
}
