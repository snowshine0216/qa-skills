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
// per declared member: one fixture legitimately covering MANY different members is fine
// (many-to-one), but a single member resolved by MORE THAN ONE binding is ambiguous and
// must fail the contract even when every individual binding is otherwise valid.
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

// Pure: string key identifying the (source_scenario_id, dimension, value) member a
// binding claims to resolve — used only to group bindings, never surfaced directly.
function memberKeyOf(binding) {
  return JSON.stringify([binding.source_scenario_id, binding.dimension, binding.value])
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

export function validateFixtureCoverage(parsedPlan, objectsToCreate) {
  const declaredMembers = collectDeclaredMembers(parsedPlan)
  const bindings = objectsToCreate?.iteration_fixture_bindings || []
  const fixtureLookup = buildFixtureLookup(objectsToCreate)

  const dangling = [...findDangling(bindings, fixtureLookup), ...findDuplicateBindings(bindings)]
  const missing = findMissing(declaredMembers, bindings, fixtureLookup)

  return { ok: missing.length === 0 && dangling.length === 0, missing, dangling }
}
