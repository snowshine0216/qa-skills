// Field ids discovered by name from /rest/api/3/field (SPEC-jira-github-reader §Behavior). Pure.
// A missing field gives a null id and a FIELD_NOT_FOUND note; dependent facts become null.
export const FIELD_NAMES = Object.freeze({ qaOwner: 'QA Owner', affectedCustomers: 'Affected Customers', regression: 'Regression' })

const idOf = (list, name) => list.find((field) => field && field.name === name && typeof field.id === 'string')?.id ?? null

export const discoverFields = (list) => {
  if (!Array.isArray(list)) return { ok: false, reason: 'MALFORMED_FIELDS' }
  const ids = Object.fromEntries(Object.entries(FIELD_NAMES).map(([slot, name]) => [slot, idOf(list, name)]))
  const notes = Object.entries(ids).filter(([, id]) => !id).map(([slot]) => ({ code: 'FIELD_NOT_FOUND', field: FIELD_NAMES[slot] }))
  return { ok: true, ids, notes }
}

export const cfNumber = (id) => (typeof id === 'string' ? /^customfield_(\d+)$/.exec(id)?.[1] ?? null : null)
