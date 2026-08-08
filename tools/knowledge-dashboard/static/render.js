import { retrieval } from './renderRetrieval.js'
import { evaluation } from './renderEvaluation.js'
import { inventory } from './renderInventory.js'
import { goldenPlans } from './renderGoldenPlans.js'
import { escapeHtml, header, nav, syncPanel } from './renderShared.js'
import { syncRuns } from './renderSync.js'
import { activity } from './renderActivity.js'
import { glossary } from './renderGovernance.js'
import { renderModal } from './renderModal.js'
import { reviewCenter } from './renderReviewCenter.js'

const views = Object.freeze({ inventory, 'review-center': reviewCenter, sync: syncRuns, evaluation, golden: goldenPlans, retrieval, glossary, activity })

const unknownRoute = route => `<section class="error route-diagnostic"><h1>Unknown dashboard route: ${escapeHtml(route)}</h1><p>This destination is not registered in the Knowledge Ops console.</p></section>`

export function render(state) {
  const content = views[state.view] ?? (() => unknownRoute(state.view))
  const inert = state.modalStack?.length ? ' inert' : ''
  const retry = state.diagnostics?.length ? '<button data-action="retry-diagnostics">Retry unavailable data</button>' : ''
  const availabilityNotice = state.message ? `<p class="notice availability-notice" role="status" aria-live="polite">${escapeHtml(state.message)} <button class="banner-close" data-action="close-banner" aria-label="Dismiss message">Close</button>${retry}</p>` : retry
  const errorNotice = state.error ? `<p class="error" role="alert">${escapeHtml(state.error)} <button class="banner-close" data-action="close-error-banner" aria-label="Dismiss error">Close</button></p>` : ''
  return `<div id="knowledge-ops-console" class="shell" data-design-contract="knowledge-ops-console" data-design-version="2026-08-04-v1"><div class="app-content"${inert}>${header(state)}${nav(state)}<main id="main" data-view-panel="${escapeHtml(state.view)}">${syncPanel(state)}${availabilityNotice}${errorNotice}${content(state)}</main></div>${renderModal(state)}</div>`
}
