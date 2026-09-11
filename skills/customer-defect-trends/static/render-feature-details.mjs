import { escapeHtml } from './escape.mjs'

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

const featureRow = (row) => `<tr>
    <td>${escapeHtml(row.key)}</td>
    <td>${escapeHtml(row.summary ?? '')}</td>
    <td>${escapeHtml(row.release ?? '')}</td>
    <td>${escapeHtml(row.outcome ?? 'unresolved')}</td>
    <td class="n">${defectCount(row)}</td>
    <td class="n" data-feature-prs>${prCount(row)}</td>
    <td class="n" data-feature-churn>${escapeHtml(churnCell(row))}</td>
  </tr>`

export function renderFeatureDetails(features, state = {}) {
  if (features == null || !Array.isArray(features.rows)) return ''
  const release = selectedRelease(features, state)
  const rows = rowsFor(features, release)
  return `
    <section class="block" data-feature-details>
      <h2>Feature details</h2>
      <p class="caption">${escapeHtml(featureCaption(release, rows, (features.rows ?? []).length))}</p>
      ${releaseChips(features.releases ?? [], release)}
      <table class="mix">
        <thead>
          <tr>
            <th>Key</th>
            <th>Summary</th>
            <th>Release</th>
            <th>Escape</th>
            <th>Defects</th>
            <th>PRs</th>
            <th>Code churn</th>
          </tr>
        </thead>
        <tbody>${rows.map(featureRow).join('')}</tbody>
      </table>
    </section>
  `
}
