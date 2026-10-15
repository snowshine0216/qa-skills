import { costUsdForCall, LLM_RATE_AUTHORITY } from '../../run-trace/metrics/rateAuthority.mjs'
import { COST_METRICS } from '../../run-trace/metrics/costMetrics.mjs'
import { foldLlmRecords } from '../../run-trace/llm.mjs'
import { currencyTotals, perAcceptedOutput } from './costProjection.mjs'
import { digestValue } from '../evidence/codec.mjs'

export function priceCall(call, meter) {
  const authority = meter.rateAuthority ?? LLM_RATE_AUTHORITY
  const pricing = { ...authority, asOf: authority.as_of, source: 'lib/run-trace/metrics/rateAuthority.mjs', policyDigest: digestValue(authority) }
  const priced = costUsdForCall(call, authority)
  const providerKnown = meter.provider?.state === 'known'
  const missingClasses = ['input', 'output', 'cache_read', 'cache_creation'].filter(key => !Number.isFinite(call.tokens?.value?.[key]))
  return { pricing, cost: { value: providerKnown ? priced.usd : null,
    status: !providerKnown || priced.usd === null ? 'unknown' : priced.status === 'exact' ? 'calculated' : 'estimated',
    actualBill: false, missingClasses,
    reason: !providerKnown ? 'Provider not observed' : priced.reason } }
}
export function projectCost(units, envelopes, complete) {
  const priced = units.filter(unit => Number.isFinite(unit.cost?.value))
  const totals = currencyTotals(units)
  const legacyMeters = envelopes.flatMap(envelope => envelope.meters.filter(meter => meter.kind !== 'strategy-test').map(meter =>
    Object.fromEntries(COST_METRICS.map(metric => [metric.id, metric.extract({ calls: foldLlmRecords(meter.records) })]))))
  const costed = units.filter(unit => unit.cost.status !== 'not-applicable')
  const full = complete && priced.length === costed.length && costed.every(unit => unit.pricing.currency && unit.cost.missingClasses.length === 0)
  return { totals, status: full ? 'complete' : 'partial',
    operationalTotals: currencyTotals(units.filter(unit => unit.purpose === 'operational')),
    setupTotals: currencyTotals(units.filter(unit => ['setup', 'tuning'].includes(unit.purpose))),
    unmeasuredUnits: units.filter(unit => !Number.isFinite(unit.cost?.value)).map(unit => unit.identity),
    legacyMeters, guaranteedFloor: false, actualBill: false, perAcceptedOutput: perAcceptedOutput(units, full, envelopes.at(-1)?.evaluation), savingClaimPermitted: false,
    limitations: ['Rated token cost is calculated or estimated, not a provider bill',
      'An estimated subtotal is not a guaranteed mathematical lower bound', 'No currency conversion or labor saving is inferred'] }
}
