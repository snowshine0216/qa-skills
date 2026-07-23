// Pure: schema-2 acceptance check generation (fix A3 part 2, Task 7). Iteration checks
// (manifestBuilder.mjs) cover scenarios that declare an Iterates: dimension; acceptance
// checks cover the complementary case — a scenario with NO Iterates: declaration still
// has ordinary Given/When/Then steps whose expected results deserve their own checks,
// not silent invisibility from the coverage contract.
//
// Generation rule: for each ZERO-iteration source scenario (`(scenario.iterates ||
// []).length === 0`), one acceptance check is emitted per expected-bearing source step
// (`steps[].expected` non-empty — parseQaPlan.mjs already folds level-6 expected lines
// into their owning action) per BROWSER execution unit of that scenario. Setup-only
// steps (empty expected) generate no check at all. A scenario WITH Iterates gets
// iteration checks only, never acceptance checks — the two check kinds are mutually
// exclusive per scenario, so summing them never double-counts a scenario's coverage.
//
// Fixture resolution is explicit-only (never inferred from Common Setup prose): an
// `acceptance_fixture_bindings[]` entry names `{ source_scenario_id, fixture_name,
// surface? }`; a surface-scoped entry wins over the surface-blind fallback for that one
// unit's surface, mirroring manifestBuilder.mjs's resolveFixture / fixtureCoverage.mjs's
// resolveBindingFor precedence exactly. A scenario with no binding at all resolves every
// one of its acceptance checks to `fixture_name: null` — legal; not every scenario needs
// a fixture.
import { buildAcceptanceCheckId } from './checkId.mjs'

function acceptanceBindingKey(sourceId, surface) {
  return JSON.stringify([sourceId, surface ?? null])
}

function buildAcceptanceBindingLookup(bindings) {
  return new Map((bindings || []).map((b) => [acceptanceBindingKey(b.source_scenario_id, b.surface), b.fixture_name]))
}

// Surface-scoped wins over the surface-blind fallback (a binding with no `surface`);
// `undefined` (no binding at all, either scope) resolves to null — unbound is legal.
function resolveAcceptanceFixture(bindingLookup, sourceId, surface) {
  const scopedKey = acceptanceBindingKey(sourceId, surface)
  if (bindingLookup.has(scopedKey)) return bindingLookup.get(scopedKey) ?? null
  return bindingLookup.get(acceptanceBindingKey(sourceId, null)) ?? null
}

// Pure: exact-membership dedup of a scenario's expected-bearing steps — setup-only steps
// (empty `expected`) are dropped entirely, never even considered for dedup. An (action,
// expected) pair repeated within one scenario collapses to a single step and emits a
// `duplicate_acceptance_step` warning, mirroring manifestBuilder.mjs's collectMembers
// duplicate_declaration pattern. Collapsing happens ONCE per scenario (not per unit) —
// the deduped step list is then fanned out across every browser unit of the scenario.
function collectAcceptanceSteps(scenario) {
  const declared = (scenario.steps || []).filter((step) => (step.expected || '').trim().length > 0)

  const { steps, warnings } = declared.reduce((acc, step) => {
    const key = JSON.stringify([step.action, step.expected])
    if (acc.seen.has(key)) {
      const warning = { kind: 'duplicate_acceptance_step', source_scenario_id: scenario.id, action: step.action, expected: step.expected }
      return { ...acc, warnings: [...acc.warnings, warning] }
    }
    return { ...acc, seen: new Set(acc.seen).add(key), steps: [...acc.steps, step] }
  }, { seen: new Set(), steps: [], warnings: [] })

  return { steps, warnings }
}

function buildScenarioAcceptanceChecks(scenario, browserUnits, steps, bindingLookup, contractVersion) {
  return browserUnits.flatMap((unit) =>
    steps.map((step) => ({
      check_id: buildAcceptanceCheckId({ contractVersion, unitId: unit.id, action: step.action, expected: step.expected }),
      check_kind: 'acceptance',
      source_scenario_id: scenario.id,
      unit_id: unit.id,
      action: step.action,
      expected: step.expected,
      fixture_name: resolveAcceptanceFixture(bindingLookup, scenario.id, unit.surface),
      coverage_depth: unit.coverage_depth,
      status_kind: 'required',
    })))
}

/**
 * Pure: acceptance checks + warnings for every zero-iteration scenario in `scenarios`.
 * `executionUnits` is manifestBuilder's ALREADY-BUILT execution unit list (reused rather
 * than re-expanded, so master-mode selection and unit ids stay single-sourced with the
 * iteration side of the manifest); `bindings` is objects_to_create's top-level
 * `acceptance_fixture_bindings[]`.
 * @returns {{ checks: object[], warnings: object[] }}
 */
export function buildAcceptanceChecks(scenarios, executionUnits, bindings, contractVersion) {
  const bindingLookup = buildAcceptanceBindingLookup(bindings)

  const perScenario = (scenarios || [])
    .filter((scenario) => (scenario.iterates || []).length === 0)
    .map((scenario) => {
      const browserUnits = (executionUnits || []).filter((u) => u.source_scenario_id === scenario.id && u.kind === 'browser')
      const { steps, warnings } = collectAcceptanceSteps(scenario)
      return {
        checks: buildScenarioAcceptanceChecks(scenario, browserUnits, steps, bindingLookup, contractVersion),
        warnings,
      }
    })

  return {
    checks: perScenario.flatMap((s) => s.checks),
    warnings: perScenario.flatMap((s) => s.warnings),
  }
}
