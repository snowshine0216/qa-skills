import { identityOf } from './contract.mjs'

function totals(entries) {
  const known = entries.filter(entry => entry.minutes.state === 'known')
  const estimated = known.filter(entry => ['estimated', 'recalled'].includes(entry.minutes.provenance))
  const measured = known.filter(entry => ['observed', 'manual-log'].includes(entry.minutes.provenance))
  return { personMinutes: known.length ? known.reduce((sum, entry) => sum + entry.minutes.value, 0) : null,
    measurement: !known.length ? entries.length && entries.every(entry => entry.minutes.state === 'not-applicable') ? 'not-applicable' : 'unknown' :
      measured.length === known.length ? 'measured' : estimated.length === known.length ? 'estimated' : measured.length || estimated.length ? 'mixed' : 'unknown' }
}
function burdens(entries) {
  return entries.filter(entry => entry.burden).map(entry => {
    const targetMinutes = entry.burden === 'routine-closeout' ? 2 : 10
    const measured = entry.minutes.state === 'known' && ['observed', 'manual-log'].includes(entry.minutes.provenance)
    return { identity: identityOf(entry), kind: entry.burden,
      minutes: entry.minutes.state === 'known' ? entry.minutes.value : null, targetMinutes,
      assessment: !measured ? 'unverified' : entry.minutes.value > targetMinutes ? 'over-target' : 'within-target', waiver: false }
  })
}
export function projectEffort(entries, complete) {
  const summary = totals(entries)
  const actors = [...new Set(entries.map(entry => entry.actor))].map(actor => ({ actor,
    ...totals(entries.filter(entry => entry.actor === actor)) }))
  const categories = [...new Set(entries.map(entry => entry.category))].map(category => ({ category,
    ...totals(entries.filter(entry => entry.category === category)) }))
  return { entries, ...summary, status: complete && entries.every(entry => entry.minutes.state !== 'unknown') ? 'complete' : 'partial',
    actors, categories, burdens: burdens(entries), savingClaimPermitted: false }
}
