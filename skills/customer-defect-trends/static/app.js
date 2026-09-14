import { listenProjectionRefresh, loadManager } from './api.js'
import { attachManagerEvents } from './manager-events.mjs'
import { applyHistory, attachNavigationEvents } from './navigation/events.mjs'
import { renderNavigation, renderNavigationAlert } from './navigation/render.mjs'
import { selectionOf, transitionView } from './navigation/state.mjs'
import { restoreOriginDrawerFocus } from './origins/focus.mjs'
import { bumpGeneration } from './origins/generations.mjs'
import {
  attachOriginEvents, loadOriginMembers, loadOrigins, loadPinnedCasePreview,
} from './origins/events.mjs'
import { renderOriginDrawer, renderOrigins, renderPinnedCase } from './origins/render.mjs'
import { renderDrawer } from './render-drawer.mjs'
import { renderFeatureDetails } from './render-feature-details.mjs'
import { renderFindings } from './render-findings.mjs'
import { renderHealth } from './render-health.mjs'
import { renderMetrics } from './render-metrics.mjs'
import { renderPrevention } from './render-prevention.mjs'
import { renderRank } from './render-rank.mjs'
import { renderRca } from './render-rca.mjs'
import { renderRelease } from './render-release.mjs'
import { renderShell } from './render-shell.mjs'
import { renderStrip } from './render-strip.mjs'
import { escapeHtml } from './escape.mjs'
import { emptyDrawer, initialState } from './state.mjs'

const app = document.getElementById('app')
let projection = null
let origins = null
let originMembers = null
let sourceObservations = []
let state = initialState()
let releaseStatus = null
let managerLoadGeneration = 0
let generations = { origins: 0, members: 0, case: 0 }

const releaseStatusHtml = (status) => {
  if (!status) return ''
  if (status.kind === 'loading') {
    return `<p class="caption" data-release-load-status aria-live="polite">Loading Feature release ${escapeHtml(status.release)}…</p>`
  }
  return `<p class="caption" data-release-load-error role="alert">${escapeHtml(status.message)}</p>`
}

const findingsHtml = () => `
  <section data-origin-findings data-findings-release="${escapeHtml(state.featureRelease ?? projection?.features?.release ?? '')}">
    ${renderFindings(projection.analytics?.findings, sourceObservations)}
    ${renderPrevention(projection.analytics?.prevention)}
  </section>
`

const viewMain = () => {
  if (state.view === 'changes') {
    return renderMetrics(projection.analytics?.metrics, {
      cohort: projection.features, featureRelease: state.featureRelease,
    }) + renderFeatureDetails(projection.features, state)
  }
  if (state.view === 'origins') {
    return renderOrigins({
      origins, state, releases: projection.features?.releases ?? [],
    }) + findingsHtml()
  }
  if (state.view === 'investigation') return renderPinnedCase(state)
  return [
    renderRank('deliverySurface', 'Delivery surface', projection.rankings.deliverySurface, state),
    renderRank('capability', 'Capability', projection.rankings.capability, state),
    renderRank('customer', 'Customer', projection.rankings.customer, state),
  ].join('') + renderRelease(
    'calendar', 'Calendar-shaped Defect Release', projection.releases.calendar, state,
  ) + renderRca(projection.rca, state.split)
}

const viewDrawer = () => {
  if (state.view === 'origins') return renderDrawer(state.drawer) + renderOriginDrawer(state.originDrawer)
  if (state.view === 'investigation') return ''
  return renderDrawer(state.drawer)
}

const paint = () => {
  if (!projection) return
  app.innerHTML = renderShell({
    strip: renderStrip(projection.strip),
    health: renderHealth(projection.health, projection.decisions),
    split: state.split,
    navigation: renderNavigation(state),
    alert: renderNavigationAlert(state),
    view: state.invalidSelection ? state.view : (state.view ?? 'statistics'),
    main: viewMain(),
    drawer: viewDrawer(),
  })
  app.querySelector('.masthead')?.insertAdjacentHTML('beforeend', releaseStatusHtml(releaseStatus))
  restoreOriginDrawerFocus({
    app, drawerOpen: Boolean(state.originDrawer?.open), activeElement: document.activeElement,
  })
}

const load = async (release = state.featureRelease) => {
  const generation = ++managerLoadGeneration
  try {
    const { body } = await loadManager(release)
    if (generation !== managerLoadGeneration) return { stale: true }
    projection = body
    if (state.featureRelease == null && body.featureRelease) {
      state = { ...state, featureRelease: body.featureRelease }
    }
    paint()
    return { stale: false }
  } catch (error) {
    if (generation !== managerLoadGeneration) return { stale: true }
    throw error
  }
}

const setReleaseStatus = (next) => {
  releaseStatus = next
  paint()
}

const applyDestination = (selection) => {
  const leaving = state.view === 'statistics' && selection.view !== 'statistics'
  const returning = selection.view === 'statistics' && state.view !== 'statistics'
  state = {
    ...state,
    ...selection,
    statisticsDrawer: leaving ? state.drawer : (returning ? null : state.statisticsDrawer),
    drawer: leaving ? emptyDrawer() : (returning ? (state.statisticsDrawer ?? state.drawer) : state.drawer),
  }
}

const mergePatch = (patch) => {
  const next = {
    view: patch.view ?? state.view,
    reportBuild: patch.reportBuild === undefined ? state.reportBuild : patch.reportBuild,
    featureRelease: patch.featureRelease === undefined ? state.featureRelease : patch.featureRelease,
    sourceRelease: patch.sourceRelease === undefined ? state.sourceRelease : patch.sourceRelease,
    origin: patch.origin === undefined ? state.origin : patch.origin,
    selectedCase: patch.selectedCase === undefined ? state.selectedCase : patch.selectedCase,
  }
  if (patch.origin) next.sourceRelease = null
  if (patch.sourceRelease) next.origin = null
  return next
}

const ctx = {
  app,
  getState: () => state,
  setState: (next) => { state = next },
  getProjection: () => projection,
  getOrigins: () => origins,
  setOrigins: (next) => { origins = next },
  getOriginMembers: () => originMembers,
  setOriginMembers: (next) => { originMembers = next },
  getSourceObservations: () => sourceObservations,
  setSourceObservations: (next) => { sourceObservations = next },
  bump: (key) => (generations = bumpGeneration(generations, key))[key],
  generation: (key) => generations[key],
  paint,
  loadRelease: load,
  getReleaseStatus: () => releaseStatus,
  setReleaseStatus,
}

const runLoads = async (flags, options = {}) => {
  if (flags.origins) await loadOrigins(ctx)
  if (flags.members) await loadOriginMembers(ctx, { openDrawer: state.view === 'origins', returnFocus: options.returnFocus })
  if (flags.casePreview) await loadPinnedCasePreview(ctx)
}

const goToLocation = async (location, intent, historyState, options = {}) => {
  const next = transitionView({
    location, previous: selectionOf(state), intent, historyState,
  })
  applyHistory(next.history)
  applyDestination(next.selection)
  paint()
  await runLoads(next.load, options)
}

ctx.goTo = (patch, options = {}) => goToLocation(mergePatch(patch), 'user', null, options)
ctx.goToLocation = goToLocation
ctx.syncLocation = (patch) => ctx.goTo(patch)

attachManagerEvents(ctx)
attachNavigationEvents(ctx)
attachOriginEvents(ctx)
listenProjectionRefresh(load)
await goToLocation(window.location, 'boot', window.history.state)
await load()
if (state.view === 'origins' || state.origin || state.sourceRelease || state.selectedCase) {
  await runLoads({
    origins: origins == null && !state.invalidSelection,
    members: Boolean(state.origin || state.sourceRelease),
    casePreview: Boolean(state.selectedCase),
  })
}
