import { escapeHtml } from '../escape.mjs'

const ORIGIN_BUCKETS = new Set([
  'earlier-release', 'same-release', 'later-label', 'source-release-unknown', 'unknown',
])
const CONTEXT_FIELDS = [
  'snapshotId', 'reviewRevision', 'lineageRevision', 'featureRelease',
  'bundleVersion', 'caseRevision', 'definitionVersion',
]

const validContext = (value) => value != null && typeof value === 'object'
  && CONTEXT_FIELDS.every((field) => Object.hasOwn(value, field))

function originFilter(observation) {
  const origin = observation?.scope?.origin
  if (!ORIGIN_BUCKETS.has(origin)) return null
  const unknown = observation.scope?.reportBuildState === 'unknown'
  return { origin, reportBuild: unknown ? 'unknown' : (observation.scope?.reportBuild ?? '') }
}

function contributorItems(ids) {
  return (ids ?? []).map((id) => (
    `<li><button type="button" data-observation-contributor="${escapeHtml(id)}">${escapeHtml(id)}</button></li>`
  )).join('')
}

function limitationItems(limitations) {
  return (limitations ?? []).map((row) => `<li>${escapeHtml(row)}</li>`).join('')
}

function observationAttrs(observation, filter) {
  const attrs = [`data-source-observation="${escapeHtml(observation.id ?? '')}"`]
  if (filter) {
    attrs.push(`data-observation-origin="${escapeHtml(filter.origin)}"`)
    if (filter.reportBuild) attrs.push(`data-observation-report-build="${escapeHtml(filter.reportBuild)}"`)
  }
  if (validContext(observation.context)) {
    attrs.push(`data-observation-context="${escapeHtml(JSON.stringify(observation.context))}"`)
  }
  return attrs.join(' ')
}

function observationRow(observation) {
  const filter = originFilter(observation)
  const unavailable = observation.status === 'unavailable'
    ? `<p data-observation-unavailable>${escapeHtml(observation.reason ?? 'unavailable')}</p>`
    : ''
  return `
    <article ${observationAttrs(observation, filter)}>
      <h3>Source observation</h3>
      ${unavailable}
      <p class="caption">Supported ${escapeHtml(String(observation.supportedCount ?? 0))} · unknown ${escapeHtml(String(observation.unknownCount ?? 0))} · total <span data-observation-total>${escapeHtml(String(observation.total ?? '—'))}</span> · known origin ${escapeHtml(String(observation.knownOrigin ?? '—'))} · reviewed ${escapeHtml(String(observation.reviewed ?? '—'))}</p>
      <ul data-observation-contributors>${contributorItems(observation.contributorIds)}</ul>
      <ul data-observation-limitations>${limitationItems(observation.limitations)}</ul>
    </article>
  `
}

export function renderSourceObservations(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return ''
  return `
    <section class="block" data-source-observations>
      <h2>Source observations</h2>
      <p class="caption">Descriptive origin membership. These rows are not association claims.</p>
      ${rows.map(observationRow).join('')}
    </section>
  `
}

export function observationDestination(target) {
  const node = target?.closest?.('[data-source-observation]')
  if (!node) return null
  const origin = node.getAttribute('data-observation-origin')
  const encodedContext = node.getAttribute('data-observation-context')
  let originContext = null
  try { originContext = JSON.parse(encodedContext) } catch { return { limited: true } }
  if (!origin || !validContext(originContext)) return { limited: true }
  return {
    view: 'origins',
    origin,
    sourceRelease: null,
    reportBuild: node.getAttribute('data-observation-report-build') || null,
    originContext,
  }
}
