// T13-03 (spec (d)): Jira evaluates JQL dates in the profile timezone, America/New_York. A UTC+8 instant is
// written as New York wall time (`YYYY-MM-DD HH:mm`, DST applied) so date boundaries in JQL are exact.
const INSTANT_WITH_OFFSET = /T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/
const HOUR_MS = 60 * 60 * 1000

const NEW_YORK_PARTS = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

const isInstant = value => typeof value === 'string' && INSTANT_WITH_OFFSET.test(value) && Number.isFinite(Date.parse(value))

function wallPartsOf(epochMs) {
  const parts = Object.fromEntries(NEW_YORK_PARTS.formatToParts(new Date(epochMs)).map(({ type, value }) => [type, value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: parts.hour, minute: parts.minute }
}

const epochOf = instant => {
  if (!isInstant(instant)) throw new Error('INVALID_INSTANT')
  return Date.parse(instant)
}

const wallTextOf = ({ date, hour, minute }) => `${date} ${hour}:${minute}`

export const newYorkWallTime = instant => wallTextOf(wallPartsOf(epochOf(instant)))

// The DST end repeats one wall hour: the same wall hour an hour earlier or later means the instant is inside it.
function isRepeatedHour(epochMs) {
  const { date, hour } = wallPartsOf(epochMs)
  return [epochMs - HOUR_MS, epochMs + HOUR_MS].map(wallPartsOf).some(other => other.date === date && other.hour === hour)
}

// R10: a lower bound inside the repeated hour (11-01 01:00–01:59) is written as the minute before that hour, so a
// JQL `>=`/`AFTER` bound never skips the hour's first pass.
export function newYorkLowerBound(instant) {
  const epochMs = epochOf(instant)
  if (!isRepeatedHour(epochMs)) return newYorkWallTime(instant)
  const { date, hour } = wallPartsOf(epochMs)
  return wallTextOf({ date, hour: String(Number(hour) - 1).padStart(2, '0'), minute: '59' })
}

const WALL_TEXT = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/

// Pure inverse of `newYorkWallTime`: the epoch ms a New York wall minute names, or null when it names none (the
// skipped DST hour) or is malformed. In the repeated hour the later instant is returned, so a lower bound read
// back from JQL never claims more time than the query covered.
export function newYorkWallInstant(wall) {
  const parts = typeof wall === 'string' ? WALL_TEXT.exec(wall) : null
  if (!parts) return null
  const asUtc = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), Number(parts[4]), Number(parts[5]))
  const matches = [4, 5].map(hours => asUtc + hours * HOUR_MS).filter(epochMs => wallTextOf(wallPartsOf(epochMs)) === wall)
  return matches.length ? Math.max(...matches) : null
}
