// T13-03 (spec (d)): Jira evaluates JQL dates in the profile timezone, America/New_York. A UTC+8 instant is
// written as New York wall time (`YYYY-MM-DD HH:mm`, DST applied) so date boundaries in JQL are exact.
const INSTANT_WITH_OFFSET = /T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/

const NEW_YORK_PARTS = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

const isInstant = value => typeof value === 'string' && INSTANT_WITH_OFFSET.test(value) && Number.isFinite(Date.parse(value))

export function newYorkWallTime(instant) {
  if (!isInstant(instant)) throw new Error('INVALID_INSTANT')
  const part = Object.fromEntries(NEW_YORK_PARTS.formatToParts(new Date(instant)).map(({ type, value }) => [type, value]))
  return `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}`
}
