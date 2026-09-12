// Pure: compose the coverage_execution_manifest.json contract (ADR 0024, plan D1-D7)
// from the parsed source plan + Stage-2 exact fixture bindings + env/build identity +
// run-local coverage policy. Owns source/unit/check identity, master-mode selection,
// unsupported-unit accounting, secondary fixture-group parity, typed dependencies, and
// exact expected_counts. `content_hash` is left as a placeholder here — manifestFreeze.mjs
// computes and fills it (buildManifest documents the shape; freezeManifest seals it).
import { expandMatrix } from '../test-plan/matrixExpansion.mjs'
import { buildExecutionUnitId } from './executionUnitId.mjs'
import { buildCheckId } from './checkId.mjs'
import { selectMasterMode } from './masterMode.mjs'
import { buildSecondaryGroups } from './fixtureGroups.mjs'
import { buildTypedDependencies } from './typedDependencies.mjs'
import { buildAcceptanceChecks } from './acceptanceChecks.mjs'
import { buildV3Manifest } from './executionContractV3.mjs'
import { stampExecutionUnits } from './instanceRequirement.mjs'

// Unambiguous joiner: dimension VALUES can legitimately contain spaces (e.g. a
// metric value "Big Decimal"), so a naive `${a} ${b} ${c}` join can collide two
// distinct tuples onto the same string. JSON.stringify of the tuple array is
// injective over its inputs — no separator character can appear unescaped.
function fixtureKey(sourceId, dimension, value, surface = null) {
  return JSON.stringify([sourceId, dimension, value, surface ?? null])
}

function buildBindingLookup(bindings) {
  return new Map((bindings || []).map((b) => [fixtureKey(b.source_scenario_id, b.dimension, b.value, b.surface), b.fixture_name]))
}

// A binding's `surface` is optional and scopes it to that surface alone; a binding without
// one is the fallback for every surface. Scoped wins over unscoped, so one declared member
// can resolve to a dashboard fixture on a dashboard unit while the report unit for the same
// member keeps its report fixture. Without this the key is surface-blind and the two units
// fight over a single entry — whichever binding is declared last silently wins for both.
// Presence is tested with `has`, not a truthiness/nullish check on the value: an explicit
// scoped binding must be honoured even if its `fixture_name` is null, rather than silently
// falling through to the surface-blind entry. `??` on the value would diverge from
// fixtureGroups.fixtureForUnit, which finds the binding OBJECT and returns its (null) name —
// and only gate ordering would be hiding the disagreement.
function resolveFixture(bindingLookup, sourceId, dimension, value, surface) {
  const scopedKey = fixtureKey(sourceId, dimension, value, surface)
  if (bindingLookup.has(scopedKey)) return bindingLookup.get(scopedKey) ?? null
  return bindingLookup.get(fixtureKey(sourceId, dimension, value, null)) ?? null
}

// Pure: exact-membership dedup of a scenario's declared (dimension, value) members,
// preserving first declaration order; duplicates emit a warning (plan D7 / ADR dec. 8).
function collectMembers(scenario) {
  const declared = (scenario.iterates || []).flatMap((iter) =>
    (iter.values || []).map((value) => ({ dimension: iter.dimension, value })))

  const { members, warnings } = declared.reduce((acc, member) => {
    const key = JSON.stringify([member.dimension, member.value])
    if (acc.seen.has(key)) {
      const warning = { kind: 'duplicate_declaration', source_scenario_id: scenario.id, dimension: member.dimension, value: member.value }
      return { ...acc, warnings: [...acc.warnings, warning] }
    }
    return { ...acc, seen: new Set(acc.seen).add(key), members: [...acc.members, member] }
  }, { seen: new Set(), members: [], warnings: [] })

  return { members, warnings }
}

// Pure: expand a scenario's matrix into manifest execution units. Reuses expandMatrix's
// browser-platform classification (Task 1's grammar module underlies both).
function buildScenarioUnits(scenario, masterMode) {
  return expandMatrix(scenario).map((row) => {
    const kind = row.execution === 'browser' ? 'browser' : 'unsupported'
    return {
      id: buildExecutionUnitId(scenario.id, row.surface, row.mode),
      source_scenario_id: scenario.id,
      surface: row.surface,
      mode: row.mode,
      kind,
      coverage_depth: kind === 'browser' ? (row.mode === masterMode.mode ? 'master' : 'secondary') : null,
    }
  })
}

function buildMasterChecks(scenario, masterUnits, members, bindingLookup, contractVersion) {
  return masterUnits.flatMap((unit) =>
    members.map((member) => ({
      check_id: buildCheckId({ contractVersion, sourceId: scenario.id, unitId: unit.id, dimension: member.dimension, value: member.value }),
      source_scenario_id: scenario.id,
      unit_id: unit.id,
      dimension: member.dimension,
      value: member.value,
      fixture_name: resolveFixture(bindingLookup, scenario.id, member.dimension, member.value, unit.surface),
      coverage_depth: 'master',
      status_kind: 'required',
    })))
}

// One representative member (first declared, post-dedup) stands in for each secondary
// unit's parity canary/conditional check — secondary coverage groups by fixture, not
// by exhaustive per-value enumeration (plan D5).
function buildSecondaryCandidates(scenario, secondaryUnits, members, contractVersion) {
  const member = members[0] || { dimension: null, value: null }
  return secondaryUnits.map((unit) => ({
    unitId: unit.id,
    sourceScenarioId: scenario.id,
    surface: unit.surface,
    mode: unit.mode,
    priority: scenario.priority,
    dimension: member.dimension,
    value: member.value,
    checkId: buildCheckId({ contractVersion, sourceId: scenario.id, unitId: unit.id, dimension: member.dimension, value: member.value }),
  }))
}

function buildStatusKindLookup(fixtureGroups) {
  const lookup = new Map()
  fixtureGroups.forEach((group) => {
    group.conditionalCheckIds.forEach((id) => lookup.set(id, 'conditional'))
    group.requiredCheckIds.forEach((id) => lookup.set(id, id === group.canaryCheckId ? 'canary' : 'required'))
  })
  return lookup
}

function deriveSecondaryChecks(candidates, fixtureGroups, bindingLookup) {
  const statusLookup = buildStatusKindLookup(fixtureGroups)
  return candidates.map((candidate) => ({
    check_id: candidate.checkId,
    source_scenario_id: candidate.sourceScenarioId,
    unit_id: candidate.unitId,
    dimension: candidate.dimension,
    value: candidate.value,
    fixture_name: resolveFixture(bindingLookup, candidate.sourceScenarioId, candidate.dimension, candidate.value, candidate.surface),
    coverage_depth: 'secondary',
    status_kind: statusLookup.get(candidate.checkId) || 'conditional',
  }))
}

function buildExpectedCounts(scenarioCount, executionUnits, checks) {
  return {
    source_scenarios: scenarioCount,
    browser_units: executionUnits.filter((u) => u.kind === 'browser').length,
    unsupported_units: executionUnits.filter((u) => u.kind === 'unsupported').length,
    master_units: executionUnits.filter((u) => u.coverage_depth === 'master').length,
    secondary_units: executionUnits.filter((u) => u.coverage_depth === 'secondary').length,
    checks: checks.length,
  }
}

// Pure: every field TODAY's manifest carries, independent of schema versioning — the
// exact shared shape both the current (v2) builder and the frozen legacy builder
// return verbatim. Task 7 forks v2's check generation (tagged union + acceptance
// checks) on top of this same shared unit/fixture/count/dependency scaffolding;
// nothing in this function may change once a schema version depends on it, since
// `buildManifestLegacy` (below) is a frozen-in-time re-export of it.
function buildManifestBody({ parsedPlan, objectsToCreate, envBuildIdentity = null, policy = {}, contractVersion = 2 }) {
  const scenarios = parsedPlan?.scenarios || []
  const bindings = objectsToCreate?.iteration_fixture_bindings || []
  const bindingLookup = buildBindingLookup(bindings)

  const perScenario = scenarios.map((scenario) => {
    const masterMode = selectMasterMode(scenario, policy)
    const units = buildScenarioUnits(scenario, masterMode)
    const masterUnits = units.filter((u) => u.coverage_depth === 'master')
    const secondaryUnits = units.filter((u) => u.coverage_depth === 'secondary')
    const { members, warnings } = collectMembers(scenario)
    return {
      units,
      warnings,
      masterChecks: buildMasterChecks(scenario, masterUnits, members, bindingLookup, contractVersion),
      secondaryCandidates: buildSecondaryCandidates(scenario, secondaryUnits, members, contractVersion),
    }
  })

  const executionUnits = perScenario.flatMap((s) => s.units)
  const warnings = perScenario.flatMap((s) => s.warnings)
  const masterChecks = perScenario.flatMap((s) => s.masterChecks)
  const secondaryCandidates = perScenario.flatMap((s) => s.secondaryCandidates)

  const fixtureGroups = buildSecondaryGroups(secondaryCandidates, bindings, policy)
  const secondaryChecks = deriveSecondaryChecks(secondaryCandidates, fixtureGroups, bindingLookup)
  const checks = [...masterChecks, ...secondaryChecks]

  const dependencyUnits = executionUnits.map((u) => ({ unitId: u.id, sourceScenarioId: u.source_scenario_id, mode: u.mode, kind: u.kind }))
  const dependencies = buildTypedDependencies(dependencyUnits)

  return {
    coverage_contract_version: contractVersion,
    source_scenarios: scenarios.map((s) => ({ id: s.id, title: s.title, priority: s.priority })),
    execution_units: executionUnits,
    checks,
    fixture_groups: fixtureGroups,
    dependencies,
    expected_counts: buildExpectedCounts(scenarios.length, executionUnits, checks),
    warnings,
    env_build_identity: envBuildIdentity,
    content_hash: null,
  }
}

// Pure: schema-2-only expected_counts — buildExpectedCounts's shared fields plus
// `acceptance_checks` (schema-2 only; buildManifestLegacy never sees this) and a
// `checks` total that includes both check kinds.
function buildSchema2ExpectedCounts(baseCounts, checks, acceptanceChecks) {
  return { ...baseCounts, checks: checks.length, acceptance_checks: acceptanceChecks.length }
}

// Fix A3 part 1 (Task 6): `manifest_schema_version` distinguishes what SHAPE a frozen
// manifest's checks/fields are in from `coverage_contract_version` (the check-id/tuple
// fingerprint input above, unrelated) — resolveManifestSchemaVersion treats its absence
// as v1 (every manifest ever frozen before this task). Adding this field changes the
// canonical hash of manifests built from here on — that is fine, and intentional, for
// NEW manifests; it must never be used to re-hash a manifest already frozen on disk
// (see manifestResumeGuards.mjs's assertResumeRederivationMatches, which picks
// buildManifestLegacy for exactly that case, and manifestStaleGuard.mjs).
//
// Fix A3 part 2 (Task 7): schema-2's tagged check union + acceptance-check generation
// are layered ON TOP of buildManifestBody's shared scaffolding here, never inside it —
// buildManifestBody (and therefore buildManifestLegacy, its frozen-in-time re-export)
// stays byte-identical to its pinned fixture. Every existing (iteration) check gains a
// `check_kind: 'iteration'` tag; every zero-iteration source scenario additionally gets
// one acceptance check per expected-bearing step per browser unit (acceptanceChecks.mjs).
export function buildManifest(args) {
  // Coverage-contract v3: a validated qa_execution_contract.json is the SOLE
  // source of v3 units/checks — the plan-derived expansion below never runs for
  // it (one evidence-first master per campaign, not every authoring surface),
  // and it carries its own schema versioning. Plans without a sidecar keep
  // v1/v2 byte-identical, so this returns before any v2 check tagging.
  if (args?.executionContract) return buildV3Manifest(args.executionContract)

  const body = buildManifestBody(args)
  const contractVersion = args?.contractVersion ?? 2

  const iterationChecks = body.checks.map((check) => ({ ...check, check_kind: 'iteration' }))
  const acceptanceBindings = args?.objectsToCreate?.acceptance_fixture_bindings || []
  const { checks: acceptanceChecks, warnings: acceptanceWarnings } = buildAcceptanceChecks(
    args?.parsedPlan?.scenarios || [], body.execution_units, acceptanceBindings, contractVersion,
  )
  const checks = [...iterationChecks, ...acceptanceChecks]
  const scenarios = args?.parsedPlan?.scenarios || []

  return {
    ...body,
    execution_units: stampExecutionUnits(body.execution_units, { scenarios, checks }),
    checks,
    expected_counts: buildSchema2ExpectedCounts(body.expected_counts, checks, acceptanceChecks),
    warnings: [...body.warnings, ...acceptanceWarnings],
    manifest_schema_version: 2,
  }
}

// Fix A3 part 1 (Task 6): frozen-in-time re-export of TODAY's exact buildManifest output
// — no `manifest_schema_version` field, today's untagged check shape. Pinned against
// `test/fixtures/coverage-contract-v2/frozen_manifest_legacy.json` (see
// manifestSchemaCompat.test.mjs) so it can never drift once a schema-2+ builder change
// (Task 7's tagged-union checks) lands in buildManifestBody/buildManifest. Any future
// change to buildManifestBody's shared logic must keep this function's OUTPUT byte-
// identical to the pinned fixture — if that ever becomes impossible, buildManifestLegacy
// must be forked into its own standalone implementation rather than edited in place.
export function buildManifestLegacy(args) {
  return buildManifestBody(args)
}
