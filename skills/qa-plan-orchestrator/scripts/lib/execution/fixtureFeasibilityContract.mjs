// Task 5 (plan-constraints "Fixture observability and knowledge provenance"):
// pure fixture-feasibility contract. Validates typed prerequisite kinds,
// feasibility states, creation/execution routes, and P0/P1 blocking rules.
// Evidence is FIELD-SPECIFIC: a capability-bearing inventory match verifies
// reuse + observed capabilities only; reviewed strategy-knowledge (fresh, in
// release train, exact scope) verifies authorability; a name-only match never
// upgrades anything. `unsupported` needs authoritative evidence or two
// reproducible clean-session failures with the same diagnosed limitation.
// No I/O — the evidence resolver arrives at the pure boundary (same pattern
// as spine/valueEquivalence.mjs). The knowledge-fact freshness/scope rules and
// the attempts-derived feasibility ladder live in
// ./fixtureKnowledgeProvenance.mjs (module size ratchet).
import { deriveFeasibilityFromAttempts } from './fixtureKnowledgeProvenance.mjs'

export const PREREQUISITE_KINDS = Object.freeze(['strategy_object', 'account', 'environment', 'build', 'locale', 'manual_tool'])
export const FEASIBILITY_STATES = Object.freeze(['verified', 'unverified', 'unsupported'])
export const CREATION_ROUTES = Object.freeze(['reuse', 'browser', 'api', 'desktop', 'manual'])
export const EXECUTION_ROUTES = Object.freeze(['browser', 'workstation_via_webstation', 'workstation_native_editor', 'mobile', 'api', 'manual'])

const isIdToken = (id) => typeof id === 'string' && id.length > 0 && !/\s/.test(id)
const refsResolve = (refs, resolves) => Array.isArray(refs) && refs.length > 0 && refs.every((id) => resolves(id))
const isP01 = (priority) => /^P[01]$/i.test(String(priority ?? ''))

// account/environment/build rows can NEVER be strategy objects, even mislabeled.
const KIND_BY_OBJECT_TYPE = Object.freeze({ user: 'account', account: 'account', environment: 'environment', build: 'build', locale: 'locale', manual_tool: 'manual_tool' })

export function classifyPrerequisiteKind(row) {
  const mapped = KIND_BY_OBJECT_TYPE[String(row?.object_type ?? '').trim().toLowerCase()]
  if (mapped) return mapped
  const declared = String(row?.kind ?? '').trim()
  return PREREQUISITE_KINDS.includes(declared) ? declared : 'strategy_object'
}

// Pure: split prerequisite rows so accounts/builds/environments/locales/manual
// tools never appear in strategy_objects. Rows are re-emitted with the resolved kind.
export function partitionPrerequisites(rows = []) {
  return rows.reduce((acc, row) => {
    const kind = classifyPrerequisiteKind(row)
    const target = kind === 'strategy_object' ? 'strategy_objects' : 'environment_prerequisites'
    return { ...acc, [target]: [...acc[target], { ...row, kind }] }
  }, { strategy_objects: [], environment_prerequisites: [] })
}

// Pure: stable-order, deduped union of two arrays (undefined/non-array -> []).
const unionStable = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])]

// Pure: union two `covers_iterates[]` arrays ({ dimension, values[] } entries),
// merging same-dimension entries' values (deduped, stable order) instead of
// keeping only one side's list. Dimension order is first-seen.
function unionCoversIterates(a = [], b = []) {
  const merged = []
  const indexByDimension = new Map()
  for (const entry of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!entry || typeof entry.dimension !== 'string') continue
    const idx = indexByDimension.get(entry.dimension)
    if (idx === undefined) {
      indexByDimension.set(entry.dimension, merged.length)
      merged.push({ dimension: entry.dimension, values: unionStable(entry.values, []) })
    } else {
      merged[idx] = { ...merged[idx], values: unionStable(merged[idx].values, entry.values) }
    }
  }
  return merged
}

// Pure: alias rows sharing a physical_base resolve to ONE object (one creation
// job), never one job per alias name. A row without physical_base is its own base.
// Alias rows' `scenarios`/`covers_iterates` are UNIONED into the merged object
// (deduped, stable order) rather than dropped — only the first row's fields
// survived before, silently losing every later alias row's coverage.
export function resolvePhysicalFixtures(rows = []) {
  const objects = []
  const aliasIndex = {}
  for (const row of rows) {
    const base = String(row?.physical_base ?? row?.name ?? '').trim() || row?.name
    aliasIndex[row.name] = base
    const existingIdx = objects.findIndex((o) => o.name === base)
    const aliases = row.name === base ? [] : [row.name]
    if (existingIdx === -1) {
      objects.push({ ...row, name: base, physical_base: base, aliases })
    } else {
      const existing = objects[existingIdx]
      objects[existingIdx] = {
        ...existing,
        aliases: aliases.length > 0 && !existing.aliases.includes(row.name) ? [...existing.aliases, row.name] : existing.aliases,
        scenarios: unionStable(existing.scenarios, row.scenarios),
        covers_iterates: unionCoversIterates(existing.covers_iterates, row.covers_iterates),
      }
    }
  }
  return { objects, aliasIndex }
}

// Pure: manifest-shaped normalization — only strategy_object rows stay in
// strategy_objects; everything typed otherwise moves to environment_prerequisites;
// physical aliases dedupe into one object (carrying the union of their
// scenarios/covers_iterates). Any `iteration_fixture_bindings[].fixture_name`
// naming an alias is remapped via `aliasIndex` to the merged object's canonical
// name, so a binding written against an alias row keeps resolving after the
// alias disappears into its merged physical object. Non-manifest shapes pass through.
export function normalizeObjectsManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.strategy_objects)) return manifest
  const { strategy_objects, environment_prerequisites } = partitionPrerequisites(manifest.strategy_objects)
  const { objects, aliasIndex } = resolvePhysicalFixtures(strategy_objects)
  const existing = Array.isArray(manifest.environment_prerequisites) ? manifest.environment_prerequisites : []
  const bindings = Array.isArray(manifest.iteration_fixture_bindings)
    ? manifest.iteration_fixture_bindings.map((b) => ({ ...b, fixture_name: aliasIndex[b?.fixture_name] ?? b?.fixture_name }))
    : manifest.iteration_fixture_bindings
  const scenarioDependencies = Array.isArray(manifest.scenario_dependencies)
    ? manifest.scenario_dependencies.map((dependency) => ({
        ...dependency,
        prerequisites: Array.isArray(dependency.prerequisites)
          ? dependency.prerequisites.map((prerequisite) => prerequisite?.kind === 'strategy_object'
              ? { ...prerequisite, name: aliasIndex[prerequisite.name] ?? prerequisite.name }
              : { ...prerequisite })
          : dependency.prerequisites,
      }))
    : manifest.scenario_dependencies
  return {
    ...manifest,
    strategy_objects: objects,
    environment_prerequisites: [...existing, ...environment_prerequisites],
    ...(manifest.iteration_fixture_bindings !== undefined ? { iteration_fixture_bindings: bindings } : {}),
    ...(manifest.scenario_dependencies !== undefined ? { scenario_dependencies: scenarioDependencies } : {}),
  }
}

function feasibilityEvidenceErrors(fixture, resolves) {
  const status = fixture.feasibility?.status
  if (status === undefined) return []
  if (!FEASIBILITY_STATES.includes(status)) return [`fixture "${fixture.name}": unknown feasibility status "${status}" (allowed: ${FEASIBILITY_STATES.join('/')})`]
  if (status === 'verified' && !refsResolve(fixture.feasibility.evidence_refs ?? [], resolves)) {
    return [`fixture "${fixture.name}": feasibility "verified" requires evidence references that resolve — an evidence-free verified declaration is rejected and must stay "unverified"`]
  }
  if (status === 'unsupported' && !refsResolve(fixture.feasibility.evidence_refs ?? [], resolves)
    && deriveFeasibilityFromAttempts(fixture.attempts ?? []).status !== 'unsupported') {
    return [`fixture "${fixture.name}": "unsupported" requires authoritative evidence or two reproducible clean-session failures with the same diagnosed limitation`]
  }
  return []
}

function routeErrors(fixture, resolves) {
  const errors = []
  if (fixture.creation_route !== undefined && !CREATION_ROUTES.includes(fixture.creation_route)) errors.push(`fixture "${fixture.name}": unknown creation route "${fixture.creation_route}"`)
  if (fixture.execution_route !== undefined && !EXECUTION_ROUTES.includes(fixture.execution_route)) errors.push(`fixture "${fixture.name}": unknown execution route "${fixture.execution_route}"`)
  if (fixture.requires_native_editor === true) {
    if (fixture.creation_route === 'browser' || fixture.execution_route === 'browser') {
      errors.push(`fixture "${fixture.name}": Report Editor/Dashboard Editor/native-shell authoring cannot bind a Library-only browser route — use workstation_native_editor`)
    }
    if (fixture.execution_route === 'workstation_via_webstation') {
      errors.push(`fixture "${fixture.name}": WebStation never substitutes for Report Editor/Dashboard Editor/native-shell behavior — use workstation_native_editor`)
    }
    return errors
  }
  if (fixture.execution_route === 'workstation_via_webstation') {
    const caps = Array.isArray(fixture.capabilities) ? fixture.capabilities : []
    const parity = fixture.parity_evidence ?? {}
    const unproven = caps.filter((cap) => !refsResolve(parity[cap] ?? [], resolves))
    if (caps.length === 0 || unproven.length > 0) {
      errors.push(`fixture "${fixture.name}": workstation_via_webstation requires capability-level parity evidence${unproven.length ? ` for ${unproven.join(', ')}` : ''} — without it, use workstation_native_editor`)
    }
  }
  return errors
}

// Pure: every violated fixture rule as a message. `resolves` is the frozen
// evidence resolver injected at the boundary (bare id-token check by default —
// free-text citations never resolve).
export function collectFixtureErrors(fixture, { resolves = isIdToken } = {}) {
  if (!fixture || typeof fixture !== 'object') return ['fixture declaration must be an object']
  return [...feasibilityEvidenceErrors(fixture, resolves), ...routeErrors(fixture, resolves)]
}

// P0/P1 finalization requires SOME verified route (not necessarily browser).
// Required manual/native/mobile gates keep P0/P1 priority and block completion
// until evidence exists. P2/P3 unverified fixtures stay visible, never blocking.
export function collectFinalizationBlockers(fixtures = []) {
  return fixtures.filter((f) => isP01(f?.priority) && !['verified', 'unsupported'].includes(f?.feasibility?.status)).map((f) => {
    const gated = ['manual', 'mobile', 'workstation_native_editor'].includes(f.execution_route)
    return gated
      ? `fixture "${f.name}": required ${f.execution_route} gate keeps P0/P1 priority and blocks overall completion until evidence exists (status "${f.feasibility?.status ?? 'missing'}")`
      : `fixture "${f.name}": P0/P1 finalization requires SOME verified route (not necessarily browser) — status "${f.feasibility?.status ?? 'missing'}" blocks`
  })
}
