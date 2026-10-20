// Jira renders offsets as +0800; the evidence store requires +08:00.
export function normalizedInstant(value) {
  if (typeof value !== 'string') return null
  const iso = value.replace(/\.\d{3}(?=[+-]\d\d:?\d\d$|Z$)/, '').replace(/([+-]\d\d)(\d\d)$/, '$1:$2')
  return Number.isFinite(Date.parse(iso)) ? iso : null
}

export const epochOf = value => {
  const instant = normalizedInstant(value)
  return instant === null ? null : Date.parse(instant)
}

const UTC8_MS = 8 * 60 * 60 * 1000

// T13-03 (spec (d)): `resolvedAt` is stored as a UTC+8 instant, whatever offset Jira rendered.
export function utc8InstantOf(value) {
  const epoch = epochOf(value)
  if (epoch === null) return null
  return `${new Date(epoch + UTC8_MS).toISOString().slice(0, 19)}+08:00`
}
