// Resource usage (spec R08, AC17/AC18): a shared bucket counts once, cumulative
// meter reports keep only the latest value, estimates stay separate and absent
// categories are unknown, never zero. An incomplete re-read (T11-05b, ruling L1)
// is a valueless cumulative marker that leaves its category incomplete.
const byTime = (left, right) => Date.parse(left.eventTime) - Date.parse(right.eventTime)
const usageKeyOf = event => event.usageId ?? `${event.meterId}:${event.eventTime}`
const meterCategoryOf = event => `${event.meterId}:${event.category}`
export const isIncomplete = event => event.incomplete === true
// R8 D4: a turn count stored before the recorder refused fractions; it is never rounded.
const TURN_CATEGORIES = ['turns', 'user-turns']
export const isInvalidTurns = event => TURN_CATEGORIES.includes(event.category) && event.amount !== undefined &&
  !Number.isInteger(event.amount)

// The last event per key, from events already in time order.
const latestPer = (ordered, keyOf) => [...new Map(ordered.map(event => [keyOf(event), event])).values()]

// Order first, so a later reading of a usageId or a meter always replaces an earlier one, never adds to it.
export function countedUsage(events) {
  const unique = latestPer([...events].sort(byTime), usageKeyOf).sort(byTime)
  const latestCumulative = latestPer(unique.filter(event => event.cumulative), meterCategoryOf)
  return [...unique.filter(event => !event.cumulative), ...latestCumulative]
}

const sum = (events, status) => events.filter(event => event.status === status).reduce((total, event) => total + event.amount, 0)
const unitOf = events => events.find(event => event.unit)?.unit ?? null

function categoryTotal(events) {
  if (events.some(isIncomplete)) return { amount: null, status: 'incomplete', estimated: null, unit: unitOf(events) }
  const reported = sum(events, 'reported')
  const estimated = sum(events, 'estimated')
  const status = events.some(event => event.status === 'reported') ? 'reported'
    : events.some(event => event.status === 'estimated') ? 'estimated' : 'unavailable'
  return { amount: reported, status, estimated, unit: unitOf(events) }
}

export function resourceTotals(events) {
  const counted = countedUsage(events)
  const categories = [...new Set(counted.map(event => event.category))]
  return Object.fromEntries(categories.map(category => [category, categoryTotal(counted.filter(event => event.category === category))]))
}
