import { foldLlmRecords, attachVerdicts } from '../../run-trace/llm.mjs'
import { strategyUnits } from './strategySources.mjs'
import { priceCall } from './cost.mjs'

export function meterUnits(meters) {
  return meters.flatMap(meter => meter.kind === 'strategy-test' ? strategyUnits(meter) : attachVerdicts(foldLlmRecords(meter.records), meter.records.filter(record => record.kind === 'gate')).map(call => ({
    identity: meter.sourceId + '/' + call.call_id, sourceId: meter.sourceId, id: call.call_id,
    purpose: meter.purpose ?? 'unknown', parentIdentity: meter.parentIdentity ?? null,
    attemptId: call.stage + '::' + call.attempt, lifecycle: call.lifecycle,
    provider: meter.provider, version: meter.version, call, raw: meter, ...priceCall(call, meter),
  })))
}
