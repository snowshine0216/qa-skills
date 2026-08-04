import { artifacts, evaluation, feedback, retrieval, usage } from './renderEvidence.js'
import { overview, release } from './renderInventory.js'
import { escapeHtml, header, nav, syncPanel } from './renderShared.js'
import { syncRuns } from './renderSync.js'
import { glossary, journey, reviews } from './renderGovernance.js'

const views = Object.freeze({ overview, release, artifacts, reviews, glossary, journey, 'sync-runs': syncRuns, evaluation, retrieval, feedback, usage })

export function render(state) {
  return `<div class="shell">${header(state)}${nav(state)}<main id="main">${syncPanel(state)}${state.message ? `<p class="notice">${escapeHtml(state.message)}</p>` : ''}${state.error ? `<p class="error">${escapeHtml(state.error)}</p>` : ''}${views[state.view](state)}</main></div>`
}
