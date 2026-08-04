import { api } from './api.js'
import { render } from './render.js'
import { applyTheme, nextTheme, readThemePreference, writeThemePreference } from './theme.js'
import { deriveViewState } from './viewState.js'

const node = document.querySelector('#app')
let state = { view: 'overview', artifactSearch: '', releaseSearch: '', releaseFilter: 'all', theme: readThemePreference(globalThis), preview: null, hierarchyLabelMode: 'expanded', page: null, evalRun: null, evalCase: null, retrieval: null, retrievalRun: '', retrievalCase: 'P0-document-object', sync: null, syncRuns: [], selectedSync: null, message: '', error: '' }
let syncTimer

const draw = () => { state = deriveViewState(state); node.innerHTML = render(state) }
const transition = patch => { state = { ...state, ...patch }; draw() }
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
  const [summary, releases, artifacts, evalInventory, feedback, syncRuns] = await Promise.all([
    api.summary(), api.releases(), api.artifacts(), api.evalRuns(), api.feedback(), api.syncRuns(),
  ])
  const defaultEvalRun = evalInventory.runs.find(run => run.suite === 'all') ?? evalInventory.runs[0]
  Object.assign(state, {
    summary,
    release: releases.releases[0],
    artifacts: artifacts.artifacts,
    evalRuns: evalInventory.runs,
    evalState: evalInventory.state,
    evalDiagnostics: evalInventory.diagnostics,
    retrievalRun: defaultEvalRun?.run_id ?? '',
    feedback: feedback.events,
  })
  state.page = state.release.pages[0]
  state.syncRuns = syncRuns.runs
  state.sync = syncRuns.runs.find(run => ['queued', 'running'].includes(run.status)) ?? syncRuns.runs[0] ?? null
  state.selectedSync = syncRuns.runs[0] ?? null
  draw()
  if (state.sync && ['queued', 'running'].includes(state.sync.status)) pollSync()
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

const selectArtifact = id => protect(async () => { state.preview = await api.preview(id); state.hierarchyLabelMode = 'expanded'; state.message = '' })
const selectRun = id => protect(async () => { state.evalRun = await api.evalRun(id); state.evalCase = null; state.evalArtifact = null; state.view = 'evaluation' })

node.addEventListener('click', event => {
  const button = event.target.closest('[data-action]')
  if (!button) return
  const action = button.dataset.action
  if (action === 'nav') { state.view = button.dataset.view; draw(); return }
  if (action === 'theme') return toggleTheme()
  if (action === 'release-filter') return transition({ releaseFilter: button.dataset.filter })
  if (action === 'reset-release-filter') return transition({ releaseSearch: '', releaseFilter: 'all' })
  if (action === 'page') { state.page = state.release.pages.find(page => page.page_id === button.dataset.id); state.preview = null; draw(); return }
  if (action === 'artifact') return selectArtifact(button.dataset.id)
  if (action === 'eval-run') return selectRun(button.dataset.id)
  if (action === 'sync-run') return protect(async () => { state.selectedSync = await api.syncRun(button.dataset.id) })
  if (action === 'hierarchy-label-mode') return transition({ hierarchyLabelMode: button.dataset.mode })
  if (action === 'eval-case') return protect(async () => { state.evalCase = await api.evalCase(state.evalRun.run_id, button.dataset.id); state.evalArtifact = null })
  if (action === 'eval-artifact') return protect(async () => { state.evalArtifact = await api.evalArtifact(state.evalRun.run_id, button.dataset.kind); state.evalCase = null })
  if (action === 'refresh-evaluation') return protect(async () => {
    const inventory = await api.evalRuns()
    state.evalRuns = inventory.runs
    state.evalState = inventory.state
    state.evalDiagnostics = inventory.diagnostics
    state.evalRun = null
    state.evalCase = null
    state.evalArtifact = null
    state.retrieval = null
    state.retrievalRun = inventory.runs.find(run => run.suite === 'all')?.run_id ?? inventory.runs[0]?.run_id ?? ''
    state.summary = await api.summary()
    state.message = inventory.runs.length ? `Loaded ${inventory.runs.length} evaluation runs.` : 'Evaluation has not been run yet.'
  })
  if (action === 'open-usage') return transition({ view: 'usage' })
  if (action === 'sync') return protect(async () => {
    state.sync = await api.startSync(state.release)
    replaceSyncRun(state.sync)
    state.selectedSync = state.sync
    state.message = ''
    pollSync()
  })
  if (action === 'resume-sync') return protect(async () => { state.sync = await api.resumeSync(state.sync.run_id); replaceSyncRun(state.sync); pollSync() })
  if (action === 'retry-sync') return protect(async () => { state.sync = await api.retrySync(state.sync.run_id); replaceSyncRun(state.sync); pollSync() })
  if (action === 'approve') return protect(async () => {
    const saved = await api.addFeedback({ action: 'approve', artifact_id: state.preview.artifact_id, artifact_digest: state.preview.digest, reviewer: 'local-operator' })
    state.feedback = [...state.feedback, saved.event]; state.message = `Approval queued for ${state.preview.digest}; nothing was published.`
  })
  if (action === 'feedback') return protect(async () => {
    const note = document.querySelector('#feedback-note')?.value ?? ''
    const saved = await api.addFeedback({ action: 'feedback', artifact_id: state.preview.artifact_id, artifact_digest: state.preview.digest, reviewer: 'local-operator', note })
    state.feedback = [...state.feedback, saved.event]; state.message = `Feedback queued for ${state.preview.digest}; apply-feedback remains required.`
  })
  if (action === 'replay') return protect(async () => {
    state.retrievalRun = document.querySelector('#retrieval-run').value
    state.retrievalCase = document.querySelector('#retrieval-case').value
    state.retrieval = await api.replay({ run_id: state.retrievalRun, case_id: state.retrievalCase })
  })
})

node.addEventListener('input', event => {
  const inputId = event.target.id
  if (inputId === 'artifact-search') state = { ...state, artifactSearch: event.target.value }
  else if (inputId === 'release-search') state = { ...state, releaseSearch: event.target.value }
  else return
  draw()
  document.querySelector(`#${inputId}`)?.focus()
})

load().catch(error => { node.innerHTML = `<p class="error">Dashboard failed to load: ${error.message}</p>` })
