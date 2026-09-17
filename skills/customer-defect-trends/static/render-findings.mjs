import { escapeHtml } from './escape.mjs'
import { renderSourceObservations } from './origins/observations.mjs'

const CLAIM_LABELS = Object.freeze({
  'source-observation': 'Source observation',
  association: 'Descriptive association',
  'case-mechanism': 'Case mechanism',
})
const CELL_KEYS = Object.freeze(['n11', 'n10', 'n01', 'n00'])

const formatNumber = (value) => {
  if (value == null || Number.isNaN(Number(value))) return '—'
  return String(value)
}

export function uncertaintyText(uncertainty = {}) {
  const interval = uncertainty?.riskDifference
  if (interval && Number.isFinite(interval.lo) && Number.isFinite(interval.hi)) {
    return `${formatNumber(interval.lo)}–${formatNumber(interval.hi)}`
  }
  return 'not-estimable'
}

const copyArray = (value) => Array.isArray(value) ? [...value] : []
const cellMemberRefs = (row) => Object.values(row.cells ?? row.comparison?.cells ?? {})
  .flatMap((cell) => copyArray(cell?.ids))
const memberRefsOf = (row, fallback) => {
  if (Array.isArray(row.memberRefs)) return [...row.memberRefs]
  if (fallback === 'source-observation') return copyArray(row.contributorIds)
  if (fallback === 'association') return cellMemberRefs(row)
  return row.caseKey == null ? [] : [row.caseKey]
}

const countsOf = (row, kind) => {
  if (kind === 'source-observation') {
    return { supported: row.supportedCount ?? null, total: row.total ?? null }
  }
  if (kind === 'association') {
    return {
      familyId: row.familyId ?? null,
      nEligible: row.nEligible ?? null,
      riskDifference: row.riskDifference ?? row.table?.riskDifference ?? null,
      riskRatio: row.riskRatio ?? row.table?.riskRatio ?? null,
      uncertainty: row.uncertainty ?? null,
    }
  }
  return { familyId: row.familyId ?? null, caseKey: row.caseKey ?? null }
}

const claimRow = (row, kind) => ({
  kind,
  label: CLAIM_LABELS[kind],
  id: row.findingId ?? row.id ?? row.familyId ?? row.caseKey ?? null,
  comparisonId: kind === 'association' ? row.familyId ?? row.findingId ?? null : null,
  cells: kind === 'association' ? row.comparison?.cells ?? row.cells ?? {} : null,
  counts: countsOf(row, kind),
  memberRefs: memberRefsOf(row, kind),
  status: row.status ?? null,
  proofStatus: kind === 'case-mechanism' ? row.proofStatus ?? null : null,
  limitations: copyArray(row.limitations),
  nextDecision: row.nextDecision ?? row.nextAction ?? null,
})

export function claimRowsOf(input = {}) {
  const normalized = Array.isArray(input) ? { findings: input } : input
  return [
    ...copyArray(normalized.sourceObservations).map((row) => claimRow(row, 'source-observation')),
    ...copyArray(normalized.findings).map((row) => claimRow(row, 'association')),
    ...copyArray(normalized.caseMechanisms).map((row) => claimRow(row, 'case-mechanism')),
  ]
}

const identityHtml = (row) => {
  if (row.kind === 'case-mechanism') {
    return `<button type="button" data-open-case="${escapeHtml(row.counts.caseKey ?? '')}">${escapeHtml(row.counts.familyId ?? row.id ?? '—')}</button>`
  }
  if (row.counts.familyId) {
    return `<button type="button" data-family-id="${escapeHtml(row.counts.familyId)}">${escapeHtml(row.counts.familyId)}</button>`
  }
  return escapeHtml(row.id ?? '—')
}
const membersHtml = (refs) => refs.map((id) => `
  <button type="button" data-member-id="${escapeHtml(id)}" data-issue-key="${escapeHtml(id)}">${escapeHtml(id)}</button>
`).join('')
const comparisonCellsHtml = (row) => CELL_KEYS.map((key) => {
  const ids = copyArray(row.cells?.[key]?.ids)
  return `<button type="button" data-comparison-cell="${key}" data-comparison-id="${escapeHtml(row.comparisonId ?? '')}">${key} · ${ids.length}</button>`
}).join('')
const claimMembersHtml = (row) => row.kind === 'association'
  ? `${membersHtml(row.memberRefs)}${comparisonCellsHtml(row)}`
  : membersHtml(row.memberRefs)
const countsText = (row) => {
  if (row.kind === 'source-observation') {
    return `${formatNumber(row.counts.supported)} / ${formatNumber(row.counts.total)}`
  }
  if (row.kind === 'association') {
    return [
      `n ${formatNumber(row.counts.nEligible)}`,
      `RD ${formatNumber(row.counts.riskDifference)}`,
      `RR ${formatNumber(row.counts.riskRatio)}`,
      uncertaintyText(row.counts.uncertainty),
    ].join(' · ')
  }
  return row.proofStatus ?? row.status ?? '—'
}
const renderClaimRow = (row) => `
  <tr data-claim-kind="${row.kind}">
    <td>${escapeHtml(row.label)}</td>
    <td>${identityHtml(row)}</td>
    <td>${escapeHtml(countsText(row))}</td>
    <td>${claimMembersHtml(row)}</td>
  </tr>
`

const readinessGap = (kind, state) => {
  if (state?.status !== 'not-collected' && state?.status !== 'legacy-metadata-missing') return ''
  return `<p data-claim-readiness="${kind}">${escapeHtml(state.reason ?? state.status)}</p>`
}

function readinessHtml(input, rows) {
  const readiness = input.claimReadiness ?? {}
  const present = new Set(rows.map((row) => row.kind))
  return [
    present.has('source-observation') ? '' : readinessGap('source-observation', readiness.sourceObservations),
    present.has('association') ? '' : readinessGap('association', readiness.associations),
    present.has('case-mechanism') ? '' : readinessGap('case-mechanism', readiness.caseMechanisms),
  ].join('')
}

export function renderFindings(findings, originObservations) {
  const input = Array.isArray(findings) ? { findings } : (findings ?? {})
  const rows = claimRowsOf(input)
  const originWidget = renderSourceObservations(originObservations)
  if (rows.length === 0 && !input.claimReadiness) return originWidget
  return `
    ${originWidget}
    <section class="block" data-findings>
      <h2>Findings</h2>
      <p class="caption">Observed patterns and separately classified case mechanisms.</p>
      ${readinessHtml(input, rows)}
      <table class="mix">
        <thead>
          <tr><th>Kind</th><th>Identity</th><th>Status</th><th>Members</th></tr>
        </thead>
        <tbody>${rows.map(renderClaimRow).join('')}</tbody>
      </table>
    </section>
  `
}

const idItems = (ids) => (ids ?? []).map((id) => `<li>${escapeHtml(id)}</li>`).join('')
const evidenceRefsOf = (finding) => [
  ...copyArray(finding.evidenceRefs),
  ...copyArray(finding.dossier?.evidenceRefs),
  ...copyArray(finding.dossier?.evidence?.refs),
  ...copyArray(finding.dossier?.evidence?.evidenceRefs),
]

export function renderFindingDetail(finding = {}) {
  const counterexamples = finding.counterexamples ?? {}
  const evidenceRefs = evidenceRefsOf(finding)
  return `
    <section data-finding>
      <h2>${escapeHtml(finding.familyId ?? 'Finding')}</h2>
      <dl>
        <div class="field"><dt>Claim kind</dt><dd>${escapeHtml(finding.claimKind ?? 'association')}</dd></div>
        <div class="field"><dt>Proof status</dt><dd>${escapeHtml(finding.proofStatus ?? '—')}</dd></div>
        <div class="field"><dt>Uncertainty</dt><dd>${escapeHtml(uncertaintyText(finding.uncertainty))}</dd></div>
      </dl>
      <h3>Mechanism evidence refs</h3>
      <ul data-mechanism-evidence>${idItems(evidenceRefs)}</ul>
      <h3>Counterexample ids</h3>
      <ul data-counterexamples>
        ${idItems(counterexamples.factorPresentNoEscape)}
        ${idItems(counterexamples.factorAbsentEscape)}
      </ul>
    </section>
  `
}
