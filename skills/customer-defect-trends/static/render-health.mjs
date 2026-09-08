import { escapeHtml } from './escape.mjs'

const unknown = (value) => (value == null || value === '' ? 'unknown' : String(value))

const failuresText = (failures) => {
  if (!Array.isArray(failures) || failures.length === 0) return 'none'
  return failures.map((row) => [row.source, row.status, row.reason].filter(Boolean).join(' ')).join('; ')
}

const countOf = (field, key) => field?.[key]?.count

const acceptedCount = (field) =>
  (countOf(field, 'human_accepted') ?? 0) + (countOf(field, 'auto_accepted') ?? 0)

const decisionsHtml = (decisions) => {
  if (!decisions) return ''
  const field = decisions.rca ?? decisions
  const proposed = countOf(field, 'proposed') ?? 0
  const conflicted = countOf(field, 'conflicted') ?? 0
  return `<p data-decisions>proposed ${proposed}; accepted ${acceptedCount(field)}; conflicted ${conflicted}</p>`
}

const field = (label, attr, value) =>
  `<div class="field"><dt>${escapeHtml(label)}</dt><dd data-${attr}>${escapeHtml(value)}</dd></div>`

export function renderHealth(health, decisions) {
  if (!health) return ''
  return `
    <section data-health>
      <p data-calendar-policy class="caption">${escapeHtml(health.calendarPolicyCaption ?? '')}</p>
      <dl>
        ${field('Snapshot', 'snapshot-id', unknown(health.snapshotId))}
        ${field('Review revision', 'review-revision', unknown(health.reviewRevision))}
        ${field('Refresh', 'refresh-status', unknown(health.refreshStatus))}
        ${field('Last successful refresh', 'last-refresh', unknown(health.lastSuccessfulRefreshAt))}
        ${field('Source failures', 'source-failures', failuresText(health.sourceFailures))}
      </dl>
      ${decisionsHtml(decisions)}
    </section>
  `
}
