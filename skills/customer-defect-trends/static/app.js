import { listenProjectionRefresh, loadManager } from './api.js'
import {
  attachInvestigationEvents, ensureInvestigationStyles, loadCaseQueue, loadSelectedCase,
  restoreInvestigationScroll,
} from './investigation/events.mjs'
import { renderInvestigation } from './investigation/render.mjs'
import { initialInvestigationState, transitionInvestigation } from './investigation/state.mjs'
import { attachManagerEvents } from './manager-events.mjs'
import { applyHistory, attachNavigationEvents } from './navigation/events.mjs'
import { renderNavigation, renderNavigationAlert } from './navigation/render.mjs'
import { selectionOf, transitionView } from './navigation/state.mjs'
import { restoreOriginDrawerFocus } from './origins/focus.mjs'
import { bumpGeneration } from './origins/generations.mjs'
import {
  attachOriginEvents, loadOriginMembers, loadOrigins, loadPinnedCasePreview,
} from './origins/events.mjs'
import { renderOriginDrawer, renderOrigins } from './origins/render.mjs'
import { renderDrawer } from './render-drawer.mjs'
import { renderFeatureDetails } from './render-feature-details.mjs'
import { attachTestEvidenceEvents, ensureTestEvidenceStyles } from './test-evidence/events.mjs'
import { renderFindings } from './render-findings.mjs'
import { renderHealth } from './render-health.mjs'
import { renderMetrics } from './render-metrics.mjs'
import { renderComparisons } from './metrics/comparisons.mjs'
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
let state = { ...initialState(), investigation: initialInvestigationState() }
let releaseStatus = null
let managerLoadGeneration = 0
let generations = { origins: 0, members: 0, case: 0, caseQueue: 0, caseDetail: 0 }

const releaseStatusHtml = (status) => {
  if (!status) return ''
  if (status.kind === 'loading') {
    return `<p class="caption" data-release-load-status aria-live="polite">Loading Feature release ${escapeHtml(status.release)}…</p>`
  }
  return `<p class="caption" data-release-load-error role="alert">${escapeHtml(status.message)}</p>`
}

const findingsHtml = () => `<section data-origin-findings data-findings-release="${escapeHtml(state.featureRelease ?? projection?.features?.release ?? '')}">
  ${renderFindings({
    sourceObservations: projection.analytics?.sourceObservations ?? [], findings: projection.analytics?.findings,
    caseMechanisms: projection.analytics?.caseMechanisms, claimReadiness: projection.analytics?.claimReadiness,
  }, sourceObservations)}${renderPrevention(projection.analytics?.prevention)}
</section>`

const viewMain = () => {
  if (state.view === 'changes') {
    return renderMetrics(projection.analytics?.metrics, {
      cohort: projection.features, featureRelease: state.featureRelease,
      inventoryFacts: projection.analytics?.inventoryFacts,
    }) + renderFeatureDetails(projection.features, state)
  }
  if (state.view === 'origins') {
    return renderOrigins({
      origins, state, releases: projection.features?.releases ?? [],
    }) + findingsHtml()
  }
  if (state.view === 'investigation') return renderInvestigation({ ...state, projection })
  return [
    renderRank('deliverySurface', 'Delivery surface', projection.rankings.deliverySurface, state),
    renderRank('capability', 'Capability', projection.rankings.capability, state),
    renderRank('customer', 'Customer', projection.rankings.customer, state),
  ].join('') + renderRelease(
    'calendar', 'Calendar-shaped Defect Release', projection.releases.calendar, state,
  ) + renderRca(projection.rca, state.split) + renderComparisons(projection.analytics?.findings, state)
}

const viewDrawer = () => (state.view === 'investigation' ? '' : renderDrawer(state.drawer)
  + (state.view === 'origins' ? renderOriginDrawer(state.originDrawer) : ''))

const paint = () => {
  if (!projection) return
  if (state.view === 'investigation') ensureInvestigationStyles()
  ensureTestEvidenceStyles()
  app.innerHTML = renderShell({
    strip: renderStrip(projection.strip), health: renderHealth(projection.health, projection.decisions),
    split: state.split, navigation: renderNavigation(state), alert: renderNavigationAlert(state),
    view: state.invalidSelection ? state.view : (state.view ?? 'statistics'),
    main: viewMain(), drawer: viewDrawer(),
  })
  app.querySelector('.masthead')?.insertAdjacentHTML('beforeend', releaseStatusHtml(releaseStatus))
  restoreOriginDrawerFocus({
    app, drawerOpen: Boolean(state.originDrawer?.open), activeElement: document.activeElement,
  })
  if (state.view === 'investigation') restoreInvestigationScroll(app, state)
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
  const investigation = transitionInvestigation(state.investigation ?? initialInvestigationState(), {
    type: 'restore-history', selectedNode: selection.selectedNode ?? null,
    queueScroll: selection.queueScroll ?? 0,
  })
  state = {
    ...state, ...selection, investigation,
    statisticsDrawer: leaving ? state.drawer : (returning ? null : state.statisticsDrawer),
    drawer: leaving ? emptyDrawer() : (returning ? (state.statisticsDrawer ?? state.drawer) : state.drawer),
    testMatrix: selection.view === state.view ? state.testMatrix : {
      ...(state.testMatrix ?? {}), matrix: null, requestedContext: null, unavailableReason: null,
    },
  }
}

const mergePatch = (patch) => {
  const pick = (key) => (patch[key] === undefined ? state[key] : patch[key])
  const next = {
    view: pick('view'), reportBuild: pick('reportBuild'), featureRelease: pick('featureRelease'),
    sourceRelease: pick('sourceRelease'), origin: pick('origin'), selectedCase: pick('selectedCase'),
  }
  if (patch.origin) next.sourceRelease = null
  if (patch.sourceRelease) next.origin = null
  return next
}

const ctx = {
  app, paint, loadRelease: load, setReleaseStatus,
  getState: () => state, setState: (next) => { state = next },
  getProjection: () => projection, getOrigins: () => origins, setOrigins: (next) => { origins = next },
  getOriginMembers: () => originMembers, setOriginMembers: (next) => { originMembers = next },
  getSourceObservations: () => sourceObservations,
  setSourceObservations: (next) => { sourceObservations = next },
  bump: (key) => (generations = bumpGeneration(generations, key))[key],
  generation: (key) => generations[key], getReleaseStatus: () => releaseStatus,
}

const runLoads = async (flags, options = {}) => {
  if (flags.origins) await loadOrigins(ctx)
  if (flags.members) await loadOriginMembers(ctx, { openDrawer: state.view === 'origins', returnFocus: options.returnFocus })
  if (flags.caseQueue) await loadCaseQueue(ctx)
  if (flags.casePreview && state.view === 'investigation') await loadSelectedCase(ctx)
  else if (flags.casePreview) await loadPinnedCasePreview(ctx)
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
attachInvestigationEvents(ctx)
attachTestEvidenceEvents(ctx)
listenProjectionRefresh(load)
await goToLocation(window.location, 'boot', window.history.state)
await load()
if (state.view === 'origins' || state.view === 'investigation' || state.origin || state.sourceRelease || state.selectedCase) {
  const onC = state.view === 'investigation'
  await runLoads({
    origins: origins == null && !state.invalidSelection && !onC,
    members: Boolean(state.origin || state.sourceRelease) && !onC,
    caseQueue: onC, casePreview: Boolean(state.selectedCase),
  })
}
