// Cost per verified task (spec R08, AC19): only complete, reported, rated usage of
// one currency for the whole cohort (failed and shared work included) divides by V.
export function costPerVerified({ verified, usage, complete }) {
  if (verified === 0) return { state: 'unavailable', reason: 'no-verified-tasks' }
  if (!complete || usage.length === 0 || usage.some(event => event.status !== 'reported' || !event.price)) {
    return { state: 'unavailable', reason: 'prices-or-coverage-incomplete' }
  }
  const currencies = new Set(usage.map(event => event.price.currency))
  if (currencies.size !== 1) return { state: 'unavailable', reason: 'mixed-currency' }
  const total = usage.reduce((sum, event) => sum + event.amount * event.price.rate, 0)
  return { state: 'available', value: total / verified, currency: [...currencies][0], total }
}
