import { escapeHtml } from './escape.mjs'
import { renderTestMatrix } from './test-evidence/matrix.mjs'

const GLOSSARY =
  'unresolved means no Feature↔customer link yet; it is not no-known-escape.'

const selectedRelease = (features, state) =>
  state?.featureRelease ?? features.release ?? features.releases?.[0]

const rowsFor = (features, release) =>
  (features.rows ?? []).filter((row) => row.release === release)

const capturedCount = (rows) => rows.filter((row) => Number.isFinite(row.churnLoc)).length

const majorityLabel = (shown, captured) => (
  shown > 0 && captured / shown > 0.5 ? 'yes' : 'no'
)

const featureCaption = (release, rows, n) => {
  const shown = rows.length
  const captured = capturedCount(rows)
  if (!Number.isFinite(n)) return `Feature details — Jira Release ${release} · Feature census unavailable · ${GLOSSARY}`
  return `Feature details — Jira Release ${release} · ${shown}/${n} features · churn from ${captured}/${shown} with diffs (majority ${majorityLabel(shown, captured)}) · ${GLOSSARY}`
}

const releaseChip = (release, selected) =>
  `<button type="button" data-feature-release="${escapeHtml(release)}" aria-pressed="${release === selected}">${escapeHtml(release)}</button>`

const releaseChips = (releases, selected) => {
  if (!Array.isArray(releases) || releases.length === 0) return ''
  return `
    <div class="release-chips" role="group" aria-label="Feature release">
      ${releases.map((release) => releaseChip(release, selected)).join('')}
    </div>
  `
}

const defectCount = (row) => (Array.isArray(row.defectKeys) ? row.defectKeys.length : 0)

const prCount = (row) => (Array.isArray(row.prs) ? row.prs.length : 0)

const churnCell = (row) => (Number.isFinite(row.churnLoc) ? String(row.churnLoc) : '—')

const outcomeCell = (outcome) => {
  if (outcome === 'proposed-escape') return { state: 'proposed', label: 'Proposed escape' }
  if (outcome === 'escape') return { state: 'accepted', label: 'Escape' }
  if (outcome === 'no-known-escape') return { state: 'accepted', label: 'No known escape' }
  return { state: 'unknown', label: 'Unresolved' }
}

const sourceLabel = (source) => {
  if (source == null) return 'Unknown source'
  const label = source.kind === 'feature' ? 'Feature'
    : source.kind === 'defect' ? 'Defect'
      : 'Other'
  const release = source.release == null ? '' : ` · ${source.release}`
  return `${label} ${source.id}${release}`
}

const lineageStateLabel = (state) => ({
  'earlier-release': 'Earlier release',
  'same-release': 'Same release',
  'later-label': 'Later label',
  'source-release-unknown': 'Source release unknown',
  unknown: 'Unknown source',
}[state] ?? 'Unknown source')

const lineageRow = (row) => `<tr>
  <td>${escapeHtml(row.key ?? '')}</td>
  <td>${escapeHtml(row.reportBuild ?? '')}</td>
  <td>${escapeHtml(sourceLabel(row.source))}</td>
  <td data-lineage-state="${escapeHtml(row.state ?? 'unknown')}">${escapeHtml(lineageStateLabel(row.state))}</td>
</tr>`

const lineageDetails = (rows) => {
  if (!Array.isArray(rows) || rows.length === 0) return ''
  return `<section data-customer-source-lineage>
    <h3>Customer-source lineage</h3>
    <p class="caption">Source type and release label describe the recorded link; they do not establish deployment, causality, or test timing.</p>
    <table class="mix"><thead><tr><th>Customer issue</th><th>Report build</th><th>Recorded source</th><th>Source state</th></tr></thead>
    <tbody>${rows.map(lineageRow).join('')}</tbody></table>
  </section>`
}

const featureRow = (row) => {
  const outcome = outcomeCell(row.outcome)
  return `<tr>
    <td>${escapeHtml(row.key)}</td>
    <td>${escapeHtml(row.summary ?? '')}</td>
    <td>${escapeHtml(row.release ?? '')}</td>
    <td data-feature-outcome="${outcome.state}">${escapeHtml(outcome.label)}</td>
    <td class="n">${defectCount(row)}</td>
    <td class="n" data-feature-prs>${prCount(row)}</td>
    <td class="n" data-feature-churn>${escapeHtml(churnCell(row))}</td>
  </tr>`
}

const humanState = (value) => String(value ?? 'not-collected').replaceAll('-', ' ')
const featureTotal = (features) => Object.hasOwn(features, 'featureCount')
  ? features.featureCount
  : (features.rows ?? []).length

const certificationLabel = (features) => {
  const inventory = features.readiness?.inventory
  if (inventory?.certified) return 'Certified complete'
  if (inventory?.readable) return `Captured · certification unknown${inventory.reason ? ` · ${humanState(inventory.reason)}` : ''}`
  return `Unavailable · ${humanState(inventory?.reason ?? features.availability)}`
}

const evidenceLabel = (features) => {
  const evidence = features.source?.evidenceAvailability
  if (!evidence) return 'Not available'
  return `Requirements ${humanState(evidence.requirements)} · attempts ${humanState(evidence.attempts)}`
}

const breakableIdentity = (value) => (String(value ?? 'Unavailable').match(/.{1,16}/g) ?? [])
  .map(escapeHtml).join('<wbr>')

const featureMetadata = (features) => `<dl class="metrics" data-feature-source>
  <div><dt>Inventory state</dt><dd data-feature-inventory-state>${escapeHtml(humanState(features.availability))}</dd></div>
  <div><dt>Feature count</dt><dd data-feature-count>${Number.isFinite(features.featureCount) ? features.featureCount : 'Unknown'}</dd></div>
  <div><dt>Certification</dt><dd data-feature-certification>${escapeHtml(certificationLabel(features))}</dd></div>
  <div><dt>Bundle version</dt><dd data-feature-bundle-version>${escapeHtml(features.bundleVersion ?? 'Unavailable')}</dd></div>
  <div><dt>Source revision</dt><dd data-feature-source-revision>${breakableIdentity(features.source?.attributionRevision)}</dd></div>
  <div><dt>Optional evidence</dt><dd data-feature-evidence>${escapeHtml(evidenceLabel(features))}</dd></div>
</dl>`

export function renderFeatureDetails(features, state = {}) {
  if (features == null || !Array.isArray(features.rows)) return renderTestMatrix(state.testMatrix)
  const release = selectedRelease(features, state)
  const rows = rowsFor(features, release)
  return `
    <section class="block" data-feature-details data-selected-release="${escapeHtml(release)}">
      <h2>Feature details</h2>
      <p class="caption">${escapeHtml(featureCaption(release, rows, featureTotal(features)))}</p>
      ${features.availability && features.availability !== 'full-inventory'
        ? `<p data-feature-availability>${escapeHtml(features.availability.replaceAll('-', ' '))}</p>` : ''}
      ${releaseChips(features.releases ?? [], release)}
      ${featureMetadata(features)}
      <p><button type="button" class="detail-button" data-open-test-matrix data-matrix-release="${escapeHtml(release ?? '')}">Open test matrix</button></p>
      <div data-feature-table>
      <table class="mix">
        <thead>
          <tr>
            <th>Key</th>
            <th>Summary</th>
            <th>Release</th>
            <th>Accepted outcome</th>
            <th>Defects</th>
            <th>Captured PRs</th>
            <th>Code churn</th>
          </tr>
        </thead>
        <tbody>${rows.map(featureRow).join('')}</tbody>
      </table>
      </div>
      ${lineageDetails(features.customerSources)}
    </section>
    ${renderTestMatrix(state.testMatrix)}
  `
}
