function nextRecord(unit, prior, paths) {
  const maxAttempt = prior?.max_attempt ?? prior?.attempt ?? 0
  if (unit.excluded) return {
    scenario_id: unit.id, title: unit.title, source_digest: unit.sourceDigest,
    status: 'excluded', exclusion_reason: unit.exclusionReason,
    attempt: maxAttempt, max_attempt: maxAttempt,
  }
  const unchanged = prior?.source_digest === unit.sourceDigest
  if (unchanged && prior?.status === 'tombstoned') return {
    ...prior, title: unit.title, status: prior.tombstoned_status ?? 'pending',
    tombstoned_status: undefined,
  }
  if (unchanged) return { ...prior, title: unit.title, max_attempt: maxAttempt }
  const attempt = maxAttempt + 1
  return {
    scenario_id: unit.id, title: unit.title, source_digest: unit.sourceDigest,
    status: 'pending', attempt, max_attempt: attempt,
    output_file: paths.outputFile(unit.id, attempt),
  }
}

export function reconcileUnits(units, priorUnits = [], paths) {
  const prior = new Map(priorUnits.map((unit) => [unit.scenario_id, unit]))
  const currentIds = new Set(units.map((unit) => unit.id))
  const current = units.map((unit) => nextRecord(unit, prior.get(unit.id), paths))
  const tombstones = priorUnits.filter((unit) => !currentIds.has(unit.scenario_id)).map((unit) => ({
    ...unit, status: 'tombstoned', tombstoned_status: unit.status === 'tombstoned'
      ? unit.tombstoned_status : unit.status,
    max_attempt: unit.max_attempt ?? unit.attempt ?? 0,
  }))
  return [...current, ...tombstones]
}

export function tally(records) {
  const visible = records.filter((record) => record.status !== 'tombstoned')
  const base = { total: visible.length, pending: 0, pass: 0, fail: 0, blocked: 0, excluded: 0 }
  return visible.reduce((counts, record) => ({
    ...counts, [record.status]: (counts[record.status] ?? 0) + 1,
  }), base)
}

export function selectUnits(units, scenario) {
  if (!scenario) return units
  const selected = units.filter((unit) => unit.id === scenario)
  if (selected.length === 0) throw new Error(`EDITED_PLAN_SCENARIO_NOT_FOUND: ${scenario}`)
  return selected
}
