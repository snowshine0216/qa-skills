import { digestValue } from '../evidence/codec.mjs'
import { requireValue, unique, meaningful, actualInstant, sourcedValue } from './values.mjs'
export function reconcileSources(snapshot, currentSources) {
  if (currentSources === undefined) return { state: 'supplied-snapshot-only', gaps: [],
    limitation: 'No upstream freshness or actual principal check is performed' }
  unique(currentSources, 'sourceId')
  currentSources.forEach(source => {
    sourcedValue(source.asOf, actualInstant)
    sourcedValue(source.version, meaningful)
    sourcedValue(source.sha256, value => /^[a-f0-9]{64}$/.test(value))
    requireValue(snapshot.sources.some(item => item.sourceId === source.sourceId) &&
      ['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable'].includes(source.status))
  })
  const gaps = snapshot.sources.flatMap(source => {
    const current = currentSources.find(item => item.sourceId === source.sourceId)
    if (!current) return [`source-receipt-missing:${source.sourceId}`]
    return ['sha256', 'asOf', 'version', 'status'].filter(key => digestValue(current[key]) !== digestValue(source[key])).map(key => `source-drift:${source.sourceId}:${key}`)
  })
  return { state: gaps.length ? 'required' : 'matched-supplied-receipts', gaps,
    limitation: 'Reconciliation compares explicitly supplied metadata, not a live source acquisition' }
}
