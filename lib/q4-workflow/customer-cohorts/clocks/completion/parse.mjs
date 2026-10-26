export const MS_PER_DAY = 86400000

export const parseClock = (value) => {
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

export const isIsoLike = (value) => parseClock(value) !== null

export function elapsedDays(start, end) {
  const startMs = parseClock(start)
  const endMs = parseClock(end)
  if (startMs === null || endMs === null) return null
  return (endMs - startMs) / MS_PER_DAY
}
