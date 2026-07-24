// Pure projection from a frozen coverage-contract v3 manifest to the scenario
// shape the existing browser executor accepts. The manifest remains authoritative;
// this is a dispatch view, not a second plan or progress store.

function checksById(manifest) {
  return new Map((manifest?.checks ?? []).map((check) => [check.check_id, check]))
}

function stepsForUnit(unit, byId) {
  return (unit.check_ids ?? []).flatMap((id) => {
    const check = byId.get(id)
    if (!check) return []
    return [{
      action: check.action,
      expected_result: check.oracle,
      blocking: unit.priority === 'P0' || unit.priority === 'P1',
      check_id: id,
    }]
  })
}

export function projectV3Scenarios(manifest) {
  const byId = checksById(manifest)
  return (manifest?.execution_units ?? []).map((unit) => ({
    id: unit.unit_id,
    title: `${unit.display_id} ${unit.role}${unit.canary_kind ? ` (${unit.canary_kind})` : ''}`,
    priority: unit.priority,
    status: unit.initial_status,
    testable: unit.initial_status === 'pending',
    steps: stepsForUnit(unit, byId),
    depends_on: (unit.depends_on_campaigns ?? []).map((id) => `${id}:master`),
    v3: {
      campaign_id: unit.campaign_id,
      role: unit.role,
      canary_kind: unit.canary_kind,
      surface: unit.surface,
      mode: unit.mode,
      fixture: unit.fixture,
      check_ids: [...(unit.check_ids ?? [])],
    },
  }))
}
