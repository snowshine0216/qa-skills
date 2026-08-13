const instantMs = (value) => {
  if (typeof value !== 'string' || !value) return NaN
  return Date.parse(value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'))
}

export const toRfc3339Z = (value) => {
  const parsed = instantMs(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
}

export const atOrBeforeCutoff = (timestamp, cutoff) => {
  if (!timestamp) return true
  const instant = instantMs(timestamp)
  const limit = instantMs(cutoff)
  return Number.isFinite(instant) && Number.isFinite(limit) && instant <= limit
}

export const before = (left, right) => {
  const start = instantMs(left)
  const end = instantMs(right)
  return Number.isFinite(start) && Number.isFinite(end) && start < end
}

export const notAfter = (left, right) => {
  const start = instantMs(left)
  const end = instantMs(right)
  return Number.isFinite(start) && Number.isFinite(end) && start <= end
}
