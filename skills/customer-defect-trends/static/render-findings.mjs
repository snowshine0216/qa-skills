import { escapeHtml } from './escape.mjs'
import { renderSourceObservations } from './origins/observations.mjs'

const formatNumber = (value) => {
  if (value == null || Number.isNaN(Number(value))) return '—'
  return String(value)
}

export function uncertaintyText(uncertainty = {}) {
  const interval = uncertainty.riskDifference
  if (interval && Number.isFinite(interval.lo) && Number.isFinite(interval.hi)) {
    return `${formatNumber(interval.lo)}–${formatNumber(interval.hi)}`
  }
  return 'not-estimable'
}

const idItems = (ids) => (ids ?? []).map((id) => `<li>${escapeHtml(id)}</li>`).join('')

const findingRow = (finding) => `
  <tr>
    <td><button type="button" data-family-id="${escapeHtml(finding.familyId ?? '')}">${escapeHtml(finding.familyId ?? '—')}</button></td>
    <td>${escapeHtml(finding.claimKind ?? 'association')}</td>
    <td class="n">${escapeHtml(formatNumber(finding.nEligible))}</td>
    <td class="n">${escapeHtml(formatNumber(finding.riskDifference))}</td>
    <td class="n">${escapeHtml(formatNumber(finding.riskRatio))}</td>
    <td>${escapeHtml(uncertaintyText(finding.uncertainty))}</td>
  </tr>
`

export function renderFindings(findings, sourceObservations) {
  const descriptive = renderSourceObservations(sourceObservations)
  if (!Array.isArray(findings)) return descriptive
  return `
    ${descriptive}
    <section class="block" data-findings>
      <h2>Findings</h2>
      <p class="caption">Association claims only. Show a Wilson interval when it exists; otherwise not-estimable.</p>
      <table class="mix">
        <thead>
          <tr>
            <th>Family</th>
            <th>Claim</th>
            <th>n eligible</th>
            <th>Risk difference</th>
            <th>Risk ratio</th>
            <th>Uncertainty</th>
          </tr>
        </thead>
        <tbody>${findings.map(findingRow).join('')}</tbody>
      </table>
    </section>
  `
}

export function renderFindingDetail(finding = {}) {
  const counterexamples = finding.counterexamples ?? {}
  return `
    <section data-finding>
      <h2>${escapeHtml(finding.familyId ?? 'Finding')}</h2>
      <dl>
        <div class="field"><dt>Claim</dt><dd>${escapeHtml(finding.claimKind ?? 'association')}</dd></div>
        <div class="field"><dt>Uncertainty</dt><dd>${escapeHtml(uncertaintyText(finding.uncertainty))}</dd></div>
      </dl>
      <h3>Counterexample ids</h3>
      <ul data-counterexamples>
        ${idItems(counterexamples.factorPresentNoEscape)}
        ${idItems(counterexamples.factorAbsentEscape)}
      </ul>
    </section>
  `
}
