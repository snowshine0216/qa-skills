import { badge, escapeHtml } from './renderShared.js'

const suiteNames = Object.freeze({ phase0: 'Phase 0', phase45: 'Phase 4.5' })
const label = value => suiteNames[value] ?? value
const draftValue = (draft, key) => escapeHtml(draft?.[key] ?? '')
const statusLabel = value => value === 'pending-apply' ? 'Pending apply' : String(value ?? '').replaceAll('-', ' ')
const sentenceLabel = value => `${statusLabel(value).charAt(0).toUpperCase()}${statusLabel(value).slice(1)}`

const replayCard = replay => `<article class="evaluation-replay-result" data-origin="${escapeHtml(replay.definition_origin)}">
  <header><div><p class="eyebrow">${replay.definition_origin === 'draft' ? 'Draft definition' : 'Governed definition'}</p><strong>${escapeHtml(label(replay.suite))}</strong></div>${badge(replay.status === 'completed' ? 'Completed' : replay.status, replay.status === 'failed' ? 'warn' : replay.status === 'completed' ? 'good' : '')}</header>
  <dl><div><dt>Run ID</dt><dd><code>${escapeHtml(replay.run_id)}</code></dd></div><div><dt>Definition digest</dt><dd><code>${escapeHtml(replay.definition_digest)}</code></dd></div><div><dt>Result</dt><dd>${replay.status === 'completed' ? (replay.passed ? 'Passed' : 'Failed') : 'Pending'}</dd></div></dl>
</article>`

const replayHistory = replays => replays.length
  ? `<section class="lifecycle-section"><div class="section-heading"><h3>Persisted replay evidence</h3>${badge(`${replays.length} runs`)}</div><div class="evaluation-replay-list">${replays.map(replayCard).join('')}</div></section>`
  : `<section class="lifecycle-section empty-lifecycle"><h3>Persisted replay evidence</h3><p>No replay has been persisted for this case yet.</p></section>`

const applicationCopy = promotion => {
  if (promotion.application_state === 'active') return Object.freeze({
    heading: 'Authoritative governed digest observed', tone: 'good', className: 'active',
    detail: 'The proposed definition digest now exists in the authoritative governed suite.',
  })
  if (promotion.application_state === 'applied-to-worktree') return Object.freeze({
    heading: 'Applied to a feature worktree, not authoritative', tone: '', className: 'applied-to-worktree',
    detail: 'The durable apply attempt is complete. Active remains false until the authoritative governed digest is observed after merge and reconciliation.',
  })
  return Object.freeze({
    heading: promotion.apply_attempt ? 'Apply recovery required' : 'Approved, awaiting apply',
    tone: 'warn', className: 'pending-apply',
    detail: 'Approval records pending apply; it does not change the governed corpus.',
  })
}

const applyCommand = (promotion, modal) => {
  if (!promotion.apply_command) return ''
  const statusId = `evaluation-apply-copy-status-${promotion.promotion_id}`
  return `<div class="evaluation-apply-command"><p class="eyebrow">OPERATOR COMMAND</p><code>${escapeHtml(promotion.apply_command)}</code><button data-action="copy-evaluation-apply-command" data-promotion-id="${escapeHtml(promotion.promotion_id)}" aria-describedby="${escapeHtml(statusId)}">Copy apply command</button><p id="${escapeHtml(statusId)}" role="status" aria-live="polite">${escapeHtml(modal.applyCopyStatus ?? '')}</p></div>`
}

const approvedPromotion = (promotion, modal) => {
  const copy = applicationCopy(promotion)
  const recovery = promotion.apply_attempt?.recovery_guidance
    ? `<p class="apply-recovery">${escapeHtml(promotion.apply_attempt.recovery_guidance)}</p>` : ''
  return `<section class="promotion-review ${copy.className}"><div>${badge(promotion.application_label, copy.tone)}<h3>${escapeHtml(copy.heading)}</h3></div><p>${escapeHtml(copy.detail)}</p>${recovery}<p>Apply writes only the operator-supplied feature worktree.</p><p>Active appears only after the authoritative governed digest is observed.</p>${applyCommand(promotion, modal)}</section>`
}

const promotionReview = (promotion, modal, draft) => {
  if (!promotion) return ''
  if (promotion.status === 'approved') return approvedPromotion(promotion, modal)
  if (['rejected', 'changes-requested'].includes(promotion.status)) return `<section class="promotion-review"><div>${badge(sentenceLabel(promotion.status), 'warn')}<h3>Terminal review recorded</h3></div><p>This draft remains inactive and the governed definition is unchanged.</p>${draft.is_latest === false ? '' : `<button data-action="revise-evaluation-draft" data-draft-id="${escapeHtml(draft.draft_id)}" ${modal.pendingAction ? 'disabled' : ''}>Revise draft</button>`}</section>`
  const binding = `data-promotion-id="${escapeHtml(promotion.promotion_id)}" data-draft-id="${escapeHtml(promotion.draft_id)}" data-expected-promotion-digest="${escapeHtml(promotion.promotion_digest)}"`
  return `<section class="promotion-review"><div>${badge('Proposed')}<h3>Promotion review</h3></div><p>Review is terminal. Approval records pending apply; it does not activate this definition.</p>
    <label>Review reason <textarea id="evaluation-promotion-reason" placeholder="Required for request changes or reject">${escapeHtml(modal.reviewReason ?? '')}</textarea></label>
    ${modal.reviewError ? `<p class="field-error" role="alert">${escapeHtml(modal.reviewError)}</p>` : ''}
    <div class="review-action-bar"><button data-action="decide-evaluation-promotion" data-decision="changes-requested" ${binding}>Request changes</button><button data-action="decide-evaluation-promotion" data-decision="rejected" ${binding}>Reject promotion</button><button class="primary" data-action="decide-evaluation-promotion" data-decision="approved" ${binding}>Approve promotion</button></div>
  </section>`
}

const draftCard = ({ draft, replays, promotion, modal }) => {
  const matching = replays.filter(run => run.definition_origin === 'draft' && run.draft_id === draft.draft_id && run.definition_digest === draft.definition_digest)
  const eligible = matching.some(run => run.status === 'completed' && typeof run.passed === 'boolean')
  return `<article class="evaluation-draft-card" data-draft-id="${escapeHtml(draft.draft_id)}"><header><div><p class="eyebrow">INACTIVE DRAFT</p><h3>${escapeHtml(draft.case_id)}</h3></div>${badge('Inactive')}</header>
    <p>Saved separately with no effective change. Save does not replay automatically.</p>
    <dl><div><dt>Suite</dt><dd>${escapeHtml(label(draft.target_suite))}</dd></div><div><dt>Draft ID</dt><dd><code>${escapeHtml(draft.draft_id)}</code></dd></div><div><dt>Definition digest</dt><dd><code>${escapeHtml(draft.definition_digest)}</code></dd></div></dl>
    <div class="lifecycle-actions"><button data-action="replay-evaluation" data-origin="draft" data-draft-id="${escapeHtml(draft.draft_id)}" ${modal.pendingAction ? 'disabled' : ''}>Replay draft</button><button data-action="propose-evaluation-draft" data-draft-id="${escapeHtml(draft.draft_id)}" ${eligible && !promotion && !modal.pendingAction ? '' : 'disabled'}>Propose for review</button></div>
    <p class="promotion-gate ${eligible ? 'eligible' : ''}">${eligible ? 'Eligible for promotion · matching completed replay found.' : 'Run this exact draft before promotion. A completed pass or fail qualifies.'}</p>
    ${promotionReview(promotion, modal, draft)}
  </article>`
}

const evaluationSource = (title, reference) => `<article class="evaluation-source"><header><strong>${escapeHtml(title)} · ${escapeHtml(reference.artifact_id)}</strong><code>${escapeHtml(reference.source ?? 'Source unavailable')}</code></header><pre>${escapeHtml(reference.content ?? '')}</pre></article>`

const governedDefinition = (dossier, modal) => {
  const replay = modal.replays.find(value => value.definition_origin === 'governed' && value.case_id === dossier.case_id && value.definition_digest === dossier.definition_digest)
  const result = replay?.status === 'completed' ? (replay.passed ? 'Passed' : 'Failed') : dossier.latest_result?.passed === true ? 'Passed' : dossier.latest_result?.passed === false ? 'Failed' : 'Not run'
  return `<section class="governed-definition lifecycle-section"><div class="section-heading"><div><p class="eyebrow">GOVERNED DEFINITION</p><h3>Current repository case</h3></div>${badge('Effective', 'good')}</div>
  <div class="dossier-copy"><span>Query used</span><p>${escapeHtml(dossier.query)}</p></div><div class="dossier-copy"><span>Expected result</span><p>${escapeHtml(dossier.expected_result)}</p></div>
  <dl class="lifecycle-metadata"><div><dt>Suite</dt><dd>${escapeHtml(label(dossier.suite))}</dd></div><div><dt>Case ID</dt><dd><code>${escapeHtml(dossier.case_id)}</code></dd></div><div><dt>Definition digest</dt><dd><code>${escapeHtml(dossier.definition_digest)}</code></dd></div><div><dt>Dataset · cutoff</dt><dd>${escapeHtml(dossier.dataset)} · ${escapeHtml(dossier.cutoff ?? 'N/A')}</dd></div><div><dt>Latest result</dt><dd>${result}</dd></div></dl>
  <div class="lifecycle-actions"><button data-action="replay-evaluation" data-origin="governed" data-case-id="${escapeHtml(dossier.case_id)}" ${modal.pendingAction ? 'disabled' : ''}>Replay governed case</button><button data-action="open-evaluation-draft" data-case-id="${escapeHtml(dossier.case_id)}">Edit as draft</button><button class="compound-action" id="evaluation-json-reference" data-action="open-reference" data-id="${escapeHtml(dossier.json_reference.reference_id)}"><span>Open exact case JSON</span><code>${escapeHtml(dossier.json_reference.label)}</code></button></div>
  <section><h4>Objective pass gates</h4><pre class="compact-json">${escapeHtml(JSON.stringify(dossier.gates, null, 2))}</pre></section><section class="source-sections"><h4>Required positives</h4>${dossier.required_positive_references.length ? dossier.required_positive_references.map(reference => evaluationSource('Required positive', reference)).join('') : '<p>None.</p>'}<h4>Hard negatives</h4>${dossier.hard_negative_references.length ? dossier.hard_negative_references.map(reference => evaluationSource('Hard negative', reference)).join('') : '<p>None.</p>'}</section>
</section>`
}

export const renderEvaluationLifecycle = modal => {
  const dossier = modal.dossier
  const drafts = modal.drafts.filter(draft => draft.case_id === dossier.case_id && draft.is_latest !== false)
  const replayIds = new Set(drafts.map(draft => draft.draft_id))
  const replays = modal.replays.filter(run => run.case_id === dossier.case_id || replayIds.has(run.draft_id))
  const promotionByDraft = new Map(modal.promotions.map(value => [value.draft_id, value]))
  return `<div class="modal-layer" data-modal-layer><section class="dialog evaluation-dialog lifecycle-dialog" role="dialog" aria-modal="true" aria-labelledby="evaluation-case-heading"><header class="dialog-header"><div><p class="eyebrow">EVALUATION LIFECYCLE</p><h2 id="evaluation-case-heading">${escapeHtml(dossier.case_id)}</h2><p>Governed definition, inactive revisions, persisted replay evidence, and review state.</p></div><button id="modal-close" data-action="close-modal" aria-label="Close evaluation case">Close</button></header><div class="dialog-body evaluation-lifecycle">
    ${modal.error ? `<p class="lifecycle-error" role="alert">${escapeHtml(modal.error)}</p>` : ''}
    ${dossier.governed === false ? '<section class="lifecycle-section empty-lifecycle"><h3>Governed definition</h3><p>This new-case draft has no governed definition. It remains inactive.</p></section>' : governedDefinition(dossier, modal)}
    <section class="lifecycle-section"><div class="section-heading"><h3>Inactive draft revisions</h3>${badge(`${drafts.length} drafts`)}</div>${drafts.length ? drafts.map(draft => draftCard({ draft, replays, promotion: promotionByDraft.get(draft.draft_id), modal })).join('') : '<p>No inactive draft revision exists for this governed case.</p>'}</section>
    ${replayHistory(replays)}
  </div><footer class="dialog-actions"><button class="primary" data-action="close-modal">Close</button></footer></section></div>`
}

export const renderEvaluationDraft = modal => `<div class="modal-layer" data-modal-layer><section class="dialog draft-dialog" role="dialog" aria-modal="true" aria-labelledby="evaluation-draft-heading"><header class="dialog-header"><div><p class="eyebrow">INACTIVE DRAFT</p><h2 id="evaluation-draft-heading">${modal.revising ? 'Revise evaluation draft' : modal.editing ? 'Edit evaluation case' : 'Add evaluation case'}</h2><p>Saving creates an inactive revision with no effective change and does not replay automatically.</p></div><button id="modal-close" data-action="close-modal">Close</button></header><div class="dialog-body evaluation-draft-form">
  <label>Case ID<input id="eval-draft-case_id" value="${draftValue(modal.draft, 'case_id')}" aria-invalid="${modal.errorField === 'case_id'}" ${modal.editing ? 'readonly' : ''}></label>
  <label>Suite<select id="eval-draft-suite" aria-label="Suite" ${modal.editing ? 'disabled' : ''}><option value="phase0" ${modal.draft.suite === 'phase0' ? 'selected' : ''}>Phase 0</option><option value="phase45" ${modal.draft.suite === 'phase45' ? 'selected' : ''}>Phase 4.5</option></select></label>
  <label class="wide">Query<textarea id="eval-draft-query" aria-invalid="${modal.errorField === 'query'}">${draftValue(modal.draft, 'query')}</textarea></label><label class="wide">Expected result<textarea id="eval-draft-expected_result" aria-invalid="${modal.errorField === 'expected_result'}">${draftValue(modal.draft, 'expected_result')}</textarea></label>
  <div class="wide draft-readonly"><span>Dataset</span><code>${draftValue(modal.draft, 'dataset')}</code><small>Derived from the read-only suite identity.</small></div>
  <label class="wide">Required positives (comma separated)<input id="eval-draft-required_positives" value="${draftValue(modal.draft, 'required_positives')}"></label><label class="wide">Hard negatives (comma separated)<input id="eval-draft-hard_negatives" value="${draftValue(modal.draft, 'hard_negatives')}"></label>
  <label class="wide">Objective gates (JSON)<textarea id="eval-draft-gates" aria-invalid="${modal.errorField === 'gates'}">${draftValue(modal.draft, 'gates')}</textarea></label><label class="wide">Advanced evaluator JSON<textarea id="eval-draft-advanced" aria-label="Advanced evaluator JSON" aria-invalid="${modal.errorField === 'advanced'}">${draftValue(modal.draft, 'advanced')}</textarea><small>Complete suite-specific evaluator fields. Common controls override matching JSON keys.</small></label>
  ${modal.error ? `<p class="field-error wide" role="alert">${escapeHtml(modal.error)}</p>` : ''}</div><footer class="dialog-actions"><button data-action="close-modal">Cancel</button><button class="primary" data-action="save-evaluation-draft" ${modal.canSave || modal.pendingAction ? '' : 'disabled'} ${modal.pendingAction ? 'disabled' : ''}>${modal.pendingAction ? 'Saving…' : 'Save inactive draft'}</button></footer></section></div>`
