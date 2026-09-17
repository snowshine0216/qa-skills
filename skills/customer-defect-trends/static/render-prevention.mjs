import { escapeHtml } from './escape.mjs'

const COST_KEYS = ['executionTime', 'falseAlarms', 'maintenance', 'reviewDelay']

const humanize = (token) => {
  const text = String(token ?? '').replaceAll('-', ' ')
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '—'
}

const recommendationsOf = (payload) =>
  Array.isArray(payload?.recommendations) ? payload.recommendations : []

const laneOf = (actionId, trial) =>
  trial?.activeId === actionId ? 'Active trial' : 'Backlog'

const effectivenessOf = (row) => row?.effectiveness?.label ?? 'not-evaluable'

const actionStateOf = (row) => row?.actionState ?? row?.state ?? 'proposed'
const verificationStatusOf = (row) => row?.verificationStatus ?? 'unverified'
const trialStatusOf = (row, trial) =>
  row?.trialStatus ?? (trial?.activeId === row?.actionId ? 'active' : 'backlog')

const clearanceHtml = () =>
  '<span data-clearance>Automatic release clearance: no</span>'

const benefitHtml = (row) => (
  row?.completionIsNotBenefit === true
    ? '<span data-completion-not-benefit>Completion is not customer benefit.</span>'
    : ''
)
const syntheticHtml = (row) => row?.synthetic === true
  ? '<span data-synthetic-label>Synthetic</span>'
  : ''

const unmetHtml = (conditions) => {
  const rows = Array.isArray(conditions) ? conditions : []
  if (rows.length === 0) return '<span data-unmet-empty>none</span>'
  return rows.map((row) =>
    `<span data-unmet-code="${escapeHtml(row.code)}">${escapeHtml(row.code)}</span>`
  ).join(' ')
}

const costValue = (value) => (value == null ? 'not recorded' : String(value))

const costsHtml = (costs) => {
  const recorded = COST_KEYS.some((key) => costs?.[key] != null)
  if (!recorded) return '<span data-costs>not recorded</span>'
  return `<span data-costs>${COST_KEYS.map((key) =>
    `<span data-cost="${escapeHtml(key)}">${escapeHtml(key)} <span>${escapeHtml(costValue(costs[key]))}</span></span>`
  ).join(' ')}</span>`
}

function renderCard(row, trial) {
  const decision = row.decision ?? ''
  const label = effectivenessOf(row)
  const lane = laneOf(row.actionId, trial)
  const actionState = actionStateOf(row)
  const verificationStatus = verificationStatusOf(row)
  const trialStatus = trialStatusOf(row, trial)
  return `
    <button type="button" class="plate prevention-card" data-action-id="${escapeHtml(row.actionId ?? '')}" data-decision="${escapeHtml(decision)}" data-lane="${escapeHtml(lane)}"
      data-action-state="${escapeHtml(actionState)}" data-verification-status="${escapeHtml(verificationStatus)}"
      data-trial-status="${escapeHtml(trialStatus)}" data-effectiveness="${escapeHtml(label)}">
      <span class="eyebrow">${escapeHtml(lane)}</span>
      ${syntheticHtml(row)}
      <strong>${escapeHtml(humanize(decision))}</strong>
      <span data-action-state-label>${escapeHtml(actionState)}</span>
      <span data-verification-label>${escapeHtml(verificationStatus)}</span>
      <span data-trial-label>${escapeHtml(trialStatus)}</span>
      <span data-unmet>${unmetHtml(row.unmetConditions)}</span>
      ${costsHtml(row.costs)}
      <span data-effectiveness-label>${escapeHtml(label)}</span>
      ${benefitHtml(row)}
      ${clearanceHtml()}
    </button>
  `
}

export function renderPrevention(payload) {
  const recommendations = recommendationsOf(payload)
  if (recommendations.length === 0) return ''
  return `
    <section class="block" data-prevention>
      <h2>Preventive actions</h2>
      <p class="caption">Sole-user self-review is not independent audit.</p>
      <div class="prevention-cards">
        ${recommendations.map((row) => renderCard(row, payload.trial ?? {})).join('')}
      </div>
    </section>
  `
}

const historyHtml = (history) => {
  const rows = Array.isArray(history) ? history : []
  if (rows.length === 0) return ''
  return `<h3>History</h3><ul data-history>${rows.map((row) =>
    `<li data-history-type="${escapeHtml(row.type ?? '')}">${escapeHtml(row.type ?? '')} ${escapeHtml(row.reason ?? '')}</li>`
  ).join('')}</ul>`
}

const field = (label, value, attr) =>
  `<div class="field"><dt>${escapeHtml(label)}</dt><dd${attr ? ` ${attr}` : ''}>${escapeHtml(value)}</dd></div>`

const recommendationOf = (dossier) => dossier.recommendation ?? {}

export function renderPreventionDetail(dossier = {}) {
  const rec = recommendationOf(dossier)
  const decision = rec.decision ?? ''
  const verification = dossier.verification ?? {}
  const audit = dossier.independentAudit ?? {}
  const label = effectivenessOf(rec.effectiveness ? rec : dossier)
  return `
    <section data-prevention-detail>
      <h2>${escapeHtml(humanize(decision))}</h2>
      <p data-review-kind>Sole-user self-review is not independent audit.</p>
      <dl>
        ${field('Decision', humanize(decision), `data-decision="${escapeHtml(decision)}"`)}
        ${field('Verification kind', verification.kind ?? '—')}
        ${field('Verification status', verification.status ?? '—')}
        ${field('Review', dossier.reviewKind ?? 'self-review')}
        ${field('Independent audit', audit.satisfied === true ? 'yes' : (audit.reason ?? 'self-review-not-independent-audit'))}
        ${field('Effectiveness', label, `data-effectiveness="${escapeHtml(label)}"`)}
      </dl>
      <p data-unmet>${unmetHtml(rec.unmetConditions)}</p>
      ${costsHtml(rec.costs)}
      ${benefitHtml(rec)}
      ${clearanceHtml()}
      ${historyHtml(dossier.history)}
    </section>
  `
}
