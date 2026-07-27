// Pure: coverage-contract v3 staleness gate + object-queue reconcile (BCIN-8194 Phase 3a,
// plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md, Step 2). Deliberately a
// SIBLING of manifestReconcile.mjs, never an extension of it — that module's own header
// scopes itself to coverage-contract v2 task.json projection identity and documents why a
// v3 manifest structurally cannot be read through its v2-shaped functions (no
// `execution_units[].kind === 'browser'`, campaign-named units, no `scenario_titles`).
//
// The problem this closes: nothing previously stamped `objects_to_create` with the plan
// revision it was derived from, so a stale Stage 2 (dependency_classification) output could
// silently reconcile against a newer frozen manifest and either dispatch objects for
// scenarios that no longer exist, or (F1's original failure mode) mark everything
// unreachable because the vocabularies never lined up. `assertObjectsFreshForV3` closes the
// gate: it fails closed (typed `OBJECTS_TO_CREATE_STALE`) unless `objects_to_create`'s
// `source_plan_sha256` byte-matches the frozen manifest's `plan_sha256` exactly — including
// the case where either side is absent (see the brief's Q2: a missing digest on either side
// must never be treated as vacuously fresh).
//
// Once fresh, `reconcileObjectsToCreate` re-derives per-scenario "reachability" straight
// from a freshly parsed plan (never from the stale bindings themselves) via a title
// crosswalk: `campaign.scenario_titles[]` (exact title strings frozen into the manifest) ->
// scenario (via `buildScenarioTitleIndex`) -> that scenario's CURRENT `iterates[]`,
// flattened into `(scenario.id, dimension, value)` triples. An object is only ever demoted
// to `out_of_scope` when it has at least one referencing binding and EVERY one of them
// misses that reachable set — zero referencing bindings, or an ambiguous/unmatched title,
// both resolve to "leave it alone" (the safe default; see assumption 3 and Q2's sibling,
// assumption 2, in the plan).
//
// No I/O, no imports of fs/path — the caller (Task 3, Stage 5 wiring in runStage.mjs) owns
// reading the frozen manifest and `context/qa_plan_input.md`, calling `parseQaPlan`, and
// persisting any newly `out_of_scope` entries via the existing `updateObjectStatus`
// repository call. This module only computes.

export const OBJECTS_TO_CREATE_STALE = 'OBJECTS_TO_CREATE_STALE'

// This codebase's typed-error convention (executionContractV3.mjs's local `rejected`
// helper, not exported there — reimplemented here per the brief rather than reaching into
// another module's private internals).
function rejected(message, code) {
  const err = new Error(message)
  err.code = code
  return err
}

function isV3Manifest(manifest) {
  return manifest?.coverage_contract_version === 3
}

// Unambiguous composite key for a (scenario_id, dimension, value) triple, mirroring
// manifestBuilder.mjs's local `fixtureKey` helper (JSON.stringify, not string
// concatenation): dimension VALUES can contain spaces or other separator-like characters,
// so a naive join can collide two distinct tuples onto the same string.
function tupleKey(scenarioId, dimension, value) {
  return JSON.stringify([scenarioId, dimension, value])
}

/**
 * Pure: fail-closed staleness gate for a v3 run. No-op (returns undefined) for a v1/v2
 * manifest — v3 is a structurally distinct artifact (see this module's header) and v1/v2
 * already re-derives its own manifest from current objects_to_create on every resume
 * (manifestReconcile.mjs's caller), so it is verified structurally immune to this failure
 * mode already.
 *
 * Throws when `objectsToCreate.source_plan_sha256 !== manifest.plan_sha256` — per the
 * plan's own Decision table, "(or either is absent)". Note this is NOT simply the bare
 * `stamped !== frozen` comparison: strict `!==` on two `undefined` values evaluates to
 * `false` (they ARE strictly equal to each other), so a naive `stamped !== frozen` alone
 * would treat "both sides absent" as a match and let it through — exactly the vacuous-
 * freshness case Q2 forbids ("never be treated as vacuously fresh — do not special-case
 * 'both absent = fresh'"). The explicit `== null` checks below close that gap; do not
 * simplify this back to a bare `!==`.
 */
export function assertObjectsFreshForV3({ objectsToCreate, manifest }) {
  if (!isV3Manifest(manifest)) return
  const stamped = objectsToCreate?.source_plan_sha256
  const frozen = manifest?.plan_sha256
  if (stamped == null || frozen == null || stamped !== frozen) {
    throw rejected(
      `objects_to_create is stale for this v3 run — source_plan_sha256 (${stamped ?? 'absent'}) `
      + `!= frozen manifest plan_sha256 (${frozen ?? 'absent'}); the plan moved out from under `
      + 'Stage 2 (dependency_classification); re-run `reset-dependency-classification` before dispatching',
      OBJECTS_TO_CREATE_STALE,
    )
  }
}

/**
 * Pure: `Map<title, scenario>` crosswalk from a freshly parsed plan. A title that occurs
 * more than once maps to `null` (a "cannot resolve" sentinel) rather than silently letting
 * the later duplicate win — this is scoped to the SPECIFIC colliding title, not the whole
 * plan; every other unambiguous title in the same plan is still resolvable.
 */
export function buildScenarioTitleIndex(parsedPlan) {
  const index = new Map()
  const ambiguous = new Set()
  for (const scenario of parsedPlan?.scenarios || []) {
    if (ambiguous.has(scenario.title)) continue
    if (index.has(scenario.title)) {
      ambiguous.add(scenario.title)
      index.set(scenario.title, null)
      continue
    }
    index.set(scenario.title, scenario)
  }
  return index
}

// Flatten one scenario's `iterates: [{dimension, values[]}]` into reachable tuple keys.
function scenarioTupleKeys(scenario) {
  return (scenario.iterates || []).flatMap((iter) =>
    (iter.values || []).map((value) => tupleKey(scenario.id, iter.dimension, value)))
}

// The set of every (scenario_id, dimension, value) tuple reachable from the frozen
// manifest's campaigns, via the title crosswalk. A title with no match, or an ambiguous
// match (sentinel `null`/falsy in the index), contributes nothing — silently, the safe
// default, never an error.
function buildReachableTupleKeys(manifest, titleIndex) {
  const reachable = new Set()
  for (const campaign of manifest?.campaigns || []) {
    for (const title of campaign.scenario_titles || []) {
      const scenario = titleIndex.get(title)
      if (!scenario) continue
      for (const key of scenarioTupleKeys(scenario)) reachable.add(key)
    }
  }
  return reachable
}

// Every iteration_fixture_bindings[] entry whose fixture_name references this object.
function referencingBindings(bindings, objectName) {
  return (bindings || []).filter((b) => b.fixture_name === objectName)
}

// An object is demoted only when it HAS referencing bindings and every one of them misses
// the reachable set. Zero referencing bindings is left alone (assumption 3), and the object
// is returned as a NEW spread only when its status actually changes — never mutate the
// original entry, and never introduce a spurious diff when nothing changed.
function reconcileObject(object, bindings, reachable) {
  const refs = referencingBindings(bindings, object.name)
  if (refs.length === 0) return object
  const allUnreachable = refs.every((b) =>
    !reachable.has(tupleKey(b.source_scenario_id, b.dimension, b.value)))
  if (!allUnreachable) return object
  return { ...object, status: 'out_of_scope' }
}

/**
 * Pure: reconcile every strategy_objects[]/standalone_files[] entry in `objectsToCreate`
 * against the frozen v3 manifest's title-crosswalked reachable set, derived from a FRESH
 * `parsedPlan` (never from the stale bindings themselves). No-op (same reference returned)
 * for a v1/v2 manifest.
 *
 * Idempotent: an already-`out_of_scope` object's referencing bindings are still
 * unreachable on a second pass, so it is marked `out_of_scope` again — same value, no
 * observable change.
 */
export function reconcileObjectsToCreate({ objectsToCreate, manifest, parsedPlan }) {
  if (!isV3Manifest(manifest)) return objectsToCreate
  const titleIndex = buildScenarioTitleIndex(parsedPlan)
  const reachable = buildReachableTupleKeys(manifest, titleIndex)
  const bindings = objectsToCreate?.iteration_fixture_bindings || []
  return {
    ...objectsToCreate,
    strategy_objects: (objectsToCreate?.strategy_objects || [])
      .map((object) => reconcileObject(object, bindings, reachable)),
    standalone_files: (objectsToCreate?.standalone_files || [])
      .map((object) => reconcileObject(object, bindings, reachable)),
  }
}
