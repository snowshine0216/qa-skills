// Pure: Stage-2 fixture coverage — completeness + referential-integrity validator.
//
// Consumes parseQaPlan's `scenario.iterates[]` (Task 1's declaration grammar) as the
// source of truth for every declared `(source_scenario_id, dimension, value)` member,
// and `objects_to_create.json`'s `iteration_fixture_bindings[]` plus each fixture's own
// `covers_iterates[]` as the proposed coverage. No fuzzy matching anywhere — a member is
// covered only when a binding names it exactly AND the named fixture exists AND that
// fixture's own `covers_iterates[]` advertises the exact same `(dimension, value)`.
//
// ADR 0024 decision 3 / plan D3 ("Iteration fixture binding") locks EXACTLY ONE binding
// per declared member PER SURFACE: one fixture legitimately covering MANY different members
// is fine (many-to-one), but a single member resolved by MORE THAN ONE binding on the same
// surface is ambiguous and must fail the contract even when every individual binding is
// otherwise valid.
//
// A binding may carry an optional `surface` scoping it to one surface (see manifestBuilder's
// resolveFixture); a binding without one is the surface-blind fallback. Because resolution is
// per-surface, completeness is checked per-surface too — a member must resolve a valid fixture
// on EVERY browser surface that will carry a check for it. The invariant callers rely on is:
// `ok === true` ⇒ every check buildManifest emits carries a non-null `fixture_name`.
// A `surface` naming no browser unit of its scenario is `dangling` — inert bindings silently
// degrade to the surface-blind fixture, which is precisely how a report fixture gets bound to
// a dashboard unit.
//
// Return shape for the Task 3 consumer — `{ ok, missing, dangling }`:
//   - `missing`  — a declared member with no valid binding at all (completeness).
//   - `dangling` — a binding that fails referential integrity (unknown fixture, or a
//     fixture that does not advertise the value it claims to bind) — the member also
//     appears in `missing`, since the value remains effectively unbound; OR a declared
//     member resolved by more than one binding (`reason` starts with `duplicate_binding`,
//     naming the member and every conflicting fixture) — this does NOT force the member
//     into `missing`, since each individual binding may still be independently valid.
// `ok` is true only when both `missing` and `dangling` are empty.

import { expandMatrix } from '../test-plan/matrixExpansion.mjs'

// Pure: a binding's surface scope, normalized. Absent/`undefined` and `null` both mean the
// surface-blind fallback; any other value (including `''`) is a scoped claim. Mirrors
// manifestBuilder.mjs's `surface ?? null` key normalization.
function bindingSurfaceOf(binding) {
  return binding.surface ?? null
}

// Pure: the surfaces that actually carry checks for a scenario. Only `browser` rows become
// master/secondary units in manifestBuilder; `manual` rows become `unsupported` units that
// carry no checks and therefore need no fixture. A scenario with no matrix expands to a
// single surface-less browser row, which normalizes to `null` — the surface-blind case, so
// surface-unaware plans behave exactly as before.
function browserSurfacesOf(scenario) {
  const surfaces = expandMatrix(scenario)
    .filter((row) => row.execution === 'browser')
    .map((row) => row.surface ?? null)
  return [...new Set(surfaces)]
}

function buildSurfacesByScenario(parsedPlan) {
  return new Map((parsedPlan?.scenarios || []).map((scenario) => [scenario.id, browserSurfacesOf(scenario)]))
}

// Pure: flatten parsedPlan.scenarios[].iterates[].values[] into declared members.
function collectDeclaredMembers(parsedPlan) {
  const scenarios = parsedPlan?.scenarios || []
  return scenarios.flatMap((scenario) =>
    (scenario.iterates || []).flatMap((iter) =>
      (iter.values || []).map((value) => ({
        source_scenario_id: scenario.id,
        dimension: iter.dimension,
        value,
      })),
    ),
  )
}

// Pure: fixture name -> its declared covers_iterates[] (standalone_files + strategy_objects).
function buildFixtureLookup(objectsToCreate) {
  const objects = [
    ...(objectsToCreate?.standalone_files || []),
    ...(objectsToCreate?.strategy_objects || []),
  ]
  return new Map(objects.map((obj) => [obj.name, obj.covers_iterates || []]))
}

// Pure: exact (no fuzzy) membership check — dimension string-equal, value array-includes.
function advertisesCoverage(coversIterates, dimension, value) {
  return coversIterates.some((entry) => entry.dimension === dimension && (entry.values || []).includes(value))
}

// Pure: true if `binding` names the same (source_scenario_id, dimension, value) as `member`.
function bindingMatchesMember(binding, member) {
  return binding.source_scenario_id === member.source_scenario_id
    && binding.dimension === member.dimension
    && binding.value === member.value
}

// Pure: true if `binding`'s named fixture exists and exactly advertises its claimed value.
function bindingIsValid(binding, fixtureLookup) {
  const coversIterates = fixtureLookup.get(binding.fixture_name)
  return coversIterates !== undefined && advertisesCoverage(coversIterates, binding.dimension, binding.value)
}

// Pure: dangling bindings — referentially invalid, independent of the declared-member set.
function findDangling(bindings, fixtureLookup) {
  return bindings.flatMap((binding) => {
    const coversIterates = fixtureLookup.get(binding.fixture_name)
    if (coversIterates === undefined) {
      return [{ binding, reason: `fixture not found: ${binding.fixture_name}` }]
    }
    if (!advertisesCoverage(coversIterates, binding.dimension, binding.value)) {
      return [{ binding, reason: `fixture "${binding.fixture_name}" does not advertise coverage for ${binding.dimension}=${binding.value}` }]
    }
    return []
  })
}

// Pure: the single binding that resolves `member` on `surface` — mirrors manifestBuilder.mjs's
// resolveFixture precedence exactly (surface-scoped wins, else the surface-blind fallback).
// `undefined` when nothing resolves.
function resolveBindingFor(member, surface, bindings) {
  const matching = bindings.filter((binding) => bindingMatchesMember(binding, member))
  return matching.find((binding) => bindingSurfaceOf(binding) === surface)
    ?? matching.find((binding) => bindingSurfaceOf(binding) === null)
}

// Pure: declared members that fail to resolve a valid fixture on at least ONE of the surfaces
// that will carry a check for them.
//
// This MUST reason per-surface, because resolution does. Checking membership surface-blindly
// would let a member whose ONLY binding is surface-scoped satisfy the gate while every other
// surface resolves `fixture_name: null` — and null is not a hard failure downstream
// (testPlanBuilder renders it as "(none)"), so a REQUIRED check would reach an executor naming
// no fixture at all. The invariant callers depend on is: `ok === true` ⇒ every check that
// buildManifest emits carries a fixture. `missing` stays member-level so its shape is unchanged.
function findMissing(declaredMembers, bindings, fixtureLookup, surfacesByScenario) {
  return declaredMembers.filter((member) => {
    const surfaces = surfacesByScenario.get(member.source_scenario_id) || [null]
    return surfaces.some((surface) => {
      const binding = resolveBindingFor(member, surface, bindings)
      return binding === undefined || !bindingIsValid(binding, fixtureLookup)
    })
  })
}

// Pure: dangling entries for a binding scoped to a surface that no unit of its scenario runs on.
// Such a binding is inert — it silently degrades to the surface-blind fixture, which is how a
// REPORT fixture ends up bound to a dashboard unit: exactly the failure `surface` exists to
// prevent. A typo (or an empty string) must fail loudly rather than quietly do nothing.
function findUnknownSurfaceBindings(bindings, surfacesByScenario) {
  return bindings.flatMap((binding) => {
    const surface = bindingSurfaceOf(binding)
    if (surface === null) return []
    const known = surfacesByScenario.get(binding.source_scenario_id)
    if (known === undefined || known.includes(surface)) return []
    const knownLabel = known.map((s) => s ?? '(surface-blind)').join(', ')
    return [{ binding, reason: `binding surface "${surface}" matches no browser execution surface of ${binding.source_scenario_id} — known: ${knownLabel}` }]
  })
}

// Pure: string key identifying the (source_scenario_id, dimension, value, surface) member a
// binding claims to resolve — used only to group bindings, never surfaced directly.
// `surface` is optional and scopes a binding to one surface (see manifestBuilder.mjs's
// resolveFixture). It belongs in this key because the "exactly one binding per member"
// contract is per-surface: a surface-blind binding and a surface-scoped one resolve
// DIFFERENT units, so they are not ambiguous. Omitting it here would make the very pair
// that gives a dashboard unit its own fixture fail as a duplicate.
function memberKeyOf(binding) {
  return JSON.stringify([binding.source_scenario_id, binding.dimension, binding.value, binding.surface ?? null])
}

// Pure: bindings grouped by the declared member they claim to resolve.
function groupBindingsByMember(bindings) {
  return bindings.reduce((groups, binding) => {
    const key = memberKeyOf(binding)
    return { ...groups, [key]: [...(groups[key] || []), binding] }
  }, {})
}

// Pure: dangling "duplicate_binding" entries — a declared member resolved by more than
// one binding is ambiguous regardless of whether each individual binding is valid, per
// the locked "exactly one binding per member" contract (ADR 0024 decision 3 / plan D3).
function findDuplicateBindings(bindings) {
  const groups = Object.values(groupBindingsByMember(bindings))
  return groups
    .filter((group) => group.length > 1)
    .map((group) => ({
      binding: group[0],
      reason: `duplicate_binding: member (${group[0].source_scenario_id}, ${group[0].dimension}, ${group[0].value}) has ${group.length} bindings — conflicting fixtures: ${group.map((binding) => binding.fixture_name).join(', ')}`,
    }))
}

// Pure: dangling entries for `acceptance_fixture_bindings[]` (fix A3 part 2, Task 7).
// Acceptance checks exist ONLY for zero-iteration scenarios (see acceptanceChecks.mjs),
// so a binding is referentially invalid — regardless of whether its named fixture
// exists — when it targets a scenario that either doesn't exist at all, or exists but
// declares Iterates (and therefore gets iteration checks, never acceptance checks, so
// the binding can never resolve on anything). Deliberately NOT checked here (asymmetric
// with iteration bindings on purpose): acceptance bindings carry no `covers_iterates`-
// style claim to verify a named fixture against — an acceptance check simply names a
// fixture for setup, it does not assert that fixture covers a specific (dimension,
// value) — so "does the named fixture even exist" is not part of this contract.
// Unlike iteration bindings, acceptance bindings are NEVER required (a zero-iteration
// scenario with no fixture need declare none — see `missing` below, which never gains
// an acceptance entry).
function findAcceptanceDangling(acceptanceBindings, parsedPlan) {
  const scenariosById = new Map((parsedPlan?.scenarios || []).map((scenario) => [scenario.id, scenario]))
  return acceptanceBindings.flatMap((binding) => {
    const scenario = scenariosById.get(binding.source_scenario_id)
    if (scenario === undefined) {
      return [{ binding, reason: `acceptance binding names an unknown source_scenario_id: ${binding.source_scenario_id}` }]
    }
    if ((scenario.iterates || []).length > 0) {
      return [{
        binding,
        reason: `acceptance binding targets scenario "${binding.source_scenario_id}", which declares Iterates — ` +
          'acceptance checks apply only to zero-iteration scenarios',
      }]
    }
    return []
  })
}

export function validateFixtureCoverage(parsedPlan, objectsToCreate) {
  const declaredMembers = collectDeclaredMembers(parsedPlan)
  const bindings = objectsToCreate?.iteration_fixture_bindings || []
  const acceptanceBindings = objectsToCreate?.acceptance_fixture_bindings || []
  const fixtureLookup = buildFixtureLookup(objectsToCreate)
  const surfacesByScenario = buildSurfacesByScenario(parsedPlan)

  const dangling = [
    ...findDangling(bindings, fixtureLookup),
    ...findDuplicateBindings(bindings),
    ...findUnknownSurfaceBindings(bindings, surfacesByScenario),
    ...findAcceptanceDangling(acceptanceBindings, parsedPlan),
  ]
  const missing = findMissing(declaredMembers, bindings, fixtureLookup, surfacesByScenario)

  return { ok: missing.length === 0 && dangling.length === 0, missing, dangling }
}
