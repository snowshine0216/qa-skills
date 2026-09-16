import { escapeHtml } from '../escape.mjs'
import { renderTestMatrix } from '../test-evidence/matrix.mjs'
import { renderCaseDetail } from './detail.mjs'
import { linkedActionFor } from './linked-action.mjs'
import { renderInvestigationNodes } from './node.mjs'
import { renderCaseQueue } from './queue.mjs'
import { initialInvestigationState, NODE_IDS } from './state.mjs'

const actionNode = (packet) => (packet?.nodes ?? []).find((row) => row.id === 'action')

const supportedCount = (packet) => (packet?.nodes ?? []).filter((row) => row.status === 'supported').length

function sourceKindText(packet) {
  if (packet?.source == null) return 'reviewed unknown'
  return `${packet.source.kind} ${packet.source.id} · ${packet.source.release ?? ''}`
}

function supportHtml(packet) {
  const ready = supportedCount(packet)
  return `
    <div class="proof" data-supporting-evidence>
      <p class="eyebrow">EVIDENCE READINESS</p>
      <b>${ready} / ${NODE_IDS.length} evidence nodes have recorded source evidence</b>
      <progress max="${NODE_IDS.length}" value="${ready}"></progress>
      <p>It is not a causal-completion percentage. Accepted linkage is not a finished chain.</p>
    </div>`
}

function linkedActionHtml(linked) {
  if (linked.ambiguous === true) {
    return `
    <div class="learning" data-proposed-action data-action-ambiguous="true">
      <p class="eyebrow">PROPOSED LEARNING</p>
      <b>ambiguous linked actions</b>
      <span>${escapeHtml(linked.actionIds.join(' · '))}</span>
    </div>`
  }
  return `
    <div class="learning" data-proposed-action data-action-state="${escapeHtml(linked.state)}"
      data-verification-status="${escapeHtml(linked.verificationStatus)}"
      data-trial-status="${escapeHtml(linked.trialStatus)}"
      data-effectiveness="${escapeHtml(linked.effectiveness)}">
      <p class="eyebrow">PROPOSED LEARNING</p>
      <b data-action-state-label>${escapeHtml(linked.state)}</b>
      <span data-verification-label>${escapeHtml(linked.verificationStatus)}</span>
      <span data-trial-label>${escapeHtml(linked.trialStatus)}</span>
      <span data-effectiveness-label>${escapeHtml(linked.effectiveness)}</span>
    </div>`
}

function actionHtml(state, packet) {
  const linked = linkedActionFor({
    caseKey: packet?.caseKey,
    caseMechanisms: state.projection?.analytics?.caseMechanisms,
    prevention: state.projection?.analytics?.prevention,
  })
  if (linked != null) return linkedActionHtml(linked)
  const action = actionNode(packet)
  const attempted = action?.status && action.status !== 'not-attempted'
  return `
    <div class="learning" data-proposed-action data-action-status="${escapeHtml(action?.status ?? 'not-attempted')}">
      <p class="eyebrow">PROPOSED LEARNING</p>
      <b>${escapeHtml(attempted ? (action.reason ?? action.status) : (action?.reason ?? 'not-attempted'))}</b>
      <span>${escapeHtml(action?.nextAction ?? 'not-attempted')} · not approved · not implemented</span>
    </div>`
}

function dossierHtml(state, packet) {
  const key = packet?.caseKey ?? state.selectedCase ?? state.investigation?.requestedCaseKey
  const notCollected = packet?.availability === 'not-collected'
    || state.investigation?.detailStatus?.kind === 'not-collected'
  const stale = state.investigation?.stale === true
  const status = state.investigation?.detailStatus ?? {}
  return `
    <section class="chain">
      <article data-pinned-case data-case-key="${escapeHtml(key ?? '')}"
        data-case-stale="${stale}" data-availability="${escapeHtml(packet?.availability ?? '')}">
        <p class="eyebrow">CAUSAL INVESTIGATION / ${escapeHtml(key ?? '')}</p>
        <h2>Follow the evidence; stop at its boundary.</h2>
        <p data-source-kind="${escapeHtml(packet?.source?.kind ?? 'unknown')}">${escapeHtml(sourceKindText(packet))}</p>
        <p data-complaint-summary>${escapeHtml(packet?.complaint?.summary ?? '')}</p>
        ${stale ? `<p data-case-stale-identity>Stale displayed packet ${escapeHtml(state.investigation.displayedCaseKey ?? '')}</p>` : ''}
        ${status.kind === 'error' ? `<p data-case-missing role="alert">${escapeHtml(status.message ?? 'Case not found.')}</p>` : ''}
        ${status.kind === 'unavailable' ? `<p data-case-unavailable role="alert">${escapeHtml(status.message ?? 'Case unavailable.')}</p>` : ''}
        ${state.investigation?.refreshNeeded ? `<p data-refresh-needed role="alert">Origin pin changed. Refresh to load the current queue.</p>
          <button type="button" data-case-retry>Retry current ticket</button>` : ''}
        ${status.kind === 'unavailable' ? `<button type="button" data-case-retry>Retry current ticket</button>` : ''}
        ${renderInvestigationNodes(packet)}
        ${notCollected ? '<p data-dossier-not-collected>Dossier not collected. Full investigation evidence has not been collected for this case.</p>' : ''}
      </article>
    </section>`
}

export function renderInvestigation(state = {}) {
  const investigation = state.investigation ?? initialInvestigationState()
  const packet = investigation.packet
  const selected = state.selectedCase ?? investigation.requestedCaseKey
  return `
    <section data-investigation>
      <section class="intro">
        <p class="kicker">C / Investigation workspace</p>
        <p>Report-build <strong>${escapeHtml(state.reportBuild ?? 'unknown')}</strong> is distinct from source release, delivery and proven introduction.</p>
      </section>
      <div class="c-layout">
        ${renderCaseQueue({ rows: investigation.queue ?? [], selectedCase: selected })}
        ${dossierHtml({ ...state, investigation }, packet)}
        <aside class="workspace-right">
          ${supportHtml(packet)}
          ${actionHtml(state, packet)}
        </aside>
      </div>
      <button type="button" data-back-to-origins>Back to origins</button>
      ${renderCaseDetail({ packet, selectedNode: investigation.selectedNode ?? state.selectedNode })}
    </section>
    ${renderTestMatrix(state.testMatrix)}`
}
