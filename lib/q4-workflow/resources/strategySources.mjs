import { buildRunUsageCapture } from '../../strategy-test/costRecordingCli.mjs'

export function strategyCapture(meter) {
  return { ...buildRunUsageCapture(meter.canonical), sourceId: meter.sourceId,
    rawTotals: meter.canonical.totals, limitation: 'Run cumulative totals do not establish per-key input/output breakdown or parent capture' }
}
export function strategyUnits(meter) {
  const captured = meter.canonical.captured_keys
  const keys = [...new Set([...captured, ...meter.canonical.missing_keys])]
  return keys.map(id => ({ identity: meter.sourceId + '/' + id, sourceId: meter.sourceId, id,
    purpose: meter.purpose ?? 'unknown', attemptId: meter.attemptId ?? null,
    parentIdentity: meter.parentIdentity ?? null, provider: meter.provider, version: meter.version,
    lifecycle: 'unknown', captured: captured.includes(id), raw: meter,
    pricing: { currency: null, source: null, asOf: null },
    cost: { value: null, status: 'unknown', actualBill: false, missingClasses: ['input', 'output', 'cache_read', 'cache_creation'],
      reason: captured.includes(id) ? 'Cumulative source has no per-key rated usage' : 'Known missing usage key' } }))
}
