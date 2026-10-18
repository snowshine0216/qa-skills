// Resource usage (spec R08, AC17/AC18): a shared bucket counts once, cumulative
// meter reports keep only the latest value, estimates stay separate and absent
// categories are unknown, never zero.
const byTime = (left, right) => Date.parse(left.eventTime) - Date.parse(right.eventTime)

export function countedUsage(events) {
  const unique = [...new Map(events.map(event => [event.usageId ?? `${event.meterId}:${event.eventTime}`, event])).values()].sort(byTime)
  const latestCumulative = new Map(unique.filter(event => event.cumulative).map(event => [`${event.meterId}:${event.category}`, event]))
  return [...unique.filter(event => !event.cumulative), ...latestCumulative.values()]
}

const sum = (events, status) => events.filter(event => event.status === status).reduce((total, event) => total + event.amount, 0)

function categoryTotal(events) {
  const reported = sum(events, 'reported')
  const estimated = sum(events, 'estimated')
  const status = events.some(event => event.status === 'reported') ? 'reported'
    : events.some(event => event.status === 'estimated') ? 'estimated' : 'unavailable'
  return { amount: reported, status, estimated, unit: events.find(event => event.unit)?.unit ?? null }
}

export function resourceTotals(events) {
  const counted = countedUsage(events)
  const categories = [...new Set(counted.map(event => event.category))]
  return Object.fromEntries(categories.map(category => [category, categoryTotal(counted.filter(event => event.category === category))]))
}
