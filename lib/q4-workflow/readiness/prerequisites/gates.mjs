import { projectCheckpoints } from './checkpoints.mjs'
const PROSPECTIVE_RECEIPTS = Object.freeze(['access', 'staffing', 'capacity', 'effort', 'lead-time', 'freeze', 'RV', 'GA', 'activation-authority'])
function dependencyGaps(gate, gates, sources, trail = []) {
  if (trail.includes(gate.id)) return ['dependency-cycle']
  return gate.dependencies.flatMap(id => {
    const dependency = gates.find(item => item.id === id)
    if (!dependency) return ['dependency-missing:' + id]
    return [...(dependency.status !== 'verified' || !dependency.receipt ? ['dependency-blocked:' + id] : []),
      ...receiptGaps(dependency, sources), ...dependency.gaps, ...dependencyGaps(dependency, gates, sources, [...trail, gate.id])]
  })
}
function receiptGaps(gate, sources) {
  const receipt = gate.receipt, source = sources.find(item => item.sourceId === receipt?.sourceId)
  if (!receipt || !source) return ['required-receipt-missing']
  return [source.status !== 'complete' || source.coverage.state !== 'complete' ? 'source-incomplete' : null,
    source.resultPresence === 'no-qualifying-events' ? 'source-empty' : null,
    source.fieldAuthority[gate.requiredReceipt] !== gate.ownerRole ? 'field-authority-mismatch' : null,
    receipt.kind !== gate.requiredReceipt || receipt.scope !== gate.scope || receipt.ownerRole !== gate.ownerRole ? 'receipt-scope-mismatch' : null,
    receipt.digest !== source.sha256 || receipt.asOf !== gate.asOf || source.asOf !== gate.asOf ? 'receipt-binding-mismatch' : null,
    receipt.review?.state !== 'accepted' || receipt.review.digest !== receipt.digest || !receipt.review.reviewedAt ? 'receipt-review-missing' : null].filter(Boolean)
}
export function projectPrerequisites(snapshot, additionalGaps = []) {
  const group = (ids, required) => {
    const gates = ids.map(id => snapshot.gates.find(gate => gate.id === id))
    const missing = required.filter(kind => !gates.some(gate => gate.requiredReceipt === kind))
      .map(id => ({ id, status: 'missing', gaps: ['required-gate-missing:' + id] }))
    const blockers = [...missing, ...gates.flatMap(gate => {
      const gaps = [...gate.gaps, ...additionalGaps, ...receiptGaps(gate, snapshot.sources), ...dependencyGaps(gate, snapshot.gates, snapshot.sources)]
      return gate.status !== 'verified' || gaps.length ? [{ id: gate.id, status: gate.status, gaps: [...new Set(gaps)] }] : []
    })]
    const evidencedBlock = gates.some(gate => gate.status === 'blocked') || blockers.some(gate => ['verified', 'missing'].includes(gate.status) || additionalGaps.length)
    return { state: blockers.length ? evidencedBlock ? 'blocked' : 'unknown' : 'hypothetical-ready', blockers }
  }
  const readiness = { prospectiveFC: group(snapshot.requiredGroups.prospectiveFC, PROSPECTIVE_RECEIPTS), comparison: group(snapshot.requiredGroups.comparison, ['baseline']) }
  return { readiness, checkpoints: projectCheckpoints(snapshot, readiness) }
}
