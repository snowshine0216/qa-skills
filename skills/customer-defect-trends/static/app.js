import { listenProjectionRefresh, loadManager } from './api.js'
import { attachManagerEvents } from './manager-events.mjs'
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
import { initialState } from './state.mjs'

const app = document.getElementById('app')
let projection = null
let state = initialState()

const paint = () => {
  if (!projection) return
  app.innerHTML = renderShell({
    strip: renderStrip(projection.strip),
    health: renderHealth(projection.health, projection.decisions),
    split: state.split,
    ranks: [
      renderRank('deliverySurface', 'Delivery surface', projection.rankings.deliverySurface, state),
      renderRank('capability', 'Capability', projection.rankings.capability, state),
      renderRank('customer', 'Customer', projection.rankings.customer, state),
    ].join(''),
    releases: renderRelease(
      'calendar',
      'Calendar-shaped Defect Release',
      projection.releases.calendar,
      state,
    ),
    rca: renderRca(projection.rca, state.split),
    metrics: renderMetrics(projection.analytics?.metrics, {
      cohort: projection.features,
      featureRelease: state.featureRelease,
    }),
    features: renderFeatureDetails(projection.features, state),
    findings: renderFindings(projection.analytics?.findings),
    prevention: renderPrevention(projection.analytics?.prevention),
    drawer: renderDrawer(state.drawer),
  })
}

const load = async () => {
  const { body } = await loadManager()
  projection = body
  paint()
}

attachManagerEvents({
  app,
  getState: () => state,
  setState: (next) => { state = next },
  getProjection: () => projection,
  paint,
})
listenProjectionRefresh(load)
await load()
