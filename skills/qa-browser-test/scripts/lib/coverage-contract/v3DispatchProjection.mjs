import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
// Pure projection from a frozen coverage-contract v3 manifest to the scenario
// shape the existing browser executor accepts. The manifest remains authoritative;
// this is a dispatch view, not a second plan or progress store.

import {
  isLibrarySubscriptionNavigationScenario,
  SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION,
} from '../scenario-execution/librarySubscriptionNavigation.mjs'

function checksById(manifest) {
  return new Map((manifest?.checks ?? []).map((check) => [check.check_id, check]))
}

function stepsForUnit(unit, byId) {
  return (unit.check_ids ?? []).flatMap((id) => {
    const check = byId.get(id)
    if (!check || typeof check.action !== 'string' || !check.action.trim() || typeof check.oracle !== 'string' || !check.oracle.trim()) throw checkpointError('CHECKPOINT_DESCRIPTION_INVALID', { checkId: id })
    return [{
      description: `${check.action} → ${check.oracle}`,
      action: check.action,
      expected_result: check.oracle,
      blocking: unit.priority === 'P0' || unit.priority === 'P1',
      check_id: id,
    }]
  })
}

function projectedStatus(unit) {
  const explicitNonBrowserRoute = unit.execution_target?.kind === 'route'
    && unit.execution_target.route !== 'browser'
  return unit.initial_status === 'pending' && explicitNonBrowserRoute
    ? 'manual_required'
    : unit.initial_status
}

export function projectV3Scenarios(manifest) {
  const byId = checksById(manifest)
  return (manifest?.execution_units ?? []).map((unit) => {
    const status = projectedStatus(unit)
    const scenario = {
      id: unit.unit_id,
      title: `${unit.display_id} ${unit.role}${unit.canary_kind ? ` (${unit.canary_kind})` : ''}`,
      priority: unit.priority,
      status,
      testable: status === 'pending',
      route: unit.route,
      steps: stepsForUnit(unit, byId),
      depends_on: (unit.depends_on_campaigns ?? []).map((id) => `${id}:master`),
      v3: {
        checkpoint_generator_contract_version: 1,
        campaign_id: unit.campaign_id,
        role: unit.role,
        canary_kind: unit.canary_kind,
        surface: unit.surface,
        mode: unit.mode,
        route: unit.route,
        execution_target: unit.execution_target ?? null,
        fixture: unit.fixture,
        dependency_binding: unit.dependency_binding ?? null,
        check_ids: [...(unit.check_ids ?? [])],
      },
    }
    return isLibrarySubscriptionNavigationScenario(scenario)
      ? { ...scenario, subscription_navigation_contract_version: SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION }
      : scenario
  })
}
