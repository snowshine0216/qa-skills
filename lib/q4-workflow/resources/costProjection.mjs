export function currencyTotals(units) {
  const priced = units.filter(unit => Number.isFinite(unit.cost?.value) && unit.pricing.currency)
  return [...new Set(priced.map(unit => unit.pricing.currency))].map(currency => ({ currency,
    value: priced.filter(unit => unit.pricing.currency === currency).reduce((sum, unit) => sum + unit.cost.value, 0) }))
}
export function perAcceptedOutput(units, complete, evaluation) {
  const count = new Set(evaluation?.acceptedOutputIds ?? []).size
  if (!complete || !count || evaluation?.followUp !== 'complete' || !evaluation.outputUnit || !evaluation.arm || !evaluation.scenario) return null
  const operational = units.filter(unit => unit.purpose === 'operational' && unit.cost.status !== 'not-applicable')
  if (!operational.length || units.some(unit => !['operational', 'setup', 'tuning'].includes(unit.purpose))) return null
  const kinds = [...new Set(operational.map(unit => unit.cost.status))]
  const measurement = kinds.length === 1 ? kinds[0] : 'mixed'
  return currencyTotals(operational).map(total => ({ ...total, value: total.value / count, denominator: count, measurement }))
}
