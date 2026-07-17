// Pure: secondary fixture-group parity (ADR 0024 decision 5 / plan D5). Secondary
// coverage groups by (surface, mode, reusable fixture); each group selects one
// highest-priority canary (P1 before P2 before P3, source order breaks ties), plus
// any `secondary_required` units and operator-promoted checks. Everything else in
// the group is `conditional` — predeclared, never `pass` or `skipped`.
//
// `units` (camelCase — an internal producer/consumer shape between manifestBuilder
// and this module, not a persisted JSON schema): one entry per secondary execution
// unit, each already carrying its representative `{dimension, value}` member and
// precomputed `checkId` — { unitId, sourceScenarioId, surface, mode, priority,
// dimension, value, checkId }.
// `bindings` is the raw Stage-2 `iteration_fixture_bindings[]` array (snake_case,
// exactly as read from objects_to_create.json / consumed by fixtureCoverage.mjs).

// Resolution must mirror manifestBuilder.mjs's resolveFixture exactly — a binding scoped
// to this unit's `surface` wins over a surface-blind one. If the two disagreed, a unit's
// group would key on a different fixture than its own check carries.
function fixtureForUnit(unit, bindings) {
  if (unit.dimension == null || unit.value == null) return null
  const matches = bindings.filter((binding) =>
    binding.source_scenario_id === unit.sourceScenarioId
    && binding.dimension === unit.dimension
    && binding.value === unit.value)
  const resolved = matches.find((binding) => binding.surface === unit.surface)
    ?? matches.find((binding) => binding.surface == null)
  return resolved ? resolved.fixture_name : null
}

// P1 < P2 < P3 ...; an unparseable/missing priority sorts last (defensive, never crashes).
function priorityRank(priority) {
  const match = /^P(\d+)$/.exec(priority || '')
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY
}

// Unambiguous joiner: surface/mode values can legitimately contain spaces, so a
// naive `${a} ${b} ${c}` join can collide two distinct triples onto the same
// string (see manifestBuilder.mjs's fixtureKey for the same class of bug).
function groupKey(unit, fixture) {
  return JSON.stringify([unit.surface, unit.mode, fixture ?? null])
}

function sortByPriorityThenOrder(members) {
  return [...members].sort((a, b) => {
    const rankDiff = priorityRank(a.priority) - priorityRank(b.priority)
    return rankDiff !== 0 ? rankDiff : a.order - b.order
  })
}

function requiredCheckIdsFor(sorted, canary, policy) {
  const secondaryRequiredUnitIds = new Set(policy?.secondaryRequiredUnitIds || [])
  const promotedCheckIds = new Set(policy?.promotedCheckIds || [])
  const required = new Set([canary.checkId])
  sorted.forEach((member) => {
    if (secondaryRequiredUnitIds.has(member.unitId) || promotedCheckIds.has(member.checkId)) {
      required.add(member.checkId)
    }
  })
  return required
}

export function buildSecondaryGroups(units, bindings, policy = {}) {
  const withFixture = (units || []).map((unit, index) => ({
    ...unit,
    fixture: fixtureForUnit(unit, bindings || []),
    order: index,
  }))

  const groups = new Map()
  withFixture.forEach((unit) => {
    const key = groupKey(unit, unit.fixture)
    groups.set(key, [...(groups.get(key) || []), unit])
  })

  return [...groups.values()].map((members) => {
    const sorted = sortByPriorityThenOrder(members)
    const canary = sorted[0]
    const requiredCheckIds = requiredCheckIdsFor(sorted, canary, policy)
    const conditionalCheckIds = sorted
      .filter((member) => !requiredCheckIds.has(member.checkId))
      .map((member) => member.checkId)

    return {
      surface: canary.surface,
      mode: canary.mode,
      fixture: canary.fixture,
      canaryCheckId: canary.checkId,
      requiredCheckIds: [...requiredCheckIds],
      conditionalCheckIds,
    }
  })
}
