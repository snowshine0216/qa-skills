import { api } from './api.js'
import { createArtifactModalController } from './artifactModalController.js'
import { createDashboardJobsController } from './dashboardJobsController.js'
import { activateModal, deactivateModal } from './focusManager.js'
import { createGovernanceController } from './governanceController.js'
import { createEvaluationLifecycleController } from './evaluationLifecycleController.js'
import { createReviewCenterController } from './reviewCenterController.js'
import { render } from './render.js'
import { createSupportModalController } from './supportModalController.js'
import { applyTheme, nextTheme, readThemePreference, writeThemePreference } from './theme.js'
import { closeTopModal, createInitialState, deriveViewState, isInventorySearchShortcut, openModal, routeFromHash } from './viewState.js'
import { clearOperationError, runOwnedOperation, setOperationError } from './operationState.js'

const node = document.querySelector('#app')
let state = createInitialState(readThemePreference(globalThis))
state.view = routeFromHash(globalThis.location?.hash) ?? sessionStorage.getItem('knowledge-ops-view') ?? state.view
let startupPending = true
let goldenPlanRequestId = 0
let goldenComponentRequestId = 0

const focusedControl = () => {
  const active = document.activeElement
  if (!active?.id || !node.contains(active)) return null
  return { id: active.id, selectionStart: active.selectionStart, selectionEnd: active.selectionEnd }
}
const restoreFocusedControl = focus => {
  const control = focus && document.getElementById(focus.id)
  control?.focus({ preventScroll: true })
  if (control?.setSelectionRange && Number.isInteger(focus.selectionStart)) control.setSelectionRange(focus.selectionStart, focus.selectionEnd)
}
const draw = () => {
  if (startupPending) return
  const focus = focusedControl()
  state = deriveViewState(state)
  node.innerHTML = render(state)
  restoreFocusedControl(focus)
}
const transition = patch => { state = { ...state, ...patch }; draw() }
const persistView = (view, updateHash = true) => {
  sessionStorage.setItem('knowledge-ops-view', view)
  if (updateHash && globalThis.location) globalThis.location.hash = `/${view}`
}
const handleHashChange = () => {
  const view = routeFromHash(globalThis.location?.hash)
  if (!view) return
  persistView(view, false)
  if (view === state.view) return
  goldenPlanRequestId += 1
  goldenComponentRequestId += 1
  evaluationLifecycleController.invalidateLifecycleOpen()
  state = { ...state, view }
  draw()
}
const restoreInput = ({ id, selectionStart, selectionEnd }) => {
  const input = document.querySelector(`#${id}`)
  input?.focus({ preventScroll: true })
  if (input?.setSelectionRange && Number.isInteger(selectionStart)) input.setSelectionRange(selectionStart, selectionEnd)
}
const toggleTheme = () => {
  const theme = nextTheme(state.theme)
  applyTheme(document.documentElement, theme)
  writeThemePreference(globalThis, theme)
  transition({ theme })
}
const protect = async (source, operation) => {
  const started = clearOperationError(state, source)
  if (started !== state) { state = started; draw() }
  try { await operation(); state = clearOperationError(state, source) } catch (error) { state = setOperationError(state, source, error) } finally { draw() }
}
const artifactController = createArtifactModalController({
  api, getState: () => state, setState: next => { state = next }, draw, activateModal,
  randomUUID: () => globalThis.crypto.randomUUID(), document, window: globalThis,
})
const reviewCenterController = createReviewCenterController({
  api, getState: () => state, setState: next => { state = next }, draw, activateModal, deactivateModal,
  document, randomUUID: () => globalThis.crypto.randomUUID(), openArtifact: artifactController.open,
})
const supportModalController = createSupportModalController({
  api, getState: () => state, setState: next => { state = next }, draw, activateModal, document, window: globalThis,
})
const evaluationLifecycleController = createEvaluationLifecycleController({
  api, getState: () => state, setState: next => { state = next }, draw, activateModal,
  document, window: globalThis, randomUUID: () => globalThis.crypto.randomUUID(),
})
const jobsController = createDashboardJobsController({ api, getState: () => state, setState: next => { state = next }, draw })
const governanceController = createGovernanceController({ api, getState: () => state, setState: next => { state = next }, draw, document })
const GOLDEN_COMPONENT_PREVIEW_LIMIT = 512 * 1024

globalThis.addEventListener('hashchange', handleHashChange)

const openLoadedModal = (triggerId, modal) => {
  const trigger = document.getElementById(triggerId)
  state = openModal(state, { ...modal, triggerId, scrollY: globalThis.scrollY })
  draw()
  activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger: trigger ?? { id: triggerId }, scrollY: globalThis.scrollY })
}

const openGoldenPlan = async (trigger, caseId) => {
  const requestId = ++goldenPlanRequestId
  const triggerId = trigger.id
  try {
    const detail = await api.goldenPlan(caseId)
    const ownsRequest = requestId === goldenPlanRequestId && state.view === 'golden' && !state.modalStack.length
    if (ownsRequest) openLoadedModal(triggerId, { id: 'golden-plan', detail })
  } catch (error) {
    if (requestId === goldenPlanRequestId) { state = setOperationError(state, 'app:golden-plan', error); draw() }
  }
}

const openGoldenComponent = async trigger => {
  const parent = state.modalStack.at(-1)
  const referenceId = trigger.dataset.id
  const caseId = parent?.detail?.case?.case_id
  const parentOwnsReference = parent?.id === 'golden-plan'
    && parent.detail.components.some(component => component.reference_id === referenceId)
  if (!parentOwnsReference) return
  const requestId = ++goldenComponentRequestId
  const triggerId = trigger.id
  const ownsRequest = () => {
    const current = state.modalStack.at(-1)
    return requestId === goldenComponentRequestId && current === parent
      && current?.detail?.case?.case_id === caseId
      && current.detail.components.some(component => component.reference_id === referenceId)
  }
  try {
    const reference = await api.reference(referenceId, 0, GOLDEN_COMPONENT_PREVIEW_LIMIT)
    if (ownsRequest()) openLoadedModal(triggerId, {
      id: 'reference', reference, kicker: 'EXACT GOLDEN PLAN COMPONENT', previewLimit: GOLDEN_COMPONENT_PREVIEW_LIMIT,
    })
  } catch (error) {
    if (ownsRequest()) { state = setOperationError(state, 'app:golden-component', error); draw() }
  }
}

const loadGoldenCatalog = async () => {
  try { const goldenCatalog = await api.goldenPlans(); state = { ...state, goldenCatalog }; draw() }
  catch (error) { state = setOperationError(state, 'app:golden-catalog', error); draw() }
}
const loadReviewCenter = async () => {
  const reviewCenter = await api.reviewCenter()
  state = { ...state, reviewCenter }
  draw()
}

const focusInventorySearch = () => {
  evaluationLifecycleController.invalidateLifecycleOpen()
  state = { ...state, view: 'inventory' }
  persistView('inventory')
  draw()
  document.querySelector('#inventory-search')?.focus({ preventScroll: true })
}

const retrieve = async () => {
  const request = { query: state.retrievalQuery, limit: state.retrievalLimit }
  return runOwnedOperation({
    source: 'app:retrieve', getState: () => state, commit: next => { state = next; draw() },
    load: () => api.retrieve(request), apply: (current, retrieval) => ({ ...current, retrieval }),
  })
}

const dismissModal = () => {
  if (!state.modalStack.length) return
  goldenPlanRequestId += 1
  goldenComponentRequestId += 1
  const closing = state.modalStack.at(-1)
  state = closeTopModal(state)
  const selectedRowId = state.view === 'inventory' && state.inventory.selectedArtifactId ? `artifact-${state.inventory.selectedArtifactId.replaceAll(':', '-')}` : null
  const restoreId = !state.modalStack.length && selectedRowId ? selectedRowId : closing.triggerId
  draw()
  deactivateModal()
  if (restoreId && restoreId !== closing.triggerId) globalThis.requestAnimationFrame(() => document.getElementById(restoreId)?.focus({ preventScroll: true }))
}

node.addEventListener('click', event => {
  const button = event.target.closest('[data-action]')
  if (!button) return
  const action = button.dataset.action
  if (action === 'nav') { goldenPlanRequestId += 1; goldenComponentRequestId += 1; evaluationLifecycleController.invalidateLifecycleOpen(); state.view = button.dataset.view; persistView(state.view); draw(); return }
  if (action === 'theme') return toggleTheme()
  if (action === 'close-banner') return transition({ message: '' })
  if (action === 'focus-search') return focusInventorySearch()
  if (action === 'help') return supportModalController.showHelp(button)
  if (action === 'close-modal') return dismissModal()
  if (action === 'close-review-action') return reviewCenterController.closeDialog()
  if (action === 'confirm-review-action') return reviewCenterController.confirmAction()
  if (action === 'review-center-tab') return reviewCenterController.selectTab(button.dataset.tab)
  if (action === 'review-center-action') {
    if (button.dataset.reviewAction === 'open') return reviewCenterController.openArtifact(button, button.dataset.id)
    return reviewCenterController.openActionDialog(button, button.dataset.id, button.dataset.reviewAction)
  }
  if (action === 'open-artifact') return artifactController.open(button, button.dataset.id)
  if (action === 'open-reference') return supportModalController.showReference(button, button.dataset.id)
  if (action === 'open-golden-plan') return openGoldenPlan(button, button.dataset.caseId)
  if (action === 'open-golden-component') return openGoldenComponent(button)
  if (action === 'evaluation-case') return evaluationLifecycleController.showCase(button, button.dataset.id)
  if (action === 'evaluation-draft-lifecycle') return evaluationLifecycleController.showSavedDraft(button, button.dataset.draftId)
  if (action === 'open-evaluation-draft') return evaluationLifecycleController.showDraft(button, button.dataset.caseId)
  if (action === 'revise-evaluation-draft') return evaluationLifecycleController.reviseDraft(button)
  if (action === 'save-evaluation-draft') return evaluationLifecycleController.saveDraft()
  if (action === 'replay-evaluation') return evaluationLifecycleController.replay(button)
  if (action === 'propose-evaluation-draft') return evaluationLifecycleController.promote(button)
  if (action === 'decide-evaluation-promotion') return evaluationLifecycleController.decide(button)
  if (action === 'copy-evaluation-apply-command') return evaluationLifecycleController.copyApplyCommand(button)
  if (action === 'open-retrieval-feedback') return supportModalController.showRetrievalFeedback(button, button.dataset.id)
  if (action === 'submit-retrieval-feedback') return supportModalController.submitRetrievalFeedback()
  if (action === 'submit-artifact-feedback') return artifactController.submitFeedback()
  if (action === 'artifact-tab') return artifactController.selectTab(button.dataset.tab)
  if (action === 'show-change-request') return artifactController.showChangeRequest()
  if (action === 'cancel-change-request') return artifactController.cancelChangeRequest()
  if (action === 'submit-change-request') return artifactController.submitChangeRequest()
  if (action === 'artifact-review') return artifactController.submitReview(button.dataset.reviewAction)
  if (action === 'release-filter') return transition({ releaseFilter: button.dataset.filter })
  if (action === 'reset-release-filter') return transition({ releaseSearch: '', releaseFilter: 'all' })
  if (action === 'page') { state.page = state.release.pages.find(page => page.page_id === button.dataset.id); state.preview = null; draw(); return }
  if (action === 'artifact') return protect('app:legacy-preview', async () => artifactController.selectPreview(button.dataset.id))
  if (action === 'review-bundle') return transition({ selectedBundle: state.bundles.find(bundle => bundle.bundle_id === button.dataset.id), reviewReason: '', glossaryPreview: null })
  if (action === 'bundle-approve') return governanceController.decideBundle('approve')
  if (action === 'bundle-reject') return governanceController.decideBundle('reject')
  if (action === 'bundle-feedback') return governanceController.decideBundle('feedback')
  if (action === 'glossary-update') return governanceController.chooseGlossaryAction('update', button.dataset.abbreviation)
  if (action === 'glossary-archive') return governanceController.chooseGlossaryAction('archive', button.dataset.abbreviation)
  if (action === 'glossary-preview') return governanceController.previewGlossary()
  if (action === 'glossary-save') return governanceController.saveGlossary()
  if (action === 'eval-run') return jobsController.selectEvaluationRun(button.dataset.id)
  if (action === 'sync-run') return jobsController.selectSyncRun(button.dataset.id)
  if (action === 'scan-sync') return jobsController.scanSync()
  if (action === 'sync-item') {
    const item = state.selectedSync?.items?.find(candidate => candidate.item_id === button.dataset.id)
    if (!item) return
    state = openModal(state, { id: 'sync-item', item, run: state.selectedSync, triggerId: button.id, scrollY: globalThis.scrollY })
    draw(); activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger: button, scrollY: globalThis.scrollY }); return
  }
  if (action === 'hierarchy-label-mode') return transition({ hierarchyLabelMode: button.dataset.mode })
  if (action === 'eval-case') return jobsController.selectEvaluationCase(button.dataset.id)
  if (action === 'eval-artifact') return jobsController.selectEvaluationArtifact(button.dataset.kind)
  if (action === 'refresh-evaluation') return jobsController.refreshEvaluation()
  if (action === 'run-evaluation') return jobsController.startEvaluation(button.dataset.suite ?? 'retrieval-all')
  if (action === 'open-usage') { evaluationLifecycleController.invalidateLifecycleOpen(); return transition({ view: 'usage' }) }
  if (action === 'open-reviews') { evaluationLifecycleController.invalidateLifecycleOpen(); return transition({ view: 'reviews' }) }
  if (action === 'sync') return jobsController.startSync()
  if (action === 'resume-sync') return jobsController.resumeSync()
  if (action === 'retry-sync') return jobsController.retrySync()
  if (action === 'retry-diagnostics') return jobsController.retryOptionalDiagnostics()
  if (action === 'feedback') return artifactController.submitPreviewFeedback(document.querySelector('#feedback-note')?.value ?? '')
})

node.addEventListener('submit', event => {
  if (!event.target.matches('[data-action="retrieve"]')) return
  event.preventDefault()
  retrieve()
})

node.addEventListener('input', event => {
  const inputId = event.target.id
  const focus = { id: inputId, selectionStart: event.target.selectionStart, selectionEnd: event.target.selectionEnd }
  if (inputId === 'artifact-search') state = { ...state, artifactSearch: event.target.value }
  else if (inputId === 'inventory-search') state = { ...state, inventory: { ...state.inventory, query: event.target.value } }
  else if (inputId === 'change-request-reason') {
    artifactController.updateChangeRequest(event.target.value); restoreInput(focus); return
  }
  else if (inputId.startsWith('eval-draft-')) {
    const key = inputId.slice('eval-draft-'.length)
    const canSave = evaluationLifecycleController.updateDraft(key, event.target.value)
    document.querySelector('[data-action="save-evaluation-draft"]')?.toggleAttribute('disabled', !canSave)
    event.target.setAttribute('aria-invalid', 'false')
    return
  }
  else if (inputId === 'retrieval-feedback-note') {
    supportModalController.updateRetrievalFeedback(event.target.value); restoreInput(focus); return
  }
  else if (inputId === 'evaluation-promotion-reason') {
    evaluationLifecycleController.updateReviewReason(event.target.value); restoreInput(focus); return
  }
  else if (inputId === 'artifact-feedback-note') {
    artifactController.updateFeedback(event.target.value); restoreInput(focus); return
  }
  else if (inputId === 'review-action-comment') {
    reviewCenterController.updateComment(event.target.value); restoreInput(focus); return
  }
  else if (inputId === 'feedback-note') {
    artifactController.updatePreviewFeedback(event.target.value); restoreInput(focus); return
  }
  else if (inputId === 'retrieval-query') { state = { ...state, retrievalQuery: event.target.value }; return }
  else if (inputId === 'activity-query') state = { ...state, activityQuery: event.target.value }
  else if (inputId === 'release-search') state = { ...state, releaseSearch: event.target.value }
  else if (inputId === 'evaluation-suite') state = { ...state, evaluationSuite: event.target.value }
  else if (inputId === 'review-reason') { state = { ...state, reviewReason: event.target.value }; return }
  else if (inputId.startsWith('journey-')) {
    const key = { 'journey-type-filter': 'type', 'journey-run-filter': 'run', 'journey-artifact-filter': 'artifact' }[inputId]
    state = { ...state, journeyFilters: { ...state.journeyFilters, [key]: event.target.value } }
  }
  else return
  draw()
  restoreInput(focus)
})

node.addEventListener('change', event => {
  const fields = { 'inventory-status': 'status', 'inventory-type': 'type', 'inventory-sort': 'sort' }
  if (fields[event.target.id]) state = { ...state, inventory: { ...state.inventory, [fields[event.target.id]]: event.target.value } }
  else if (event.target.id === 'review-center-status') return reviewCenterController.updateFilters({ status: event.target.value })
  else if (event.target.id === 'review-center-kind') return reviewCenterController.updateFilters({ kind: event.target.value })
  else if (event.target.id === 'review-center-current') return reviewCenterController.updateFilters({ current: event.target.value })
  else if (event.target.id === 'include-system') state = { ...state, inventory: { ...state.inventory, includeSystem: event.target.checked } }
  else if (event.target.id === 'eval-draft-suite') {
    evaluationLifecycleController.updateDraft('suite', event.target.value)
    return
  }
  else if (event.target.id === 'retrieval-limit') state = { ...state, retrievalLimit: Number(event.target.value) }
  else if (event.target.id === 'activity-type') state = { ...state, activityType: event.target.value }
  else return
  draw()
})

document.addEventListener('keydown', event => {
  if (event.target.matches('[data-action="artifact-tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault()
    const tabs = [...document.querySelectorAll('[data-action="artifact-tab"]')]
    const current = tabs.indexOf(event.target)
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    tabs[index]?.click()
    return
  }
  if (event.target.matches('[data-action="review-center-tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault()
    const tabs = [...document.querySelectorAll('[data-action="review-center-tab"]')]
    const current = tabs.indexOf(event.target)
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    tabs[index]?.click()
    tabs[index]?.focus()
    return
  }
  if (event.key === 'Escape' && state.modalStack.length) {
    event.preventDefault()
    if (state.modalStack.at(-1)?.id === 'review-action') reviewCenterController.closeDialog()
    else dismissModal()
    return
  }
  if (isInventorySearchShortcut(event) && !state.modalStack.length) { event.preventDefault(); focusInventorySearch() }
})

Promise.allSettled([jobsController.load(), loadGoldenCatalog(), loadReviewCenter()])
  .then(results => {
    const failed = results.find(result => result.status === 'rejected')
    if (failed) throw failed.reason
    startupPending = false
    draw()
  })
  .catch(error => { startupPending = false; node.innerHTML = `<p class="error">Dashboard failed to load: ${error.message}</p>` })
