const syncItem = (button, state, openModal, draw, activateModal, document, scrollY) => {
  const selectedSync = state.get().selectedSync
  const item = [...(selectedSync?.items ?? []), ...(selectedSync?.target_results ?? [])]
    .find(candidate => (candidate.item_id ?? candidate.target_key) === button.dataset.id)
  if (!item) return
  state.set(openModal(state.get(), { id: 'sync-item', item, run: state.get().selectedSync, triggerId: button.id, scrollY }))
  draw(); activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger: button, scrollY })
}

const clickActions = context => Object.freeze({
  nav: button => context.navigate(button.dataset.view), theme: () => context.toggleTheme(), 'focus-search': () => context.focusInventorySearch(),
  help: button => context.support.showHelp(button), 'close-modal': () => context.dismissModal(),
  'open-artifact': button => context.artifact.open(button, button.dataset.id), 'open-reference': button => context.support.showReference(button, button.dataset.id),
  'open-golden-plan': button => context.openGoldenPlan(button, button.dataset.caseId), 'open-golden-component': button => context.openGoldenComponent(button),
  'evaluation-case': button => context.evaluation.showCase(button, button.dataset.id), 'evaluation-draft-lifecycle': button => context.evaluation.showSavedDraft(button, button.dataset.draftId),
  'open-evaluation-draft': button => context.evaluation.showDraft(button, button.dataset.caseId), 'revise-evaluation-draft': button => context.evaluation.reviseDraft(button),
  'save-evaluation-draft': () => context.evaluation.saveDraft(), 'replay-evaluation': button => context.evaluation.replay(button),
  'propose-evaluation-draft': button => context.evaluation.promote(button), 'decide-evaluation-promotion': button => context.evaluation.decide(button),
  'copy-evaluation-apply-command': button => context.evaluation.copyApplyCommand(button), 'open-retrieval-feedback': button => context.support.showRetrievalFeedback(button, button.dataset.id),
  'toggle-retrieval-feedback': button => context.support.toggleRetrievalFeedback(button.dataset.id), 'submit-retrieval-feedback': () => context.support.submitRetrievalFeedback(),
  'submit-artifact-feedback': () => context.artifact.submitFeedback(), 'artifact-tab': button => context.artifact.selectTab(button.dataset.tab),
  'show-change-request': () => context.artifact.showChangeRequest(), 'cancel-change-request': () => context.artifact.cancelChangeRequest(), 'submit-change-request': () => context.artifact.submitChangeRequest(),
  'artifact-review': button => context.artifact.submitReview(button.dataset.reviewAction), 'release-filter': button => context.transition({ releaseFilter: button.dataset.filter }),
  'reset-release-filter': () => context.transition({ releaseSearch: '', releaseFilter: 'all' }), page: button => context.selectPage(button.dataset.id),
  artifact: button => context.protect('app:legacy-preview', async () => context.artifact.selectPreview(button.dataset.id)),
  'review-bundle': button => context.selectBundle(button.dataset.id), 'bundle-approve': () => context.governance.decideBundle('approve'), 'bundle-reject': () => context.governance.decideBundle('reject'), 'bundle-feedback': () => context.governance.decideBundle('feedback'),
  'glossary-update': button => context.governance.chooseGlossaryAction('update', button.dataset.abbreviation), 'glossary-archive': button => context.governance.chooseGlossaryAction('archive', button.dataset.abbreviation), 'glossary-preview': () => context.governance.previewGlossary(), 'glossary-save': () => context.governance.saveGlossary(),
  'eval-run': button => context.jobs.selectEvaluationRun(button.dataset.id), 'sync-run': button => context.jobs.selectSyncRun(button.dataset.id), 'scan-sync': () => context.jobs.scanSync(),
  'sync-item': button => syncItem(button, context.state, context.openModal, context.draw, context.activateModal, context.document, context.scrollY()),
  'hierarchy-label-mode': button => context.transition({ hierarchyLabelMode: button.dataset.mode }), 'eval-case': button => context.jobs.selectEvaluationCase(button.dataset.id), 'eval-artifact': button => context.jobs.selectEvaluationArtifact(button.dataset.kind),
  'refresh-evaluation': () => context.jobs.refreshEvaluation(), 'run-evaluation': button => context.jobs.startEvaluation(button.dataset.suite ?? 'retrieval-all'), 'open-usage': () => context.openView('usage'), 'open-reviews': () => context.openView('reviews'),
  sync: () => context.jobs.startSync(), 'resume-sync': () => context.jobs.resumeSync(), 'retry-sync': () => context.jobs.retrySync(), 'retry-diagnostics': () => context.jobs.retryOptionalDiagnostics(), feedback: () => context.artifact.submitPreviewFeedback(context.document.querySelector('#feedback-note')?.value ?? ''),
})

const handleInput = (event, context) => {
  const inputId = event.target.id
  const focus = { id: inputId, selectionStart: event.target.selectionStart, selectionEnd: event.target.selectionEnd }
  if (inputId === 'artifact-search') context.state.set({ ...context.state.get(), artifactSearch: event.target.value })
  else if (inputId === 'inventory-search') context.state.set({ ...context.state.get(), inventory: { ...context.state.get().inventory, query: event.target.value } })
  else if (inputId === 'change-request-reason') { context.artifact.updateChangeRequest(event.target.value); context.restoreInput(focus); return }
  else if (inputId.startsWith('eval-draft-')) { const canSave = context.evaluation.updateDraft(inputId.slice('eval-draft-'.length), event.target.value); context.document.querySelector('[data-action="save-evaluation-draft"]')?.toggleAttribute('disabled', !canSave); event.target.setAttribute('aria-invalid', 'false'); return }
  else if (inputId === 'retrieval-feedback-note') { context.support.updateRetrievalFeedback(event.target.value); context.restoreInput(focus); return }
  else if (inputId === 'evaluation-promotion-reason') { context.evaluation.updateReviewReason(event.target.value); context.restoreInput(focus); return }
  else if (inputId === 'artifact-feedback-note') { context.artifact.updateFeedback(event.target.value); context.restoreInput(focus); return }
  else if (inputId === 'feedback-note') { context.artifact.updatePreviewFeedback(event.target.value); context.restoreInput(focus); return }
  else if (inputId === 'retrieval-query') { context.state.set({ ...context.state.get(), retrievalQuery: event.target.value }); return }
  else if (inputId === 'activity-query') context.state.set({ ...context.state.get(), activityQuery: event.target.value })
  else if (inputId === 'release-search') context.state.set({ ...context.state.get(), releaseSearch: event.target.value })
  else if (inputId === 'evaluation-suite') context.state.set({ ...context.state.get(), evaluationSuite: event.target.value })
  else if (inputId === 'review-reason') { context.state.set({ ...context.state.get(), reviewReason: event.target.value }); return }
  else if (inputId.startsWith('journey-')) context.setJourneyFilter(inputId, event.target.value)
  else return
  context.draw(); context.restoreInput(focus)
}

const handleChange = (event, context) => {
  const fields = { 'inventory-status': 'status', 'inventory-type': 'type', 'inventory-sort': 'sort' }
  if (fields[event.target.id]) context.state.set({ ...context.state.get(), inventory: { ...context.state.get().inventory, [fields[event.target.id]]: event.target.value } })
  else if (event.target.id === 'include-system') context.state.set({ ...context.state.get(), inventory: { ...context.state.get().inventory, includeSystem: event.target.checked } })
  else if (event.target.id === 'eval-draft-suite') { context.evaluation.updateDraft('suite', event.target.value); return }
  else if (event.target.id === 'retrieval-limit') context.state.set({ ...context.state.get(), retrievalLimit: Number(event.target.value) })
  else if (event.target.id === 'retrieval-feedback-filter') context.state.set({ ...context.state.get(), retrievalFeedbackFilter: event.target.value })
  else if (event.target.id === 'activity-type') context.state.set({ ...context.state.get(), activityType: event.target.value })
  else if (event.target.id === 'sync-scope') context.state.set({ ...context.state.get(), syncScope: event.target.value })
  else if (event.target.id === 'sync-history-scope') context.state.set({ ...context.state.get(), syncHistoryScope: event.target.value })
  else return
  context.draw()
}

export const wireDashboardEvents = context => {
  const actions = clickActions(context)
  context.node.addEventListener('click', event => actions[event.target.closest('[data-action]')?.dataset.action]?.(event.target.closest('[data-action]')))
  context.node.addEventListener('submit', event => { if (event.target.matches('[data-action="retrieve"]')) { event.preventDefault(); context.retrieve() } })
  context.node.addEventListener('input', event => handleInput(event, context))
  context.node.addEventListener('change', event => handleChange(event, context))
  context.document.addEventListener('keydown', event => context.handleKeydown(event))
}
