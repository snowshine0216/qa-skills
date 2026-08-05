import { api } from './api.js'
import { activateModal, deactivateModal } from './focusManager.js'
import { render } from './render.js'
import { applyTheme, nextTheme, readThemePreference, writeThemePreference } from './theme.js'
import { artifactModal, closeTopModal, createInitialState, deriveViewState, isInventorySearchShortcut, openModal } from './viewState.js'

const node = document.querySelector('#app')
let state = createInitialState(readThemePreference(globalThis))
state.view = sessionStorage.getItem('knowledge-ops-view') ?? state.view
let syncTimer, evaluationTimer

const draw = () => { state = deriveViewState(state); node.innerHTML = render(state) }
const transition = patch => { state = { ...state, ...patch }; draw() }
const restoreInput = ({ id, selectionStart, selectionEnd }) => {
  const input = document.querySelector(`#${id}`)
  input?.focus({ preventScroll: true })
  if (input?.setSelectionRange && Number.isInteger(selectionStart)) input.setSelectionRange(selectionStart, selectionEnd)
}
const replaceSyncRun = run => { state.syncRuns = [run, ...state.syncRuns.filter(item => item.run_id !== run.run_id)] }
const toggleTheme = () => {
  const theme = nextTheme(state.theme)
  applyTheme(document.documentElement, theme)
  writeThemePreference(globalThis, theme)
  transition({ theme })
}
const protect = async operation => {
  try { state.error = ''; await operation() } catch (error) { state.error = error.message } finally { draw() }
}

const load = async () => {
  const [summary, releases, artifacts, evalInventory, evaluationJobs, evaluationCatalog, feedback, syncRuns, bundles, glossary, journey, syncScan] = await Promise.all([
    api.summary(), api.releases(), api.artifacts(), api.evalRuns(), api.evaluationJobs(), api.evaluationSuites(), api.feedback(), api.syncRuns(),
    api.reviewBundles(), api.glossary(), api.journey(), api.syncScan(),
  ])
  const defaultEvalRun = evalInventory.runs.find(run => run.suite === 'all') ?? evalInventory.runs[0]
  Object.assign(state, {
    summary,
    release: releases.releases[0],
    artifacts: artifacts.artifacts,
    evalRuns: evalInventory.runs,
    evalState: evalInventory.state,
    evalDiagnostics: evalInventory.diagnostics,
    evaluationJobs: evaluationJobs.jobs,
    evaluationCatalog,
    evaluationJob: evaluationJobs.jobs.find(job => ['queued', 'running'].includes(job.status)) ?? evaluationJobs.jobs[0] ?? null,
    retrievalRun: defaultEvalRun?.run_id ?? '',
    feedback: feedback.events,
    bundles: bundles.bundles,
    selectedBundle: bundles.bundles[0] ?? null,
    glossary,
    glossaryDraft: { action: 'insert', abbreviation: '', expansion: '', reason: '', expected_digest: glossary.digest },
    journey: journey.events,
    syncScan,
  })
  state.page = state.release.pages[0]
  state.syncRuns = syncRuns.runs
  state.sync = syncRuns.runs.find(run => ['queued', 'running'].includes(run.status)) ?? syncRuns.runs[0] ?? null
  state.selectedSync = syncRuns.runs[0] ?? null
  draw()
  if (state.sync && ['queued', 'running'].includes(state.sync.status)) pollSync()
  if (state.evaluationJob && ['queued', 'running'].includes(state.evaluationJob.status)) pollEvaluation()
}

const pollSync = () => {
  clearTimeout(syncTimer)
  if (!state.sync || !['queued', 'running'].includes(state.sync.status)) return
  syncTimer = setTimeout(() => protect(async () => {
    state.sync = await api.syncRun(state.sync.run_id)
    if (['queued', 'running'].includes(state.sync.status)) pollSync()
    else {
      state.syncRuns = (await api.syncRuns()).runs
      state.selectedSync = state.syncRuns.find(run => run.run_id === state.sync.run_id) ?? state.sync
      state.message = `Sync ${state.sync.status}; release-gate blockers remain a separate decision.`
      state.summary = await api.summary()
    }
  }), 100)
}

const refreshEvaluationResults = async () => {
  const inventory = await api.evalRuns()
  state.evalRuns = inventory.runs
  state.evalState = inventory.state
  state.evalDiagnostics = inventory.diagnostics
  state.retrievalRun = inventory.runs.find(run => run.suite === 'all')?.run_id ?? inventory.runs[0]?.run_id ?? ''
}
const replaceEvaluationJob = job => { state.evaluationJobs = [job, ...state.evaluationJobs.filter(item => item.run_id !== job.run_id)] }
const pollEvaluation = () => {
  clearTimeout(evaluationTimer)
  if (!state.evaluationJob || !['queued', 'running'].includes(state.evaluationJob.status)) return
  evaluationTimer = setTimeout(() => protect(async () => {
    state.evaluationJob = await api.evaluationJob(state.evaluationJob.run_id)
    replaceEvaluationJob(state.evaluationJob)
    if (state.evaluationJob.status === 'completed') await refreshEvaluationResults()
    if (['queued', 'running'].includes(state.evaluationJob.status)) pollEvaluation()
  }), 100)
}

const selectArtifact = id => protect(async () => { state.preview = await api.preview(id); state.hierarchyLabelMode = 'expanded'; state.message = '' })
const selectRun = id => protect(async () => { state.evalRun = await api.evalRun(id); state.evalCase = null; state.evalArtifact = null; state.view = 'evaluation' })
const decisionInput = decision => ({
  decision, reviewer: 'local-operator', reason: state.reviewReason,
  expected_digest: state.selectedBundle.bundle_digest,
})
const decideBundle = decision => protect(async () => {
  const saved = await api.decideBundle(state.selectedBundle.bundle_id, decisionInput(decision))
  state.selectedBundle = saved.bundle
  state.bundles = state.bundles.map(bundle => bundle.bundle_id === saved.bundle.bundle_id ? saved.bundle : bundle)
  state.journey = (await api.journey()).events
  const label = { approve: 'Approval', reject: 'Bundle rejected', feedback: 'Bundle feedback' }[decision]
  state.message = `${label} recorded; bundle is not applied.`
})
const glossaryDraft = () => ({
  action: document.querySelector('#glossary-action').value,
  abbreviation: document.querySelector('#glossary-abbreviation').value,
  expansion: document.querySelector('#glossary-expansion').value,
  reason: document.querySelector('#glossary-reason').value,
  reviewer: 'local-operator', expected_digest: state.glossary.digest,
})
const chooseGlossaryAction = (action, abbreviation) => {
  const entry = state.glossary.entries.find(item => item.abbreviation === abbreviation)
  transition({ glossaryDraft: { action, abbreviation, expansion: entry?.expansion ?? '', reason: '', expected_digest: state.glossary.digest }, glossaryPreview: null })
}

const focusInventorySearch = () => {
  state = { ...state, view: 'inventory' }
  sessionStorage.setItem('knowledge-ops-view', 'inventory')
  draw()
  document.querySelector('#inventory-search')?.focus({ preventScroll: true })
}

const showHelp = trigger => {
  state = openModal(state, { id: 'help', triggerId: trigger.id, scrollY: globalThis.scrollY })
  draw()
  const dialog = document.querySelector('[role="dialog"]')
  activateModal({ dialog, initialFocus: '#modal-close', trigger, scrollY: globalThis.scrollY })
}

const showArtifact = async (trigger, id) => {
  try {
    state.error = ''
    const artifact = await api.preview(id)
    const modal = artifactModal({ artifact, feedbackRequestId: globalThis.crypto.randomUUID(), triggerId: trigger.id, scrollY: globalThis.scrollY })
    state = openModal({ ...state, inventory: { ...state.inventory, selectedArtifactId: id } }, modal)
    draw()
    activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger, scrollY: globalThis.scrollY })
  } catch (error) { state.error = error.message; draw() }
}

const showReference = async (trigger, id) => {
  try {
    state.error = ''
    const reference = await api.reference(id)
    state = openModal(state, { id: 'reference', reference, triggerId: trigger.id, scrollY: globalThis.scrollY })
    draw()
    activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger, scrollY: globalThis.scrollY })
  } catch (error) { state.error = error.message; draw() }
}

const showEvaluationCase = async (trigger, id) => {
  try {
    state.error = ''
    const dossier = await api.evaluationCase(id)
    state = openModal(state, { id: 'evaluation-case', dossier, triggerId: trigger.id, scrollY: globalThis.scrollY })
    draw()
    activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger, scrollY: globalThis.scrollY })
  } catch (error) { state.error = error.message; draw() }
}

const draftFrom = item => ({
  case_id: item?.case_id ?? '', suite: item?.suite ?? 'phase45', query: item?.query ?? '', dataset: item?.dataset ?? '',
  expected_result: item?.expected_result ?? '', required_positives: (item?.required_positives ?? []).join(', '),
  hard_negatives: (item?.hard_negatives ?? []).join(', '), gates: JSON.stringify(item?.gates ?? { recall: 1 }, null, 2),
})

const showEvaluationDraft = (trigger, caseId) => {
  const source = state.evaluationCatalog.cases.find(item => item.case_id === caseId)
  state = openModal(state, { id: 'evaluation-draft', draft: draftFrom(source), editing: Boolean(source), triggerId: trigger.id || 'add-evaluation-case', scrollY: globalThis.scrollY })
  draw()
  activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#eval-draft-case_id', trigger, scrollY: globalThis.scrollY })
}

const saveEvaluationDraft = async () => {
  const modal = state.modalStack.at(-1)
  const required = ['case_id', 'query', 'dataset', 'expected_result']
  const missing = required.find(key => !modal.draft[key]?.trim())
  if (missing) { patchTopModal({ error: `${missing.replaceAll('_', ' ')} is required.`, errorField: missing }); document.querySelector(`#eval-draft-${missing}`)?.focus(); return }
  let gates
  try { gates = JSON.parse(modal.draft.gates) } catch { patchTopModal({ error: 'Objective gates must be valid JSON.', errorField: 'gates' }); document.querySelector('#eval-draft-gates')?.focus(); return }
  try {
    const split = value => value.split(',').map(item => item.trim()).filter(Boolean)
    const saved = await api.saveEvaluationDraft({ ...modal.draft, required_positives: split(modal.draft.required_positives), hard_negatives: split(modal.draft.hard_negatives), gates })
    patchTopModal({ saved, error: '', errorField: '' })
    document.querySelector('#modal-close')?.focus()
  } catch (error) { patchTopModal({ error: error.message, errorField: '' }) }
}

const retrieve = async () => protect(async () => { state.retrieval = await api.retrieve({ query: state.retrievalQuery, limit: state.retrievalLimit }) })

const showRetrievalFeedback = (trigger, id) => {
  const result = state.retrieval?.results.find(item => item.artifact_id === id)
  if (!result) return
  state = openModal(state, { id: 'retrieval-feedback', result, query: state.retrieval.query, note: '', error: '', triggerId: trigger.id, scrollY: globalThis.scrollY })
  draw()
  activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#retrieval-feedback-note', trigger, scrollY: globalThis.scrollY })
}

const submitRetrievalFeedback = async () => {
  const modal = state.modalStack.at(-1)
  if (!modal.note?.trim()) { patchTopModal({ error: 'Feedback is required.' }); document.querySelector('#retrieval-feedback-note')?.focus(); return }
  try {
    const saved = await api.retrievalFeedback({ query: modal.query, result_id: modal.result.artifact_id, result_digest: modal.result.digest, reviewer: 'local-operator', note: modal.note })
    state.journey = (await api.journey()).events
    patchTopModal({ saved, error: '' })
    document.querySelector('#modal-close')?.focus()
  } catch (error) { patchTopModal({ error: error.message }) }
}

const submitArtifactFeedback = async () => {
  const modal = state.modalStack.at(-1)
  if (!modal.feedbackNote?.trim()) { patchTopModal({ feedbackError: 'Feedback is required.' }); document.querySelector('#artifact-feedback-note')?.focus(); return }
  try {
    const saved = await api.artifactFeedback({
      request_id: modal.feedbackRequestId,
      artifact_id: modal.artifact.artifact_id,
      artifact_digest: modal.artifact.digest,
      reviewer: 'local-operator',
      note: modal.feedbackNote,
    })
    state.feedback = [...state.feedback.filter(event => event.event_id !== saved.event.event_id), saved.event]
    state.journey = (await api.journey()).events
    state.message = `Feedback recorded; ${modal.artifact.status} status is unchanged.`
    patchTopModal({ feedbackSaved: saved, feedbackError: '' })
    document.querySelector('#modal-close')?.focus()
  } catch (error) { patchTopModal({ feedbackError: error.message }); document.querySelector('#artifact-feedback-note')?.focus() }
}

const patchTopModal = patch => { const top = state.modalStack.at(-1); state = { ...state, modalStack: [...state.modalStack.slice(0, -1), { ...top, ...patch }] }; draw() }

const applyReviewResult = async (result, focusSelector) => {
  const top = state.modalStack.at(-1)
  const status = result.review.status
  const artifact = { ...top.artifact, status, review: result.review }
  state = {
    ...state,
    artifacts: state.artifacts.map(item => item.artifact_id === artifact.artifact_id ? { ...item, status } : item),
    journey: (await api.journey()).events,
    modalStack: [...state.modalStack.slice(0, -1), { ...top, artifact, reviewMode: null, reviewReason: '', reviewError: '' }],
    message: result.event.summary,
  }
  draw()
  if (focusSelector) document.querySelector(focusSelector)?.focus()
}

const submitArtifactReview = async (action, reason = '') => {
  try {
    state.error = ''
    const artifact = state.modalStack.at(-1).artifact
    const result = await api.reviewArtifact(artifact.artifact_id, { action, reviewer: 'local-operator', reason, expected_digest: artifact.digest })
    await applyReviewResult(result, action === 'request-changes' ? '#retract-change-request' : '#modal-close')
  } catch (error) { state.error = error.message; draw() }
}

const dismissModal = () => {
  if (!state.modalStack.length) return
  const closing = state.modalStack.at(-1)
  state = closeTopModal(state)
  const selectedRowId = state.view === 'inventory' && state.inventory.selectedArtifactId ? `artifact-${state.inventory.selectedArtifactId.replaceAll(':', '-')}` : null
  const restoreId = !state.modalStack.length && selectedRowId ? selectedRowId : closing.triggerId
  draw()
  deactivateModal()
  if (restoreId) globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(() => document.getElementById(restoreId)?.focus({ preventScroll: true })))
}

node.addEventListener('click', event => {
  const button = event.target.closest('[data-action]')
  if (!button) return
  const action = button.dataset.action
  if (action === 'nav') { state.view = button.dataset.view; sessionStorage.setItem('knowledge-ops-view', state.view); draw(); return }
  if (action === 'theme') return toggleTheme()
  if (action === 'focus-search') return focusInventorySearch()
  if (action === 'help') return showHelp(button)
  if (action === 'close-modal') return dismissModal()
  if (action === 'open-artifact') return showArtifact(button, button.dataset.id)
  if (action === 'open-reference') return showReference(button, button.dataset.id)
  if (action === 'evaluation-case') return showEvaluationCase(button, button.dataset.id)
  if (action === 'open-evaluation-draft') return showEvaluationDraft(button, button.dataset.caseId)
  if (action === 'save-evaluation-draft') return saveEvaluationDraft()
  if (action === 'open-retrieval-feedback') return showRetrievalFeedback(button, button.dataset.id)
  if (action === 'submit-retrieval-feedback') return submitRetrievalFeedback()
  if (action === 'submit-artifact-feedback') return submitArtifactFeedback()
  if (action === 'artifact-tab') {
    const top = state.modalStack.at(-1)
    state = { ...state, modalStack: [...state.modalStack.slice(0, -1), { ...top, tab: button.dataset.tab }] }
    draw(); document.querySelector(`[data-action="artifact-tab"][data-tab="${button.dataset.tab}"]`)?.focus(); return
  }
  if (action === 'show-change-request') { patchTopModal({ reviewMode: 'request', reviewReason: '', reviewError: '' }); document.querySelector('#change-request-reason')?.focus(); return }
  if (action === 'cancel-change-request') return patchTopModal({ reviewMode: null, reviewReason: '', reviewError: '' })
  if (action === 'submit-change-request') {
    const top = state.modalStack.at(-1)
    if (!(top.reviewReason ?? '').trim()) { patchTopModal({ reviewError: 'A change request is required.' }); document.querySelector('#change-request-reason')?.focus(); return }
    return submitArtifactReview('request-changes', top.reviewReason)
  }
  if (action === 'artifact-review') return submitArtifactReview(button.dataset.reviewAction)
  if (action === 'release-filter') return transition({ releaseFilter: button.dataset.filter })
  if (action === 'reset-release-filter') return transition({ releaseSearch: '', releaseFilter: 'all' })
  if (action === 'page') { state.page = state.release.pages.find(page => page.page_id === button.dataset.id); state.preview = null; draw(); return }
  if (action === 'artifact') return selectArtifact(button.dataset.id)
  if (action === 'review-bundle') return transition({ selectedBundle: state.bundles.find(bundle => bundle.bundle_id === button.dataset.id), reviewReason: '', glossaryPreview: null })
  if (action === 'review-component') { state.view = 'artifacts'; return selectArtifact(button.dataset.id) }
  if (action === 'bundle-approve') return decideBundle('approve')
  if (action === 'bundle-reject') return decideBundle('reject')
  if (action === 'bundle-feedback') return decideBundle('feedback')
  if (action === 'glossary-update') return chooseGlossaryAction('update', button.dataset.abbreviation)
  if (action === 'glossary-archive') return chooseGlossaryAction('archive', button.dataset.abbreviation)
  if (action === 'glossary-preview') return protect(async () => {
    state.glossaryDraft = glossaryDraft()
    state.glossaryPreview = await api.previewGlossary(state.glossaryDraft)
    state.message = 'Glossary change previewed; canonical knowledge is unchanged.'
  })
  if (action === 'glossary-save') return protect(async () => {
    state.glossary = await api.mutateGlossary(state.glossaryDraft)
    state.glossaryDraft = { action: 'insert', abbreviation: '', expansion: '', reason: '', expected_digest: state.glossary.digest }
    state.glossaryPreview = null
    state.journey = (await api.journey()).events
    state.bundles = (await api.reviewBundles()).bundles
    state.selectedBundle = state.bundles.find(bundle => bundle.bundle_id === state.selectedBundle?.bundle_id) ?? state.selectedBundle
    state.message = 'Glossary snapshot saved as pending-apply; canonical knowledge is unchanged.'
  })
  if (action === 'eval-run') return selectRun(button.dataset.id)
  if (action === 'sync-run') return protect(async () => { state.selectedSync = await api.syncRun(button.dataset.id) })
  if (action === 'scan-sync') return protect(async () => { state.syncScan = await api.syncScan(); state.message = `Scanned ${state.syncScan.configured_count} configured sources without writing knowledge.` })
  if (action === 'sync-item') {
    const item = state.selectedSync?.items?.find(candidate => candidate.item_id === button.dataset.id)
    if (!item) return
    state = openModal(state, { id: 'sync-item', item, run: state.selectedSync, triggerId: button.id, scrollY: globalThis.scrollY })
    draw(); activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger: button, scrollY: globalThis.scrollY }); return
  }
  if (action === 'hierarchy-label-mode') return transition({ hierarchyLabelMode: button.dataset.mode })
  if (action === 'eval-case') return protect(async () => { state.evalCase = await api.evalCase(state.evalRun.run_id, button.dataset.id); state.evalArtifact = null })
  if (action === 'eval-artifact') return protect(async () => { state.evalArtifact = await api.evalArtifact(state.evalRun.run_id, button.dataset.kind); state.evalCase = null })
  if (action === 'refresh-evaluation') return protect(async () => {
    await refreshEvaluationResults()
    state.evalRun = null
    state.evalCase = null
    state.evalArtifact = null
    state.retrieval = null
    state.summary = await api.summary()
    state.message = state.evalRuns.length ? `Loaded ${state.evalRuns.length} evaluation runs.` : 'Evaluation has not been run yet.'
  })
  if (action === 'run-evaluation') return protect(async () => {
    state.evaluationSuite = button.dataset.suite ?? 'all'
    state.evaluationJob = await api.startEvaluation(state.evaluationSuite)
    replaceEvaluationJob(state.evaluationJob)
    state.message = `Offline ${state.evaluationSuite} evaluation queued.`
    pollEvaluation()
  })
  if (action === 'open-usage') return transition({ view: 'usage' })
  if (action === 'open-reviews') return transition({ view: 'reviews' })
  if (action === 'sync') return protect(async () => {
    state.sync = await api.startSync()
    replaceSyncRun(state.sync)
    state.selectedSync = state.sync
    state.message = ''
    pollSync()
  })
  if (action === 'resume-sync') return protect(async () => { state.sync = await api.resumeSync((state.selectedSync ?? state.sync).run_id); replaceSyncRun(state.sync); pollSync() })
  if (action === 'retry-sync') return protect(async () => { state.sync = await api.retrySync((state.selectedSync ?? state.sync).run_id); replaceSyncRun(state.sync); pollSync() })
  if (action === 'feedback') return protect(async () => {
    const note = document.querySelector('#feedback-note')?.value ?? ''
    const saved = await api.artifactFeedback({ request_id: globalThis.crypto.randomUUID(), artifact_id: state.preview.artifact_id, artifact_digest: state.preview.digest, reviewer: 'local-operator', note })
    state.feedback = [...state.feedback, saved.event]; state.message = `Feedback queued for ${state.preview.digest}; apply-feedback remains required.`
  })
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
    const top = state.modalStack.at(-1)
    state = { ...state, modalStack: [...state.modalStack.slice(0, -1), { ...top, reviewReason: event.target.value, reviewError: '' }] }
    draw(); restoreInput(focus); return
  }
  else if (inputId.startsWith('eval-draft-')) {
    const top = state.modalStack.at(-1)
    const key = inputId.slice('eval-draft-'.length)
    state = { ...state, modalStack: [...state.modalStack.slice(0, -1), { ...top, draft: { ...top.draft, [key]: event.target.value }, error: '', errorField: '' }] }
    draw(); restoreInput(focus); return
  }
  else if (inputId === 'retrieval-feedback-note') {
    const top = state.modalStack.at(-1)
    state = { ...state, modalStack: [...state.modalStack.slice(0, -1), { ...top, note: event.target.value, error: '' }] }
    draw(); restoreInput(focus); return
  }
  else if (inputId === 'artifact-feedback-note') {
    const top = state.modalStack.at(-1)
    state = { ...state, modalStack: [...state.modalStack.slice(0, -1), { ...top, feedbackNote: event.target.value, feedbackError: '' }] }
    draw(); restoreInput(focus); return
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
  else if (event.target.id === 'include-system') state = { ...state, inventory: { ...state.inventory, includeSystem: event.target.checked } }
  else if (event.target.id === 'eval-draft-suite') {
    const top = state.modalStack.at(-1)
    state = { ...state, modalStack: [...state.modalStack.slice(0, -1), { ...top, draft: { ...top.draft, suite: event.target.value } }] }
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
  if (event.key === 'Escape' && state.modalStack.length) { event.preventDefault(); dismissModal(); return }
  if (isInventorySearchShortcut(event) && !state.modalStack.length) { event.preventDefault(); focusInventorySearch() }
})

load().catch(error => { node.innerHTML = `<p class="error">Dashboard failed to load: ${error.message}</p>` })
