function hasCycle(units, identity, visiting = []) {
  if (visiting.includes(identity)) return true
  const unit = units.find(item => item.identity === identity)
  return (unit?.covers ?? []).some(child => hasCycle(units, child, [...visiting, identity]))
}
export function coverageIssues(units, counted) {
  if (units.some(unit => hasCycle(units, unit.identity))) throw new Error('INVALID_RESOURCES')
  const covered = counted.flatMap(unit => unit.covers ?? [])
  const overlap = [...new Set(covered.filter(id => covered.filter(value => value === id).length > 1))]
  const unknown = [...new Set(covered.filter(id => !units.some(unit => unit.identity === id)))]
  return [...overlap.map(id => 'Overlapping cumulative coverage: ' + id), ...unknown.map(id => 'Unmeasured component coverage: ' + id)]
}
