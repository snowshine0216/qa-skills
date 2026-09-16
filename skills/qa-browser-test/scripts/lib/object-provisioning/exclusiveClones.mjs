// Pure: exclusive-clone aliasing and owner planning (S2.2).
// cloneAlias is the single formatter every later stage imports.
import { deriveAccessMode, deriveIsolation } from './accessMode.mjs'

export function surfaceSlug(surface) {
  return String(surface).toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

function scenarioDigits(scenarioId) {
  const digits = String(scenarioId ?? '').match(/(\d+)(?!.*\d)/)?.[1] ?? '0'
  return digits.padStart(2, '0')
}

/** Pure: `${base}__xNN` with an optional surface slug when `surface` is set. */
export function cloneAlias({ baseAlias, scenarioId, surface }) {
  const stem = `${baseAlias}__x${scenarioDigits(scenarioId)}`
  if (surface == null || surface === '') return stem
  return `${stem}-${surfaceSlug(surface)}`
}

function listOf(owner, key) {
  return Array.isArray(owner?.[key]) ? owner[key] : []
}

function allBindings(aggregate) {
  return [
    ...listOf(aggregate, 'iteration_fixture_bindings'),
    ...listOf(aggregate, 'acceptance_fixture_bindings'),
  ]
}

function indexScenarios(scenarios) {
  return new Map((Array.isArray(scenarios) ? scenarios : [])
    .filter((scenario) => scenario?.id)
    .map((scenario) => [scenario.id, scenario]))
}

function entryNameIndex(aggregate) {
  return new Map(
    [...listOf(aggregate, 'strategy_objects'), ...listOf(aggregate, 'standalone_files')]
      .filter((entry) => typeof entry?.name === 'string')
      .map((entry) => [entry.name, entry]),
  )
}

function ownerKey(scenarioId, surface, base) {
  return JSON.stringify([scenarioId, surface, base])
}

function missingWarning({ alias, scenarioId, surface }) {
  return {
    code: 'CLONE_BASE_MISSING',
    alias,
    scenario_id: scenarioId,
    surface,
    detail: `base ${alias} is absent from the aggregate`,
  }
}

/** Pure: unique exclusive (scenario, surface, base) owners plus missing-base warnings. */
export function collectOwners({ scenarios, aggregate }) {
  const byId = indexScenarios(scenarios)
  const names = entryNameIndex(aggregate)
  return allBindings(aggregate).reduce((acc, binding) => {
    const scenarioId = binding?.source_scenario_id
    const base = binding?.fixture_name
    if (!scenarioId || typeof base !== 'string') return acc
    const surface = binding.surface ?? null
    const key = ownerKey(scenarioId, surface, base)
    if (acc.seen.has(key)) return acc
    const seen = new Set(acc.seen).add(key)
    const derived = deriveIsolation({ scenario: byId.get(scenarioId) })
    if (derived.isolation !== 'exclusive') return { ...acc, seen }
    const entry = names.get(base)
    if (!entry) {
      return { ...acc, seen, warnings: [...acc.warnings, missingWarning({ alias: base, scenarioId, surface })] }
    }
    if (entry.source === 'clone') return { ...acc, seen }
    return {
      ...acc,
      seen,
      owners: [...acc.owners, { scenario_id: scenarioId, surface, base, isolation_source: derived.source }],
    }
  }, { owners: [], warnings: [], seen: new Set() })
}

function scopedSurfaces(owners) {
  return owners.reduce((acc, owner) => {
    const key = ownerKey(owner.scenario_id, null, owner.base)
    const current = acc.get(key) ?? new Set()
    const next = owner.surface == null ? current : new Set(current).add(owner.surface)
    return new Map(acc).set(key, next)
  }, new Map())
}

function aliasFor(owner, surfaces) {
  const scoped = surfaces.get(ownerKey(owner.scenario_id, null, owner.base))
  const slugSurface = scoped && scoped.size > 1 ? owner.surface : null
  return cloneAlias({ baseAlias: owner.base, scenarioId: owner.scenario_id, surface: slugSurface })
}

function baseAppearanceIndex(aggregate) {
  return new Map(listOf(aggregate, 'strategy_objects').map((entry, index) => [entry.name, index]))
}

function scenarioNumber(scenarioId) {
  return Number(scenarioDigits(scenarioId))
}

function compareClones(left, right, appearance) {
  const baseDelta = (appearance.get(left.base) ?? Number.POSITIVE_INFINITY)
    - (appearance.get(right.base) ?? Number.POSITIVE_INFINITY)
  if (baseDelta !== 0) return baseDelta
  const scenarioDelta = scenarioNumber(left.scenario_id) - scenarioNumber(right.scenario_id)
  if (scenarioDelta !== 0) return scenarioDelta
  return String(left.surface ?? '').localeCompare(String(right.surface ?? ''))
}

function classifyBinder({ scenario }) {
  const { isolation } = deriveIsolation({ scenario })
  if (isolation === 'exclusive') return 'exclusive'
  return deriveAccessMode({ scenario }) === 'mutate' ? 'forced' : 'reader'
}

function scenarioBasePairs({ aggregate, scenarios }) {
  const byId = indexScenarios(scenarios)
  const names = entryNameIndex(aggregate)
  return allBindings(aggregate).reduce((acc, binding) => {
    const scenarioId = binding?.source_scenario_id
    const base = binding?.fixture_name
    if (!scenarioId || typeof base !== 'string') return acc
    const key = `${scenarioId}\0${base}`
    if (acc.seen.has(key)) return acc
    const seen = new Set(acc.seen).add(key)
    const entry = names.get(base)
    if (!entry || entry.source === 'clone') return { ...acc, seen }
    return { ...acc, seen, pairs: [...acc.pairs, { scenarioId, base, scenario: byId.get(scenarioId) }] }
  }, { seen: new Set(), pairs: [] }).pairs
}

function summarizeBases({ scenarios, aggregate, clones }) {
  const cloneCount = clones.reduce((counts, clone) => ({
    ...counts,
    [clone.base]: (counts[clone.base] ?? 0) + 1,
  }), {})
  const classified = scenarioBasePairs({ aggregate, scenarios }).reduce((acc, pair) => {
    const kind = classifyBinder(pair)
    if (kind === 'exclusive') return acc
    const current = acc.get(pair.base) ?? { readers: [], forced: [] }
    const next = kind === 'forced'
      ? { ...current, forced: [...current.forced, pair.scenarioId] }
      : { ...current, readers: [...current.readers, pair.scenarioId] }
    return new Map(acc).set(pair.base, next)
  }, new Map())
  return listOf(aggregate, 'strategy_objects')
    .map((entry) => entry.name)
    .filter((alias) => (cloneCount[alias] ?? 0) > 0 || (classified.get(alias)?.forced.length ?? 0) > 0)
    .map((alias) => ({
      alias,
      clone_count: cloneCount[alias] ?? 0,
      shared_reader_count: classified.get(alias)?.readers.length ?? 0,
      forced_shared_mutators: classified.get(alias)?.forced ?? [],
    }))
}

/** Pure: plan clone aliases for exclusive owners of the aggregate's bindings. */
export function planExclusiveClones({ scenarios, aggregate }) {
  const { owners, warnings } = collectOwners({ scenarios, aggregate })
  const surfaces = scopedSurfaces(owners)
  const appearance = baseAppearanceIndex(aggregate)
  const clones = owners
    .map((owner) => ({
      alias: aliasFor(owner, surfaces),
      base: owner.base,
      scenario_id: owner.scenario_id,
      surface: owner.surface,
      isolation_source: owner.isolation_source,
    }))
    .toSorted((left, right) => compareClones(left, right, appearance))
  return { clones, bases: summarizeBases({ scenarios, aggregate, clones }), warnings }
}
