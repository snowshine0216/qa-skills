import { automationSummary } from '../review/automation.mjs'
import { reviewItems } from '../review/items.mjs'
import { dailyHealth } from './health.mjs'
import { featureStream } from './feature.mjs'
const names = { rtt: 'RTT verification', 'script-fix': 'Script fix', rca: 'RCA', 'feature-testing': 'Feature testing' }
const unavailable = id => ({ id, name: names[id], state: 'unavailable', handled: null, succeeded: null, failed: null,
  blocked: null, inProgress: null, quality: 'Source unavailable', details: [], trend: null })
const detailOf = item => ({ time: item.time, item: item.key, outcome: item.outcome === 'pass' ? 'succeeded' : item.outcome,
  reason: item.code ?? '', note: item.note ?? '' })
function rttStream(collection) {
  const base = unavailable('rtt')
  const sourceIds = ['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked']
  const sources = collection.sources.filter(source => sourceIds.includes(source.id))
  const items = [...new Map(collection.observations.filter(item => item.kind === 'ai-verify').map(item => [item.key, item])).values()]
  const complete = sourceIds.every(id => sources.some(source => source.id === id && source.state === 'complete'))
  if (!complete) return { ...base, state: sources.length ? 'partial' : 'unavailable', details: items.map(detailOf),
    quality: 'Outcome coverage incomplete; totals unavailable' }
  return { ...base, state: 'complete', handled: items.length, succeeded: items.filter(item => item.outcome === 'pass').length,
    failed: items.filter(item => item.outcome === 'failed').length, blocked: items.filter(item => item.outcome === 'blocked').length,
    inProgress: 0, quality: 'Recorded verification outcomes', details: items.map(detailOf) }
}
export function dailyModel({ input, window, collection, confirmation }) {
  const streams = Object.keys(names).map(id => id === 'rtt' ? rttStream(collection) :
    id === 'feature-testing' ? featureStream(collection, unavailable(id)) : unavailable(id))
  const health = dailyHealth(collection)
  const items = reviewItems(collection)
  return { schema: 'qa-progress-daily/v1', runId: input.runId, window, generatedAt: window.end, status: 'partial',
    items, automationSummary: automationSummary(items), streams, rca: { added: null, funnel: null, state: 'unavailable' },
    ...health, gaps: [...health.gaps, ...streams.flatMap(stream => stream.gaps ?? [])],
    confirmation, provenance: collection.provenance ?? [],
    scheduledAt: input.scheduledAt ?? null, late: input.scheduledAt ? Date.parse(input.now) > Date.parse(input.scheduledAt) : false }
}
