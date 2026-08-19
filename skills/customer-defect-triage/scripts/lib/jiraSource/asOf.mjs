const isParseableTimestamp = (value) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value))

export function declareAsOf({ asOf, now } = {}) {
  if (asOf !== undefined) {
    if (!isParseableTimestamp(asOf)) throw new Error(`Invalid as-of snapshot timestamp: ${asOf}`)
    return asOf
  }
  const captured = typeof now === 'function' ? now() : new Date().toISOString()
  if (!isParseableTimestamp(captured)) throw new Error(`Invalid as-of snapshot timestamp: ${captured}`)
  return captured
}

export function assertRevisionWithinAsOf({ issue, asOf, issueKey }) {
  const key = issueKey ?? issue?.key
  const updated = issue?.fields?.updated
  if (!isParseableTimestamp(updated)) {
    throw new Error(`Issue ${key} is missing a valid updated timestamp for as-of snapshot ${asOf}`)
  }
  if (Date.parse(updated) > Date.parse(asOf)) {
    throw new Error(`Issue ${key} revision ${updated} crossed the as-of snapshot ${asOf}`)
  }
}
