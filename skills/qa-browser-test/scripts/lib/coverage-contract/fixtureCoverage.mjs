// Pure: Stage-2 fixture coverage — completeness + referential-integrity validator.
//
// Consumes parseQaPlan's `scenario.iterates[]` (Task 1's declaration grammar) as the
// source of truth for every declared `(source_scenario_id, dimension, value)` member,
// and `objects_to_create.json`'s `iteration_fixture_bindings[]` plus each fixture's own
// `covers_iterates[]` as the proposed coverage. No fuzzy matching anywhere — a member is
// covered only when a binding names it exactly AND the named fixture exists AND that
// fixture's own `covers_iterates[]` advertises the exact same `(dimension, value)`.
//
// Two independent failure signals, both required for `ok`:
//   - `missing`  — a declared member with no valid binding at all (completeness).
//   - `dangling` — a binding that fails referential integrity (unknown fixture, or a
//     fixture that does not advertise the value it claims to bind).
// A binding that is dangling also leaves its member `missing`, since the value remains
// effectively unbound — see the "no fuzzy matching" contract in the task brief.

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

// Pure: declared members with no valid (existing, advertising) binding.
function findMissing(declaredMembers, bindings, fixtureLookup) {
  return declaredMembers.filter((member) => {
    const matching = bindings.filter((binding) => bindingMatchesMember(binding, member))
    return !matching.some((binding) => bindingIsValid(binding, fixtureLookup))
  })
}

export function validateFixtureCoverage(parsedPlan, objectsToCreate) {
  const declaredMembers = collectDeclaredMembers(parsedPlan)
  const bindings = objectsToCreate?.iteration_fixture_bindings || []
  const fixtureLookup = buildFixtureLookup(objectsToCreate)

  const dangling = findDangling(bindings, fixtureLookup)
  const missing = findMissing(declaredMembers, bindings, fixtureLookup)

  return { ok: missing.length === 0 && dangling.length === 0, missing, dangling }
}
