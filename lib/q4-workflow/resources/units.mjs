import { digestValue } from '../evidence/codec.mjs'
import { identityOf } from './contract.mjs'

export function distinctUnits(units, identity = identityOf) {
  return units.reduce((rows, unit) => {
    const key = identity(unit), previous = rows.find(item => identity(item) === key)
    if (previous && digestValue(previous) !== digestValue(unit)) throw new Error('RESOURCE_SOURCE_CONFLICT')
    return previous ? rows : [...rows, unit]
  }, [])
}
export function suppliedUnits(units) {
  return units.map(unit => ({ ...unit, identity: identityOf(unit), raw: structuredClone(unit),
    pricing: { currency: unit.amount.currency ?? null, source: unit.amount.source ?? null,
      asOf: unit.amount.asOf ?? null, pricingVersion: unit.amount.pricingVersion ?? null },
    cost: { value: unit.amount.state === 'known' ? unit.amount.value : null,
      status: unit.amount.state === 'not-applicable' ? 'not-applicable' : unit.amount.state !== 'known' ? 'unknown' :
        unit.amount.provenance === 'estimated' ? 'estimated' : unit.amount.basis === 'billed' ? 'billed' : 'calculated',
      actualBill: unit.amount.state === 'known' && unit.amount.basis === 'billed' && unit.amount.provenance !== 'estimated',
      missingClasses: [], reason: unit.amount.reason ?? null } }))
}
