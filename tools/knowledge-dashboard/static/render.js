import { retrieval } from './renderRetrieval.js'
import { evaluation } from './renderEvaluation.js'
import { inventory } from './renderInventory.js'
import { goldenPlans } from './renderGoldenPlans.js'
import { escapeHtml, header, nav, syncPanel } from './renderShared.js'
import { syncRuns } from './renderSync.js'
import { activity } from './renderActivity.js'
import { renderModal } from './renderModal.js'

const views = Object.freeze({ inventory, sync: syncRuns, evaluation, golden: goldenPlans, retrieval, activity })

export function render(state) {
  const content = views[state.view] ?? views.inventory
  const inert = state.modalStack?.length ? ' inert' : ''
  return `<div id="knowledge-ops-console" class="shell" data-design-contract="knowledge-ops-console" data-design-version="2026-08-04-v1"><div class="app-content"${inert}>${header(state)}${nav(state)}<main id="main" data-view-panel="${escapeHtml(state.view)}">${syncPanel(state)}${state.message ? `<p class="notice">${escapeHtml(state.message)}</p>` : ''}${state.error ? `<p class="error">${escapeHtml(state.error)}</p>` : ''}${content(state)}</main></div>${renderModal(state)}</div>`
}
