// Pure: deterministic, exhaustive, non-waivable structural gate between the immutable
// coverage_execution_manifest.json (Task 3) and its v2 Markdown projection (Task 4).
// ADR 0024 decision 1 says test_progress.md is "a validated human-readable projection;
// planner prose may enrich actions and oracles but cannot originate or rename contract
// entries." This module is that validation — nothing here is a matter of taste, so
// every violation it reports is a hard fail (decision 10: "no waiver can override
// structural failure, a missing fixture, invalid dependency, or unresolved oracle").
//
// Rendering parity: `expectedFixtureLine`/`expectedDependsOnLine` below intentionally
// mirror test-plan/progressScaffold.mjs's private `formatFixtureLine`/
// `formatDependsOnLine` — the validator recomputes
// the expected projection independently rather than importing the renderer, so a bug in
// the renderer and a bug in the validator can never silently cancel out.

// Pure: the distinct fixture name(s) bound to a unit's checks, comma-joined in
// first-bound order, or '(none)' — same algorithm as progressScaffold.mjs's
// formatFixtureLine.
function expectedFixtureLine(checks) {
  const names = [...new Set(checks.map((c) => c.fixture_name).filter(Boolean))]
  return names.length > 0 ? names.join(', ') : '(none)'
}

// Pure: every dependency edge whose `to` is this unit, rendered `<from> (<type>)` and
// comma-joined, or '(none)' — same algorithm as progressScaffold.mjs's formatDependsOnLine.
function expectedDependsOnLine(unitId, dependencies) {
  const deps = dependencies.filter((d) => d.to === unitId)
  return deps.length > 0 ? deps.map((d) => `${d.from} (${d.type})`).join(', ') : '(none)'
}

// Pure: violations for one browser execution unit against its parsed Markdown section.
// A missing unit short-circuits the rest — there is nothing to compare fixture/checks/
// deps against once the section itself does not exist.
function validateUnit(unit, scenario, unitChecks, dependencies) {
  if (!scenario) {
    return [{ kind: 'missing_unit', detail: { unit_id: unit.id } }]
  }

  const parsedCheckIds = new Set((scenario.checks || []).map((c) => c.check_id))
  const checkViolations = unitChecks
    .filter((check) => !parsedCheckIds.has(check.check_id))
    .map((check) => ({ kind: 'missing_check', detail: { unit_id: unit.id, check_id: check.check_id } }))

  const expectedFixture = expectedFixtureLine(unitChecks)
  const actualFixture = (scenario.fixture || '').trim() || '(none)'
  const fixtureViolations = expectedFixture === actualFixture
    ? []
    : [{ kind: 'wrong_fixture', detail: { unit_id: unit.id, expected: expectedFixture, actual: actualFixture } }]

  const expectedDeps = expectedDependsOnLine(unit.id, dependencies)
  const actualDeps = (scenario.depends_on || '').trim() || '(none)'
  const depViolations = expectedDeps === actualDeps
    ? []
    : [{ kind: 'bad_dependency', detail: { unit_id: unit.id, expected: expectedDeps, actual: actualDeps } }]

  return [...checkViolations, ...fixtureViolations, ...depViolations]
}

// Pure: the two numeric counts the projection's own Status Summary is derived from —
// unit sections and total checks — against the manifest's expected_counts.
function validateCounts(manifest, parsedTestProgress) {
  const scenarios = parsedTestProgress?.scenarios || []
  const expectedUnits = manifest?.expected_counts?.browser_units ?? 0
  const actualUnits = scenarios.length
  const expectedChecks = manifest?.expected_counts?.checks ?? 0
  const actualChecks = scenarios.reduce((sum, s) => sum + (s.checks || []).length, 0)

  const violations = []
  if (actualUnits !== expectedUnits) {
    violations.push({ kind: 'count_mismatch', detail: { of: 'browser_units', expected: expectedUnits, actual: actualUnits } })
  }
  if (actualChecks !== expectedChecks) {
    violations.push({ kind: 'count_mismatch', detail: { of: 'checks', expected: expectedChecks, actual: actualChecks } })
  }
  return violations
}

// Pure: every source scenario backing at least one browser unit must declare a
// non-empty oracle (`steps[].expected`) in the ORIGINAL QA plan. A scenario with no
// observable expectation anywhere gives a check nothing to assert against, no matter
// how well-formed its Markdown projection looks.
function validateOracles(manifest, sourceScenariosById) {
  const sourceIds = new Set(
    (manifest?.execution_units || [])
      .filter((u) => u.kind === 'browser')
      .map((u) => u.source_scenario_id),
  )
  return [...sourceIds].flatMap((sourceId) => {
    const scenario = sourceScenariosById.get(sourceId)
    const hasOracle = (scenario?.steps || []).some((step) => (step.expected || '').trim().length > 0)
    return hasOracle ? [] : [{ kind: 'unresolved_oracle', detail: { source_scenario_id: sourceId } }]
  })
}

// Pure: the projection must never contain a unit or check id the manifest does not
// own (planner "cannot originate or rename contract entries" — ADR 0024 decision 1),
// and a check_id must never appear twice across the whole document.
function validateParity(manifest, parsedTestProgress) {
  const manifestUnitIds = new Set(
    (manifest?.execution_units || []).filter((u) => u.kind === 'browser').map((u) => u.id),
  )
  const manifestCheckIds = new Set((manifest?.checks || []).map((c) => c.check_id))
  const scenarios = parsedTestProgress?.scenarios || []

  const seenCheckIds = new Set()
  return scenarios.flatMap((scenario) => {
    const unitViolation = manifestUnitIds.has(scenario.id)
      ? []
      : [{ kind: 'projection_parity', detail: { reason: 'invented_unit', unit_id: scenario.id } }]

    const checkViolations = (scenario.checks || []).flatMap((check) => {
      const invented = manifestCheckIds.has(check.check_id)
        ? []
        : [{ kind: 'projection_parity', detail: { reason: 'invented_check', unit_id: scenario.id, check_id: check.check_id } }]
      const duplicate = seenCheckIds.has(check.check_id)
        ? [{ kind: 'projection_parity', detail: { reason: 'duplicate_check', unit_id: scenario.id, check_id: check.check_id } }]
        : []
      seenCheckIds.add(check.check_id)
      return [...invented, ...duplicate]
    })

    return [...unitViolation, ...checkViolations]
  })
}

/**
 * Pure: validate a v2 Markdown projection (`parseTestProgress` output) against its
 * immutable manifest (Task 3) and the original source plan (`parseQaPlan` output).
 * Deterministic and exhaustive — every violation the manifest/projection pair contains
 * is reported in one pass, never just the first. `ok:false` is never waivable (ADR 0024
 * decision 10): callers must fail closed, with no operator choice able to bypass it.
 *
 * @returns {{ ok: boolean, violations: Array<{ kind: string, detail: object }> }}
 */
export function validateProjection(manifest, parsedTestProgress, parsedSourcePlan, { checkpointPresentation } = {}) {
  const scenariosById = new Map((parsedTestProgress?.scenarios || []).map((s) => [s.id, s]))
  const sourceScenariosById = new Map((parsedSourcePlan?.scenarios || []).map((s) => [s.id, s]))
  const dependencies = manifest?.dependencies || []

  const checksByUnitId = new Map()
  for (const check of manifest?.checks || []) {
    checksByUnitId.set(check.unit_id, [...(checksByUnitId.get(check.unit_id) || []), check])
  }

  const browserUnits = (manifest?.execution_units || []).filter((u) => u.kind === 'browser')
  const unitViolations = browserUnits.flatMap((unit) =>
    validateUnit(unit, scenariosById.get(unit.id), checksByUnitId.get(unit.id) || [], dependencies))

  const violations = [
    ...unitViolations,
    ...(checkpointPresentation ? browserUnits.flatMap((unit) => {
      const rows = scenariosById.get(unit.id)?.checks || []
      const entries = checkpointPresentation.entries.filter((e) => e.unit_id === unit.id)
      return rows.length !== entries.length || rows.some((row, i) => row.check_id !== entries[i]?.check_id || row.description !== entries[i]?.text)
        ? [{ kind: 'checkpoint_projection_mismatch', detail: { unit_id: unit.id } }] : []
    }) : []),
    ...validateCounts(manifest, parsedTestProgress),
    ...validateOracles(manifest, sourceScenariosById),
    ...validateParity(manifest, parsedTestProgress),
  ]

  return { ok: violations.length === 0, violations }
}
