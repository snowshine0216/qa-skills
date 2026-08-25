// PURE: first-wins ineligible username → suite-local users.js (ADR 0035, ticket 16).

const escapeJsString = (value) => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")

const rowIsIneligible = (row) => String(row?.user ?? '').trim() === 'ineligible'

const shouldIncludeIneligible = (input) => {
  if (input == null || typeof input !== 'object') return false
  if (input.includeIneligible === true) return true
  if (input.hasIneligibleUser === true) return true
  if (!Array.isArray(input.selectedTcs)) return false
  return input.selectedTcs.some(rowIsIneligible)
}

export function renderUsersJs(input) {
  if (!shouldIncludeIneligible(input)) return null
  const username = String(input.username ?? '')
  return [
    'export const ineligibleUser = {',
    `  username: '${escapeJsString(username)}',`,
    '};',
    '',
  ].join('\n')
}
