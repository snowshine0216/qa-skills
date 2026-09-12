function frozenCopy(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(frozenCopy))
  if (value == null || typeof value !== 'object') return value
  return Object.freeze(Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, frozenCopy(item)]),
  ))
}

const frozenRows = (rows) => frozenCopy(rows ?? [])

export function buildRequirementLedger({ applicability = {}, scenarios = [] } = {}) {
  return Object.freeze({
    status: applicability.status ?? 'unknown',
    planIdentity: applicability.selectedIdentity ? frozenCopy(applicability.selectedIdentity) : null,
    requirements: frozenRows(scenarios),
  })
}

export function buildAttemptLedger({ execution = {} } = {}) {
  return Object.freeze({
    status: execution.status ?? 'unknown',
    attempts: frozenRows(execution.attempts),
    rejected: frozenRows(execution.rejected),
  })
}
