// Pure: ordered unique fixture names for one execution unit from a coverage
// manifest. Join order: checks.unit_id, else checks.check_id ∈ unit.check_ids,
// else a unique fixture_groups (surface, mode) name. Never throws; never mutates.

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function uniquePresentNames(names) {
  return [...new Set(names.filter((name) => typeof name === 'string' && name.length > 0))]
}

function namesFromChecks(checks) {
  return uniquePresentNames(checks.map((check) => check?.fixture_name))
}

function findExecutionUnit(manifest, unitId) {
  return asArray(manifest?.execution_units).find((unit) => (unit.unit_id ?? unit.id) === unitId)
}

function namesFromCheckIds({ checks, unit }) {
  const checkIds = new Set(asArray(unit?.check_ids))
  if (checkIds.size === 0) return []
  return namesFromChecks(checks.filter((check) => checkIds.has(check?.check_id)))
}

function namesFromUniqueGroup({ groups, unit }) {
  if (!unit) return []
  const matching = asArray(groups).filter((group) => group?.surface === unit.surface && group?.mode === unit.mode)
  const names = uniquePresentNames(matching.map((group) => group?.fixture))
  return names.length === 1 ? names : []
}

export function fixtureNamesForUnit({ manifest, unitId } = {}) {
  const checks = asArray(manifest?.checks)
  const fromUnitId = namesFromChecks(checks.filter((check) => check?.unit_id === unitId))
  if (fromUnitId.length > 0) return fromUnitId
  const unit = findExecutionUnit(manifest, unitId)
  const fromCheckIds = namesFromCheckIds({ checks, unit })
  if (fromCheckIds.length > 0) return fromCheckIds
  return namesFromUniqueGroup({ groups: manifest?.fixture_groups, unit })
}

export function withManifestUses(parsed, manifest) {
  if ((parsed?.uses ?? []).length > 0) return parsed
  return { ...parsed, uses: fixtureNamesForUnit({ manifest, unitId: parsed?.id }) }
}
