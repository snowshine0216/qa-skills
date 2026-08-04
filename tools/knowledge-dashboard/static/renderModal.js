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

const evaluationSource = (title, reference) => `<article class="evaluation-source"><header><strong>${escapeHtml(title)} · ${escapeHtml(reference.artifact_id)}</strong><code>${escapeHtml(reference.source ?? 'Source unavailable')}</code></header><pre>${escapeHtml(reference.content ?? '')}</pre></article>`

const evaluationCase = modal => {
  const item = modal.dossier
  return `<div class="modal-layer" data-modal-layer><section class="dialog evaluation-dialog" role="dialog" aria-modal="true" aria-labelledby="evaluation-case-heading"><header class="dialog-header"><div><p class="eyebrow">${escapeHtml(item.suite)} CASE DOSSIER</p><h2 id="evaluation-case-heading">${escapeHtml(item.case_id)}</h2><p>Exact pinned inputs, objective gates, sources, and latest result.</p></div><button id="modal-close" data-action="close-modal" aria-label="Close evaluation case">Close</button></header><div class="dialog-body evaluation-dossier">
    <section class="dossier-copy"><span>Query used</span><p>${escapeHtml(item.query)}</p></section><section class="dossier-copy"><span>Expected result</span><p>${escapeHtml(item.expected_result)}</p></section>
    <div class="detail-grid"><div><span>Dataset</span><strong>${escapeHtml(item.dataset)}</strong></div><div><span>Cutoff</span><strong>${escapeHtml(item.cutoff ?? 'Not applicable')}</strong></div><div><span>Snapshots</span><strong>${escapeHtml(Object.values(item.snapshots ?? {}).filter(Boolean).join(' · ') || 'None pinned')}</strong></div><div><span>Latest result</span><strong>${escapeHtml(item.latest_result?.passed === true ? 'Passed' : item.latest_result?.passed === false ? 'Failed' : 'Not run')}</strong></div></div>
    <section><div class="section-heading"><h3>Objective pass gates</h3></div><pre class="compact-json">${escapeHtml(JSON.stringify(item.gates, null, 2))}</pre></section>
    <div class="reference-list"><button id="evaluation-json-reference" data-action="open-reference" data-id="${escapeHtml(item.json_reference.reference_id)}"><span>Open exact case JSON</span><code>${escapeHtml(item.json_reference.label)}</code></button>${(item.component_references ?? []).filter(value => value.reference_id).map((value, index) => `<button id="evaluation-component-${index}" data-action="open-reference" data-id="${escapeHtml(value.reference_id)}"><span>Open exact component</span><code>${escapeHtml(value.label)}</code></button>`).join('')}</div>
    <section class="source-sections"><h3>Required positives</h3>${item.required_positive_references.length ? item.required_positive_references.map(reference => evaluationSource('Required positive', reference)).join('') : '<p>None.</p>'}<h3>Hard negatives</h3>${item.hard_negative_references.length ? item.hard_negative_references.map(reference => evaluationSource('Hard negative', reference)).join('') : '<p>None.</p>'}</section>
    ${item.latest_result ? `<section><h3>Latest exact result</h3><pre class="compact-json">${escapeHtml(JSON.stringify(item.latest_result, null, 2))}</pre></section>` : ''}
  </div><footer class="dialog-actions"><button data-action="open-evaluation-draft" data-case-id="${escapeHtml(item.case_id)}">Edit as draft</button><button class="primary" data-action="close-modal">Close</button></footer></section></div>`
}

const draftValue = (draft, key) => escapeHtml(draft?.[key] ?? '')
const evaluationDraft = modal => modal.saved ? `<div class="modal-layer" data-modal-layer><section class="dialog draft-dialog" role="dialog" aria-modal="true" aria-labelledby="evaluation-draft-heading"><header class="dialog-header"><div><p class="eyebrow">DRAFT SAVED</p><h2 id="evaluation-draft-heading">${escapeHtml(modal.saved.case_id)}</h2><p>Saved separately from governed evaluation JSON.</p></div><button id="modal-close" data-action="close-modal">Close</button></header><div class="dialog-body"><aside class="help-rule"><strong>Not enabled</strong><p>This draft will not run automatically and did not change any pinned case.</p></aside><code>${escapeHtml(modal.saved.draft_id)}</code></div></section></div>` : `<div class="modal-layer" data-modal-layer><section class="dialog draft-dialog" role="dialog" aria-modal="true" aria-labelledby="evaluation-draft-heading"><header class="dialog-header"><div><p class="eyebrow">NON-ENABLED DRAFT</p><h2 id="evaluation-draft-heading">${modal.editing ? 'Edit evaluation case' : 'Add evaluation case'}</h2><p>Required fields are validated before a disabled draft is saved.</p></div><button id="modal-close" data-action="close-modal">Close</button></header><div class="dialog-body evaluation-draft-form">
  <label>Case ID<input id="eval-draft-case_id" value="${draftValue(modal.draft, 'case_id')}" aria-invalid="${modal.errorField === 'case_id'}"></label>
  <label>Suite<select id="eval-draft-suite"><option value="phase0" ${modal.draft.suite === 'phase0' ? 'selected' : ''}>Phase 0</option><option value="phase45" ${modal.draft.suite === 'phase45' ? 'selected' : ''}>Phase 4.5</option><option value="golden" ${modal.draft.suite === 'golden' ? 'selected' : ''}>Golden plans</option></select></label>
  <label class="wide">Query<textarea id="eval-draft-query" aria-invalid="${modal.errorField === 'query'}">${draftValue(modal.draft, 'query')}</textarea></label>
  <label class="wide">Expected result<textarea id="eval-draft-expected_result" aria-invalid="${modal.errorField === 'expected_result'}">${draftValue(modal.draft, 'expected_result')}</textarea></label>
  <label class="wide">Dataset<input id="eval-draft-dataset" value="${draftValue(modal.draft, 'dataset')}" aria-invalid="${modal.errorField === 'dataset'}"></label>
  <label class="wide">Required positives (comma separated)<input id="eval-draft-required_positives" value="${draftValue(modal.draft, 'required_positives')}"></label>
  <label class="wide">Hard negatives (comma separated)<input id="eval-draft-hard_negatives" value="${draftValue(modal.draft, 'hard_negatives')}"></label>
  <label class="wide">Objective gates (JSON)<textarea id="eval-draft-gates" aria-invalid="${modal.errorField === 'gates'}">${draftValue(modal.draft, 'gates')}</textarea></label>
  ${modal.error ? `<p class="field-error wide" role="alert">${escapeHtml(modal.error)}</p>` : ''}
  </div><footer class="dialog-actions"><button data-action="close-modal">Cancel</button><button class="primary" data-action="save-evaluation-draft">Save disabled draft</button></footer></section></div>`

const retrievalFeedback = modal => modal.saved ? `<div class="modal-layer" data-modal-layer><section class="dialog feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="retrieval-feedback-heading"><header class="dialog-header"><div><p class="eyebrow">FEEDBACK RECORDED</p><h2 id="retrieval-feedback-heading">Ranking unchanged</h2><p>${escapeHtml(modal.result.title)}</p></div><button id="modal-close" data-action="close-modal">Close</button></header><div class="dialog-body"><aside class="help-rule"><strong>Review task only</strong><p>Your note was appended to Activity. It did not edit knowledge, change this ranking, or publish anything.</p></aside></div></section></div>` : `<div class="modal-layer" data-modal-layer><section class="dialog feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="retrieval-feedback-heading"><header class="dialog-header"><div><p class="eyebrow">RETRIEVAL FEEDBACK</p><h2 id="retrieval-feedback-heading">${escapeHtml(modal.result.title)}</h2><p>Explain what this result should do differently.</p></div><button id="modal-close" data-action="close-modal">Close</button></header><div class="dialog-body"><div class="feedback-context"><span>Query</span><p>${escapeHtml(modal.query)}</p><span>Selected result</span><code>${escapeHtml(modal.result.artifact_id)}</code></div><label class="review-request"><span>Required feedback</span><textarea id="retrieval-feedback-note" aria-invalid="${Boolean(modal.error)}" placeholder="Describe the expected result or ranking correction">${escapeHtml(modal.note ?? '')}</textarea>${modal.error ? `<span class="field-error" role="alert">${escapeHtml(modal.error)}</span>` : '<small>Feedback is append-only and cannot change the current result.</small>'}</label></div><footer class="dialog-actions"><button data-action="close-modal">Cancel</button><button class="primary" data-action="submit-retrieval-feedback">Submit feedback</button></footer></section></div>`

export const renderModal = state => {
  const modal = state.modalStack?.at(-1)
  if (!modal) return ''
  if (modal.id === 'help') return help(state)
  if (modal.id === 'artifact') return artifact(state, modal)
  if (modal.id === 'reference') return reference(modal)
  if (modal.id === 'sync-item') return syncItem(modal)
  if (modal.id === 'evaluation-case') return evaluationCase(modal)
  if (modal.id === 'evaluation-draft') return evaluationDraft(modal)
  if (modal.id === 'retrieval-feedback') return retrievalFeedback(modal)
  return ''
}
