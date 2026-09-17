// Pure: mint exclusive clone entries and rewrite owner bindings (S2.2 / OD-1).
// Freeze stays untouched; callers feed the rewritten aggregate to buildManifest.
import { planExclusiveClones } from './exclusiveClones.mjs'

function listOf(owner, key) {
  return Array.isArray(owner?.[key]) ? owner[key] : []
}

function allBindings(aggregate) {
  return [
    ...listOf(aggregate, 'iteration_fixture_bindings'),
    ...listOf(aggregate, 'acceptance_fixture_bindings'),
  ]
}

function entryNameIndex(aggregate) {
  return new Map(
    [...listOf(aggregate, 'strategy_objects'), ...listOf(aggregate, 'standalone_files')]
      .filter((entry) => typeof entry?.name === 'string')
      .map((entry) => [entry.name, entry]),
  )
}

function ownerLookup(clones) {
  return new Map(clones.map((clone) => [
    JSON.stringify([clone.scenario_id, clone.surface ?? null, clone.base]),
    clone,
  ]))
}

/** Pure: qbt-objects-clone-entry/v1 row copied from `base` for one planned clone. */
export function buildCloneEntry({ base, clone, creationSteps }) {
  return {
    kind: 'strategy_object',
    name: clone.alias,
    object_type: base.object_type,
    source: 'clone',
    clone_of: base.name,
    clone_owner: { scenario_id: clone.scenario_id, surface: clone.surface ?? null },
    source_object_id: base.object_id ?? null,
    folder_path: base.folder_path,
    target_location: base.target_location,
    creation_profile: base.creation_profile,
    creation_steps: creationSteps,
    when_to_use: `Exclusive Save-As copy of ${base.name} for ${clone.scenario_id}`,
    scenarios: [clone.scenario_id],
    depends_on: [base.name],
    physical_base: clone.alias,
    aliases: [],
    covers_iterates: [],
    status: 'pending',
    created: false,
    reused_from_inventory: false,
    env_info: base.env_info,
    verified_capabilities: base.verified_capabilities,
  }
}

function rewriteOne(binding, lookup) {
  const clone = lookup.get(JSON.stringify([
    binding.source_scenario_id,
    binding.surface ?? null,
    binding.fixture_name,
  ]))
  if (!clone || binding.fixture_name === clone.alias) return binding
  return { ...binding, fixture_name: clone.alias }
}

/** Pure: rewrite fixture_name only on owner bindings whose fixture is that owner's base. */
export function rewriteBindings({ bindings, clones }) {
  const lookup = ownerLookup(clones)
  const next = (bindings ?? []).map((binding) => rewriteOne(binding, lookup))
  const rewritten = next.filter((binding, index) => binding !== (bindings ?? [])[index]).length
  return { bindings: next, rewritten }
}

function reusedAliases(aggregate) {
  const names = entryNameIndex(aggregate)
  return allBindings(aggregate).reduce((acc, binding) => {
    const entry = names.get(binding?.fixture_name)
    if (entry?.source !== 'clone' || acc.seen.has(entry.name)) return acc
    return { seen: new Set(acc.seen).add(entry.name), aliases: [...acc.aliases, entry.name] }
  }, { seen: new Set(), aliases: [] }).aliases
}

function mintEntries({ aggregate, clones, buildCreationSteps }) {
  const names = entryNameIndex(aggregate)
  return clones.map((clone) => {
    const base = names.get(clone.base)
    const creationSteps = buildCreationSteps({
      alias: clone.alias,
      base,
      sourceObjectId: base.object_id ?? null,
      folderPath: base.folder_path,
    })
    return buildCloneEntry({ base, clone, creationSteps })
  })
}

/** Pure: append clones, rewrite exclusive bindings; no-owner input is returned ===. */
export function applyExclusiveClones({ aggregate, scenarios, buildCreationSteps }) {
  const plan = planExclusiveClones({ scenarios, aggregate })
  const reused = reusedAliases(aggregate)
  if (plan.clones.length === 0) {
    return { aggregate, plan, changes: { minted: [], reused, rewritten_bindings: 0 } }
  }
  const iteration = rewriteBindings({ bindings: aggregate.iteration_fixture_bindings, clones: plan.clones })
  const acceptance = rewriteBindings({ bindings: aggregate.acceptance_fixture_bindings, clones: plan.clones })
  return {
    aggregate: {
      ...aggregate,
      strategy_objects: [...listOf(aggregate, 'strategy_objects'), ...mintEntries({ aggregate, clones: plan.clones, buildCreationSteps })],
      iteration_fixture_bindings: iteration.bindings,
      acceptance_fixture_bindings: acceptance.bindings,
    },
    plan,
    changes: {
      minted: plan.clones.map((clone) => clone.alias),
      reused: [],
      rewritten_bindings: iteration.rewritten + acceptance.rewritten,
    },
  }
}
