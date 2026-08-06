import { retrieval } from './renderRetrieval.js'
import { evaluation } from './renderEvaluation.js'
import { inventory } from './renderInventory.js'
import { goldenPlans } from './renderGoldenPlans.js'
import { escapeHtml, header, nav, syncPanel } from './renderShared.js'
import { syncRuns } from './renderSync.js'
import { activity } from './renderActivity.js'
import { glossary } from './renderGovernance.js'
import { renderModal } from './renderModal.js'

const views = Object.freeze({ inventory, sync: syncRuns, evaluation, golden: goldenPlans, retrieval, glossary, activity })

const unknownRoute = route => `<section class="error route-diagnostic"><h1>Unknown dashboard route: ${escapeHtml(route)}</h1><p>This destination is not registered in the Knowledge Ops console.</p></section>`

export function render(state) {
  const content = views[state.view] ?? (() => unknownRoute(state.view))
  const inert = state.modalStack?.length ? ' inert' : ''
  const retry = state.diagnostics?.length ? '<button data-action="retry-diagnostics">Retry unavailable data</button>' : ''
  const availabilityNotice = state.message ? `<p class="notice availability-notice">${escapeHtml(state.message)} ${retry}</p>` : retry
  return `<div id="knowledge-ops-console" class="shell" data-design-contract="knowledge-ops-console" data-design-version="2026-08-04-v1"><div class="app-content"${inert}>${header(state)}${nav(state)}<main id="main" data-view-panel="${escapeHtml(state.view)}">${syncPanel(state)}${availabilityNotice}${state.error ? `<p class="error">${escapeHtml(state.error)}</p>` : ''}${content(state)}</main></div>${renderModal(state)}</div>`
}
