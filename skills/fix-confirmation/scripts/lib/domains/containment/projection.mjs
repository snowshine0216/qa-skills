import { classifyFix } from '../../../../../fix-tracker/scripts/lib/model.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { hasOwningCorrelation } from './correlation.mjs'
import { bindContainment } from './binding.mjs'

function delivery(fix, asOf) {
  if (!hasOwningCorrelation(fix.resolved)) return { state: 'unknown', reason: 'Unverified owning route correlation',
    authority: 'fix-tracker', behavioralSuccess: false }
  const classification = classifyFix(fix.resolved, asOf, { autoStallHours: 24, stallHours: 24 })
  return { state: classification.column === 'built' ? 'built' : 'not-built', authority: 'fix-tracker',
    behavioralSuccess: false, classification }
}

function projectFix(fix, source, input) {
  const routeDelivery = source.receipt.kind === 'fix-tracker' && ['complete', 'partial'].includes(source.receipt.status) ?
    delivery(fix, source.receipt.asOf) : { state: 'unknown', reason: 'Non-owning or unreadable containment source',
      authority: 'fix-tracker', behavioralSuccess: false }
  const binding = bindContainment(fix, input, source.receipt)
  const usable = binding.state === 'known' || (binding.state === 'unknown' && routeDelivery.state === 'not-built')
  return { ...fix, binding, routeDelivery, delivery: usable ? routeDelivery :
    { state: 'unknown', reason: routeDelivery.reason ?? binding.reason ?? 'Containment does not apply to this work',
      authority: 'fix-tracker', behavioralSuccess: false } }
}

function projectRoot(id, source, input) {
  const records = source.fixes.filter(fix => fix.id === id)
  const distinct = records.filter((record, index) => records.findIndex(other => digestValue(other) === digestValue(record)) === index)
  if (distinct.length === 1) return projectFix(distinct[0], source, input)
  const reason = 'Conflicting source snapshots for the same tracked root PR'
  return { id, competingRecords: distinct, binding: { state: 'conflict', reason },
    delivery: { state: 'unknown', reason, authority: 'fix-tracker', behavioralSuccess: false } }
}

export function projectContainment(source, input) {
  return { ...source, schema: 'fc-containment/v1', sourceSnapshot: source, sourceDigest: digestValue(source),
    missingFixes: [...new Set(input.trackedFixes ?? [])]
    .filter(id => !source.fixes.some(fix => fix.id === id)),
    fixes: [...new Set(source.fixes.map(fix => fix.id))].map(id => projectRoot(id, source, input)) }
}
