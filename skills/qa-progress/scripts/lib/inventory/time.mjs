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
