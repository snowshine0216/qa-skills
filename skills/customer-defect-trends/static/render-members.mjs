import { escapeHtml } from './escape.mjs'
import { acquisitionOf } from './metrics/presentation.mjs'

const idsOf = (value) => (Array.isArray(value) ? value : [])

export function membersOf(input = {}) {
  const membership = input.membership ?? {}
  return {
    metricId: input.metricId ?? membership.metricId ?? '',
    status: input.status ?? membership.status ?? null,
    numeratorIds: idsOf(membership.numeratorIds ?? input.numeratorIds),
    denominatorIds: idsOf(membership.denominatorIds ?? input.denominatorIds),
    readiness: input.readiness ?? membership.readiness ?? null,
    scopeDigest: input.scopeDigest ?? input.scope?.digest ?? null,
    reason: input.reason ?? null,
    pin: input.pin ?? null,
  }
}

const list = (label, attr, ids) => `
  <h3>${escapeHtml(label)} · ${ids.length}</h3>
  <ul data-${attr}>${ids.map((id) => `<li data-member-id="${escapeHtml(id)}">${escapeHtml(id)}</li>`).join('')}</ul>
`

const field = (label, value, attr) =>
  `<div class="field"><dt>${escapeHtml(label)}</dt><dd${attr ? ` ${attr}` : ''}>${escapeHtml(value ?? '—')}</dd></div>`

export function renderMembers(input = {}) {
  const members = membersOf(input)
  const acquisition = acquisitionOf({ readiness: members.readiness, status: members.status })
  const loading = members.status === 'loading'
  const errored = members.status === 'error'
  return `
    <section data-members data-metric-id="${escapeHtml(members.metricId)}" data-member-state="${escapeHtml(members.status ?? 'ready')}" data-acquisition-status="${escapeHtml(acquisition.status)}" data-next-action="${escapeHtml(acquisition.nextAction)}"${members.scopeDigest ? ` data-scope-digest="${escapeHtml(members.scopeDigest)}"` : ''}${members.pin?.release ? ` data-members-release="${escapeHtml(members.pin.release)}"` : ''}>
      <h2>${escapeHtml(members.metricId || 'Members')}</h2>
      <dl data-member-meta>
        ${field('Status', members.status ?? 'ready')}
        ${field('Acquisition', acquisition.status, `data-acquisition-status="${escapeHtml(acquisition.status)}"`)}
        ${field('Next', acquisition.nextAction, `data-next-action="${escapeHtml(acquisition.nextAction)}"`)}
        ${field('Scope', members.scopeDigest, members.scopeDigest ? `data-scope-digest="${escapeHtml(members.scopeDigest)}"` : '')}
        ${errored ? field('Reason', members.reason) : ''}
      </dl>
      ${loading ? '<p data-members-loading>Loading exact members for the selected release…</p>' : ''}
      ${errored ? `<p data-members-error role="alert">${escapeHtml(members.reason ?? 'Metric request failed.')}</p>` : ''}
      ${list('Numerator', 'numerator', members.numeratorIds)}
      ${list('Denominator', 'denominator', members.denominatorIds)}
    </section>
  `
}
