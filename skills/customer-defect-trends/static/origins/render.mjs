import { escapeHtml } from '../escape.mjs'
import { renderOriginMatrix } from './matrix.mjs'

const countText = (value) => (value == null ? '—' : String(value))
const SANITIZED_ENTITIES = Object.freeze({
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"',
})
const summaryText = value => escapeHtml(String(value || '—').replace(
  /&(amp|lt|gt|quot);/g, entity => SANITIZED_ENTITIES[entity],
))

const chip = (attr, value, label, pressed) =>
  `<button type="button" ${attr}="${escapeHtml(value)}" aria-pressed="${pressed}">${escapeHtml(label)}</button>`

const reportChips = (origins, selected) => {
  const columns = origins?.matrix?.columns ?? []
  const tokens = [
    { value: '', label: 'All' },
    ...columns.map((column) => ({
      value: column.state === 'unknown' ? 'unknown' : (column.value ?? 'unknown'),
      label: column.state === 'unknown' ? 'unknown' : String(column.value),
    })),
  ]
  const seen = new Set()
  const unique = tokens.filter((token) => !seen.has(token.value) && seen.add(token.value))
  const current = selected ?? ''
  return `
    <p class="caption">Customer report-build</p>
    <div class="release-chips" role="group" aria-label="Customer report-build">
      ${unique.map((token) => chip('data-report-build-choice', token.value, token.label, token.value === current)).join('')}
    </div>
  `
}

const featureChips = (releases, selected) => {
  if (!Array.isArray(releases) || releases.length === 0) return ''
  return `
    <p class="caption">Feature release</p>
    <div class="release-chips" role="group" aria-label="Feature release">
      ${releases.map((release) => chip('data-feature-release', release, release, release === selected)).join('')}
    </div>
  `
}

const bucketButton = (bucket, selected) => {
  const count = bucket.count == null ? '—' : String(bucket.count)
  return `<button type="button" data-origin-bucket="${escapeHtml(bucket.id)}" aria-pressed="${selected === bucket.id}">
    <span>${escapeHtml(bucket.label ?? bucket.id)}</span>
    <span class="n">${escapeHtml(count)}</span>
  </button>`
}

const memberRow = (row) => `
  <tr>
    <td><button type="button" data-origin-member-key="${escapeHtml(row.key ?? '')}">${escapeHtml(row.key ?? '')}</button></td>
    <td>${summaryText(row.summary)}</td>
    <td>${escapeHtml(row.reportBuild ?? '—')}</td>
    <td>${escapeHtml(row.source?.release ?? row.originState ?? '—')}</td>
  </tr>
`

export function renderOriginDrawer(drawer = {}) {
  const hidden = drawer.open ? '' : ' hidden'
  return `
    <aside data-origin-drawer data-open="${drawer.open === true}" role="dialog" aria-modal="true" aria-label="Origin members"${hidden}>
      <button type="button" data-origin-drawer-close>Close</button>
      <h2>Origin members</h2>
      <table data-origin-members>
        <thead><tr><th>Key</th><th>Summary</th><th>Report-build</th><th>Source</th></tr></thead>
        <tbody>${(drawer.rows ?? []).map(memberRow).join('')}</tbody>
      </table>
    </aside>
  `
}

export function renderPinnedCase(state = {}) {
  const row = state.casePreview
  const status = state.caseStatus?.kind
  if (status === 'error') {
    return `<section data-investigation><p data-case-missing role="alert">${escapeHtml(state.caseStatus.message ?? 'Case not found.')}</p>
      <button type="button" data-back-to-origins>Back to origins</button></section>`
  }
  if (row == null) {
    return `<section data-investigation><p class="caption">Select an origin member to inspect the pinned preview.</p></section>`
  }
  return `
    <section data-investigation>
      <article data-pinned-case data-case-key="${escapeHtml(row.key ?? '')}">
        <h2>${escapeHtml(row.key ?? '')}</h2>
        <dl>
          <div class="field"><dt>Summary</dt><dd>${summaryText(row.summary)}</dd></div>
          <div class="field"><dt>Report-build</dt><dd>${escapeHtml(row.reportBuild ?? '—')}</dd></div>
          <div class="field"><dt>Source</dt><dd>${escapeHtml(row.source ? `${row.source.kind} ${row.source.id} ${row.source.release ?? ''}` : '—')}</dd></div>
        </dl>
        <p data-dossier-not-collected>Dossier not collected. Full investigation evidence has not been collected for this case.</p>
      </article>
      <button type="button" data-back-to-origins>Back to origins</button>
    </section>
  `
}

export function renderOrigins({ origins = null, state = {}, releases = [] } = {}) {
  const counts = origins?.counts ?? {}
  const buckets = origins?.buckets ?? []
  return `
    <section data-origins>
      <h2>Customer origins</h2>
      <p class="caption">Report-build scopes this customer cohort. Feature release chooses an independently versioned inventory and does not change these counts.</p>
      ${reportChips(origins, state.reportBuild ?? '')}
      ${featureChips(releases, state.featureRelease)}
      <p class="caption">Selected customer population</p>
      <p data-origin-population>${escapeHtml(countText(counts.population))}</p>
      <p class="caption">Reviewed ${escapeHtml(countText(counts.reviewed))} · known origin ${escapeHtml(countText(counts.knownOrigin))} · unknown ${escapeHtml(countText(counts.unknownOrigin))}</p>
      <div data-origin-buckets role="group" aria-label="Origin buckets">
        ${buckets.map((bucket) => bucketButton(bucket, state.origin)).join('')}
      </div>
      ${renderOriginMatrix(origins?.matrix, {
        sourceRelease: state.sourceRelease,
        reportBuild: state.reportBuild,
      })}
    </section>
  `
}
