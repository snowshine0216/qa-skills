import { api } from './api.js'
import { createArtifactModalController } from './artifactModalController.js'
import { createDashboardJobsController } from './dashboardJobsController.js'
import { activateModal, deactivateModal } from './focusManager.js'
import { createGovernanceController } from './governanceController.js'
import { createEvaluationLifecycleController } from './evaluationLifecycleController.js'
import { createReviewCenterFeature, loadReviewCenter } from './reviewCenterBindings.js'
import { render } from './render.js'
import { createSupportModalController } from './supportModalController.js'
import { applyTheme, nextTheme, readThemePreference, writeThemePreference } from './theme.js'
import { closeTopModal, createInitialState, deriveViewState, isInventorySearchShortcut, openModal, routeFromHash } from './viewState.js'
import { clearOperationError, runOwnedOperation, setOperationError } from './operationState.js'
import { wireDashboardEvents } from './dashboardEventWiring.js'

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
  reviewCenterController.invalidatePreview()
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
const reviewCenterFeature = createReviewCenterFeature({
  api, getState: () => state, setState: next => { state = next }, draw, activateModal, deactivateModal,
  document, randomUUID: () => globalThis.crypto.randomUUID(), openArtifact: artifactController.open,
})
const { controller: reviewCenterController, bindings: reviewCenterBindings } = reviewCenterFeature
const supportModalController = createSupportModalController({
  api, getState: () => state, setState: next => { state = next }, draw, activateModal, randomUUID: () => globalThis.crypto.randomUUID(), document, window: globalThis,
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
  if (state.modalStack.at(-1)?.id === 'artifact' && state.modalStack.at(-1).inlineReview?.attempt) return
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

const handleReviewCenterClick = event => {
  const button = event.target.closest('[data-action]')
  if (!button) return
  if (button.dataset.action === 'close-banner') transition({ message: '' })
  else if (button.dataset.action === 'close-error-banner') transition({ error: '', errorSource: '' })
  else reviewCenterBindings.click(button)
}
const handleReviewCenterInput = event => {
  if (!reviewCenterBindings.input(event)) return
  restoreInput({ id: event.target.id, selectionStart: event.target.selectionStart, selectionEnd: event.target.selectionEnd })
}
const handleReviewCenterChange = event => { reviewCenterBindings.change(event) }

node.addEventListener('click', handleReviewCenterClick)
node.addEventListener('input', handleReviewCenterInput)
node.addEventListener('change', handleReviewCenterChange)

const navigate = view => {
  goldenPlanRequestId += 1
  goldenComponentRequestId += 1
  evaluationLifecycleController.invalidateLifecycleOpen()
  reviewCenterController.invalidatePreview()
  state = { ...state, view }
  persistView(view)
  draw()
}
const handleKeydown = event => {
  if (event.target.matches('[data-action="artifact-tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault(); const tabs = [...document.querySelectorAll('[data-action="artifact-tab"]')]; const current = tabs.indexOf(event.target)
    tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]?.click(); return
  }
  if (reviewCenterBindings.keydown(event)) return
  if (event.key === 'Escape' && state.modalStack.length) {
    event.preventDefault()
    if (state.modalStack.at(-1)?.id === 'review-action') reviewCenterController.closeDialog()
    else dismissModal()
    return
  }
  if (isInventorySearchShortcut(event) && !state.modalStack.length) { event.preventDefault(); focusInventorySearch() }
}
wireDashboardEvents({
  node, document, state: { get: () => state, set: next => { state = next } }, draw, transition, artifact: artifactController, support: supportModalController, evaluation: evaluationLifecycleController, governance: governanceController, jobs: jobsController, openModal, activateModal, scrollY: () => globalThis.scrollY, toggleTheme, focusInventorySearch, dismissModal, openGoldenPlan, openGoldenComponent, protect, retrieve, restoreInput, navigate, openView: view => { evaluationLifecycleController.invalidateLifecycleOpen(); transition({ view }) }, selectPage: id => { state = { ...state, page: state.release.pages.find(page => page.page_id === id), preview: null }; draw() }, selectBundle: id => transition({ selectedBundle: state.bundles.find(bundle => bundle.bundle_id === id), reviewReason: '', glossaryPreview: null }), setJourneyFilter: (id, value) => { const key = { 'journey-type-filter': 'type', 'journey-run-filter': 'run', 'journey-artifact-filter': 'artifact' }[id]; state = { ...state, journeyFilters: { ...state.journeyFilters, [key]: value } } }, handleKeydown,
})

Promise.allSettled([jobsController.load(), loadGoldenCatalog(), loadReviewCenter({ api, getState: () => state, setState: next => { state = next }, draw })])
  .then(results => {
    const failed = results.find(result => result.status === 'rejected')
    if (failed) throw failed.reason
    startupPending = false
    draw()
  })
  .catch(error => { startupPending = false; node.innerHTML = `<p class="error">Dashboard failed to load: ${error.message}</p>` })
