// Deterministic ownership of a shared parent session's time. Pure.

const ms = (value, fallback = Number.NaN) => Number.isFinite(Date.parse(value)) ? Date.parse(value) : fallback
const startOf = (window) => ms(window.startedAt)
const endOf = (window, now) => ms(window.endedAt, now)
const activeAt = (window, at, now) => startOf(window) <= at && at < endOf(window, now)
const ownerOrder = (a, b) => startOf(b) - startOf(a) || a.owner.localeCompare(b.owner)

const mergeAdjacent = (intervals) => intervals.reduce((out, interval) => {
  const prior = out.at(-1)
  return prior?.until === interval.since
    ? [...out.slice(0, -1), { ...prior, until: interval.until }]
    : [...out, interval]
}, [])

/** The non-overlapping time intervals owned by `current` (latest-opened window, then owner path). */
export const ownedIntervals = ({ current, windows, now }) => {
  const nowMs = now.getTime()
  const from = startOf(current)
  const to = endOf(current, nowMs)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return []
  const points = [...new Set([from, to, ...windows.flatMap((window) => [startOf(window), endOf(window, nowMs)])])]
    .filter((point) => Number.isFinite(point) && point >= from && point <= to).toSorted((a, b) => a - b)
  const pieces = points.slice(0, -1).flatMap((point, i) => {
    const next = points[i + 1]
    const owner = windows.filter((window) => activeAt(window, point, nowMs)).toSorted(ownerOrder)[0]
    return owner?.owner === current.owner && next > point
      ? [{ since: new Date(point).toISOString(), until: new Date(next).toISOString() }]
      : []
  })
  return mergeAdjacent(pieces)
}
