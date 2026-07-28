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
// flattened into `(scenario.id, dimension, value)` triples. Each referencing iteration
// binding is classified `'reachable'` / `'unresolved'` / `'unreachable'` (see
// `classifyBinding`): `'unresolved'` covers a binding whose own scenario id still exists in
// the CURRENT parse but whose title now collides with another scenario's title (the
// crosswalk "cannot resolve" it — assumption 2, and this is NOT the same as the scenario id
// being absent entirely, which is confirmed staleness); `'unreachable'` covers a binding
// whose scenario id is genuinely gone from the current parse, or whose current `iterates[]`
// no longer declares the bound `(dimension, value)` pair. An object is demoted to
// `out_of_scope` only when ALL of: it has at least one referencing iteration binding; it has
// ZERO referencing `acceptance_fixture_bindings` entries (a live acceptance-bound scenario
// may still need it — assumption 3); its current status is not already terminal
// (`created`/`partial`/`failed` are authoritative and are never overwritten); and EVERY
// referencing iteration binding classifies as `'unreachable'` (never `'reachable'` or
// `'unresolved'`). Zero referencing iteration bindings, any `'reachable'` or `'unresolved'`
// binding, a live acceptance binding, or an already-terminal status all resolve to "leave it
// alone" (the safe default; see assumption 3 and assumption 2 in the plan).
//
// No I/O, no imports of fs/path — the caller (Task 3, Stage 5 wiring in objectFreshnessReconcile.mjs) owns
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
      + 'Stage 2 (dependency_classification); run '
      + '`node skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs reset-dependency-classification <runDir>` '
      + 'before dispatching',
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

// Every acceptance_fixture_bindings[] entry whose fixture_name references this object.
// Reconciling acceptance bindings themselves is explicitly out of scope for this plan (see
// this module's header) — this only checks whether one still NAMES the object, to avoid
// wrongly dropping something a live zero-Iterates scenario needs (Fix B, assumption 3).
function hasReferencingAcceptanceBinding(acceptanceBindings, objectName) {
  return (acceptanceBindings || []).some((b) => b.fixture_name === objectName)
}

// A status that is already authoritative/terminal — reconcile only ever operates on
// not-yet-resolved objects and must never silently overwrite one of these (Fix C).
const TERMINAL_STATUSES = new Set(['created', 'partial', 'failed'])

/**
 * Pure: classify a SINGLE binding against the current fresh parse (Fix A / assumption 2).
 * - `'reachable'` — the binding's (scenario, dimension, value) tuple is in the reachable set.
 * - `'unresolved'` — not reachable, but the binding's OWN scenario (looked up by id, not by
 *   title) still exists in the CURRENT parse, and that scenario's title collides with
 *   another scenario's title in the current parse (the `buildScenarioTitleIndex` ambiguity
 *   sentinel, `null`). The crosswalk cannot disambiguate it, so this can NOT be concluded
 *   stale — "cannot resolve" is not "confirmed stale".
 * - `'unreachable'` — everything else: either the scenario id is genuinely absent from the
 *   current parse (a deleted scenario — confirmed staleness, NOT an ambiguity case), or it
 *   exists unambiguously but its current `iterates[]` no longer declares this pair.
 */
function classifyBinding(binding, reachable, scenarioById, titleIndex) {
  const key = tupleKey(binding.source_scenario_id, binding.dimension, binding.value)
  if (reachable.has(key)) return 'reachable'
  const scenario = scenarioById.get(binding.source_scenario_id)
  if (scenario && titleIndex.get(scenario.title) === null) return 'unresolved'
  return 'unreachable'
}

// An object is demoted only when: it is not already terminal (Fix C), it has zero live
// acceptance bindings still naming it (Fix B), it HAS referencing iteration bindings, and
// EVERY one of them classifies as confirmed-`'unreachable'` (Fix A — a `'reachable'` or
// `'unresolved'` classification anywhere in the list blocks demotion). The object is
// returned as a NEW spread only when its status actually changes — never mutate the
// original entry, and never introduce a spurious diff when nothing changed.
function reconcileObject(object, { bindings, acceptanceBindings, reachable, scenarioById, titleIndex }) {
  if (TERMINAL_STATUSES.has(object.status)) return object
  if (hasReferencingAcceptanceBinding(acceptanceBindings, object.name)) return object
  const refs = referencingBindings(bindings, object.name)
  if (refs.length === 0) return object
  const allUnreachable = refs.every((b) =>
    classifyBinding(b, reachable, scenarioById, titleIndex) === 'unreachable')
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
  const scenarioById = new Map((parsedPlan?.scenarios || []).map((s) => [s.id, s]))
  const bindings = objectsToCreate?.iteration_fixture_bindings || []
  const acceptanceBindings = objectsToCreate?.acceptance_fixture_bindings || []
  const reconcileCtx = { bindings, acceptanceBindings, reachable, scenarioById, titleIndex }
  return {
    ...objectsToCreate,
    strategy_objects: (objectsToCreate?.strategy_objects || [])
      .map((object) => reconcileObject(object, reconcileCtx)),
    standalone_files: (objectsToCreate?.standalone_files || [])
      .map((object) => reconcileObject(object, reconcileCtx)),
  }
}

/**
 * Pure: mass-descope safety net (Fix E). Given a post-reconcile `objectsToCreate`-shaped
 * aggregate, returns `true` only when there is at least one object referenced by an
 * iteration_fixture_bindings[] entry AND every such referenced object's status is
 * `out_of_scope`. Returns `false` when zero objects have any referencing binding at all
 * (the vacuous case — "nothing referenced" is never "everything descoped"), or when at
 * least one referenced object is NOT `out_of_scope`.
 *
 * Consumed by `objectFreshnessReconcile.mjs`'s Stage 5 reconcile (Fix 2), which logs a debug-log
 * diagnostic via `debugAppend`/`formatProblemEntry` when this returns `true` — advisory
 * only, never changes dispatch/completion behavior.
 */
export function everyReferencedObjectDemoted(objectsToCreate) {
  const bindings = objectsToCreate?.iteration_fixture_bindings || []
  const all = [
    ...(objectsToCreate?.strategy_objects || []),
    ...(objectsToCreate?.standalone_files || []),
  ]
  const referenced = all.filter((o) => referencingBindings(bindings, o.name).length > 0)
  if (referenced.length === 0) return false
  return referenced.every((o) => o.status === 'out_of_scope')
}
