import { escapeHtml } from '../escape.mjs'
import { beginMetricRequest, invalidateMetricRequest, resolveMetricRequest } from './detail-state.mjs'

const CELL_KEYS = Object.freeze(['n11', 'n10', 'n01', 'n00'])

export function comparisonSurfaces(findings = []) {
  return [...new Set((findings ?? []).map((row) => row.surface ?? row.comparison?.surface ?? 'unspecified'))]
}

const comparableOf = (findings = []) =>
  (findings ?? []).filter((row) => row?.comparison?.cells || row?.cells || row?.gate)

export function withComparisonSurface(state, surface) {
  if ((state.comparisonSurface ?? null) === surface) return state
  return { ...state, comparisonSurface: surface }
}

const boundText = (bound) => {
  if (bound == null) return '—'
  if (bound.hiKind === 'unbounded') return `${bound.lo ?? '—'}–unbounded`
  if (bound.loKind === 'undefined' || bound.hiKind === 'undefined') return 'undefined'
  if (Number.isFinite(bound.lo) && Number.isFinite(bound.hi)) return `${bound.lo}–${bound.hi}`
  return '—'
}

const cellButton = (finding, key, cell) => {
  const ids = Array.isArray(cell?.ids) ? cell.ids : []
  return `<button type="button" data-comparison-cell="${escapeHtml(key)}" data-comparison-id="${escapeHtml(comparisonIdOf(finding))}">${escapeHtml(key)} · ${ids.length}</button>`
}

const kindOf = (finding) => finding.demonstrationKind ?? finding.comparison?.demonstrationKind ?? 'release-evidence'
const surfaceOf = (finding) => finding.surface ?? finding.comparison?.surface ?? 'unspecified'
const comparisonIdOf = (finding) => finding.familyId ?? finding.hypothesisId ?? finding.findingId ?? ''
const comparisonOf = (finding) => finding.comparison ?? {
  cells: finding.cells,
  exclusions: finding.excludedRows,
  uncertainty: finding.uncertainty,
}

const uncertaintyHtml = (comparison = {}) => {
  const uncertainty = comparison.uncertainty ?? {}
  const eligibility = comparison.eligibility ?? uncertainty.eligibility ?? {}
  const ratio = uncertainty.riskRatio ?? {}
  return `
    <p data-comparison-eligibility data-eligibility-status="${escapeHtml(eligibility.status ?? '—')}">${escapeHtml(eligibility.reason ?? eligibility.status ?? '—')}</p>
    <p data-comparison-uncertainty>
      RR ${escapeHtml(boundText(ratio))}
      <span data-endpoint-kind="${escapeHtml(ratio.hiKind ?? ratio.loKind ?? 'finite')}">${escapeHtml(ratio.hiKind ?? 'finite')}</span>
      · α ${escapeHtml(String(uncertainty.familywiseAlpha ?? '—'))}
      · ${escapeHtml(uncertainty.method ?? 'none-exact-census')}
    </p>
  `
}

const exclusionList = (exclusions) => `
  <ul data-comparison-exclusions>${(exclusions ?? []).map((row) =>
    `<li data-exclusion-id="${escapeHtml(row.id ?? '')}">${escapeHtml(row.id ?? '')} · ${escapeHtml(row.reason ?? '—')}</li>`).join('')}
  </ul>
`

const gateHtml = (finding) => {
  if (finding.gate == null) return ''
  const missing = (finding.gate.missing ?? []).join(', ')
  return `
    <p data-hypothesis-gate="${escapeHtml(finding.gate.status ?? 'not-evaluable')}">
      ${escapeHtml(finding.gate.reason ?? finding.gate.status ?? '—')}${missing ? ` · ${escapeHtml(missing)}` : ''}
    </p>
    <p data-comparison-exploratory="${finding.exploratory === true}">${finding.exploratory === true ? 'Exploratory' : 'Confirmatory'}</p>
  `
}

const findingCard = (finding) => {
  const comparison = comparisonOf(finding)
  const cells = comparison.cells ?? {}
  const isEvaluable = finding.gate?.status !== 'not-evaluable'
  return `
    <article data-comparison data-comparison-id="${escapeHtml(comparisonIdOf(finding))}" data-comparison-kind="${escapeHtml(kindOf(finding))}" data-comparison-surface="${escapeHtml(surfaceOf(finding))}">
      <h3>${escapeHtml(comparisonIdOf(finding) || 'Comparison')}</h3>
      <p class="caption">${kindOf(finding) === 'hermetic-demonstration' ? 'Hermetic eligible demonstration — not actual release evidence.' : 'Actual release comparison evidence.'}</p>
      ${gateHtml(finding)}
      ${uncertaintyHtml(comparison)}
      ${isEvaluable ? `<div data-comparison-cells>${CELL_KEYS.map((key) => cellButton(finding, key, cells[key])).join('')}</div>` : ''}
      ${exclusionList(comparison.exclusions)}
    </article>
  `
}

const surfaceChip = (surface, selected) =>
  `<button type="button" data-comparison-surface="${escapeHtml(surface)}" aria-pressed="${surface === selected}">${escapeHtml(surface)}</button>`

export function renderComparisons(findings, state = {}) {
  const rows = comparableOf(findings)
  if (rows.length === 0) return ''
  const surfaces = comparisonSurfaces(rows)
  const selected = state.comparisonSurface ?? surfaces[0]
  const visible = rows.filter((row) => surfaceOf(row) === selected)
  return `
    <section class="block" data-comparisons>
      <h2>Release and surface comparisons</h2>
      <p class="caption">Exact 2×2 cells stay independently labelled. Hermetic demonstrations cannot stand in for acquired release evidence.</p>
      <div class="release-chips" role="group" aria-label="Comparison surface">${surfaces.map((surface) => surfaceChip(surface, selected)).join('')}</div>
      ${visible.map(findingCard).join('')}
    </section>
  `
}

export function comparisonCellMembers(findings, comparisonId, cellKey) {
  const finding = comparableOf(findings).find((row) => comparisonIdOf(row) === comparisonId)
  const comparison = finding == null ? null : comparisonOf(finding)
  const cell = comparison?.cells?.[cellKey]
  const exclusions = comparison?.exclusions ?? []
  return {
    metricId: `${comparisonId}:${cellKey}`,
    membership: {
      numeratorIds: [...(cell?.ids ?? [])],
      denominatorIds: exclusions.map((row) => row.id).filter(Boolean),
    },
    comparison,
    demonstrationKind: finding?.demonstrationKind ?? null,
  }
}

export function applyComparisonEvent(state, { target, pin, findings }) {
  const surface = target.closest?.('button[data-comparison-surface]')
  if (surface) {
    const next = withComparisonSurface(state, surface.getAttribute('data-comparison-surface'))
    return next === state ? state : invalidateMetricRequest(next)
  }
  const cell = target.closest?.('[data-comparison-cell]')
  if (!cell) return null
  const comparisonId = cell.getAttribute('data-comparison-id')
  const cellKey = cell.getAttribute('data-comparison-cell')
  const nextPin = { ...pin, metricId: `${comparisonId}:${cellKey}` }
  const started = beginMetricRequest(state, nextPin)
  return resolveMetricRequest(started, {
    generation: started.metricDetail.generation,
    pin: nextPin,
    body: comparisonCellMembers(findings, comparisonId, cellKey),
  })
}
