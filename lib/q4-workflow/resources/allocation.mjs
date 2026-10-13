import { coverageIssues } from './overlap.mjs'

export function allocateUnits(units, declarations, viewId) {
  const covered = [...new Set(units.flatMap(unit => unit.covers ?? []))]
  const counted = units.filter(unit => !covered.includes(unit.identity))
  const issues = [...coverageIssues(units, counted), ...counted.flatMap(unit => {
    const declaration = declarations.find(item => item.identity === unit.identity)
    return unit.shared && !declaration ? ['Missing allocation: ' + unit.identity] :
      viewId && !declaration?.shares.some(item => item.viewId === viewId) ? ['Unallocated view: ' + unit.identity] : []
  })]
  const selected = counted.map(unit => {
    const declaration = declarations.find(item => item.identity === unit.identity)
    const share = viewId ? declaration?.shares.find(item => item.viewId === viewId)?.share : 1
    return { ...unit, allocationShare: share ?? null,
      cost: { ...unit.cost, value: share === undefined || unit.cost.value === null ? null : unit.cost.value * share } }
  })
  return { counted: selected, covered, issues, viewId: viewId ?? null }
}
