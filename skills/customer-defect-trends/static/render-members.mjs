import { escapeHtml } from './escape.mjs'

const idsOf = (value) => (Array.isArray(value) ? value : [])

export function membersOf(input = {}) {
  const membership = input.membership ?? {}
  return {
    metricId: input.metricId ?? membership.metricId ?? '',
    numeratorIds: idsOf(membership.numeratorIds ?? input.numeratorIds),
    denominatorIds: idsOf(membership.denominatorIds ?? input.denominatorIds),
  }
}

const list = (label, attr, ids) => `
  <h3>${escapeHtml(label)}</h3>
  <ul data-${attr}>${ids.map((id) => `<li>${escapeHtml(id)}</li>`).join('')}</ul>
`

export function renderMembers(input = {}) {
  const { metricId, numeratorIds, denominatorIds } = membersOf(input)
  return `
    <section data-members data-metric-id="${escapeHtml(metricId)}">
      <h2>${escapeHtml(metricId || 'Members')}</h2>
      ${list('Numerator', 'numerator', numeratorIds)}
      ${list('Denominator', 'denominator', denominatorIds)}
    </section>
  `
}
