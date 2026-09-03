import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
import { semanticIdFor, classifyOracleKind } from '../risk/semanticId.mjs'
import { projectObservableIterates } from '../execution/executionObservableProjection.mjs'
import { closingProperties } from './closedClaims.mjs'
import { renderExpected, renderTriggerAction } from './expectedProjection.mjs'
import { expectedSha256 } from './closure.mjs'

const trimmed = (value) => String(value ?? '').trim()

function pairedSteps(scenario) {
  return (Array.isArray(scenario?.steps) ? scenario.steps : []).filter((step) => (
    trimmed(step?.action) !== '' && trimmed(step?.expected) !== ''
  ))
}

function checkIdFor(step, scenario) {
  const values = projectObservableIterates(scenario?.iterates, {})
  return semanticIdFor('check', {
    action: step.action,
    oracle_kind: classifyOracleKind(step.expected),
    values: values.map((row) => `${row.dimension}=${row.executed}`),
  })
}

function requirementId(featureId, scenario) {
  return semanticIdFor('req', {
    feature_id: featureId,
    scenario_id: scenario.id,
    title: scenario.title,
  })
}

function formatCoords(coordinates) {
  return (coordinates || [])
    .filter((entry) => entry?.kind === 'platform' || (entry?.token && entry?.mode))
    .map((entry) => `${entry.token}/${entry.mode}`)
    .join(' ')
}

function hasOutOfScopeRow(planText, claim) {
  const coords = formatCoords(claim.coverage_coordinates)
  const heading = /\bout of scope\b/i.test(planText)
  const named = planText.includes(`Out of scope: ${claim.claim_key} at ${coords}`)
    || planText.includes(`${claim.claim_key} ${coords}`)
  return heading && named
}

function claimPlatformCoords(claim) {
  return (claim.coverage_coordinates || []).filter((entry) => (
    entry?.kind === 'platform' || (entry?.token && entry?.mode)
  ))
}

function matrixIncludesClaim(scenario, claim) {
  const matrix = Array.isArray(scenario?.matrix) ? scenario.matrix : []
  return claimPlatformCoords(claim).every((coord) => (
    matrix.some((row) => row?.surface === coord.token && row?.mode === coord.mode)
  ))
}

function occupancyKey(row) {
  return `${row.requirement_id}\0${row.action}\0${row.expected}`
}

function findExecutableMatch(claim, scenarios) {
  const properties = closingProperties(claim)
  const action = renderTriggerAction(properties)
  const expected = renderExpected(properties)
  const actionHits = []
  for (const scenario of scenarios) {
    if (!matrixIncludesClaim(scenario, claim)) continue
    for (const step of pairedSteps(scenario)) {
      if (trimmed(step.action) !== action) continue
      actionHits.push({ scenario, step, expectedMatch: trimmed(step.expected) === expected })
    }
  }
  return { action, expected, actionHits }
}

function executableCovering(claim, scenarios, featureId, includeCheckIds, fail) {
  const { action, expected, actionHits } = findExecutableMatch(claim, scenarios)
  const exact = actionHits.filter((row) => row.expectedMatch)
  if (exact.length === 0) {
    if (actionHits.length > 0) fail(`claim ${claim.claim_key} expected bytes do not match renderer`)
    else fail(`in-scope claim ${claim.claim_key} has no covering`)
    return null
  }
  if (claim.unconfirmed) {
    fail(`leftover unconfirmed row ${claim.claim_key} has executable coverage`)
    return null
  }
  const { scenario, step } = exact[0]
  const covering_ids = [requirementId(featureId, scenario)]
  if (includeCheckIds) covering_ids.push(checkIdFor(step, scenario))
  return {
    claim_key: claim.claim_key,
    covering_kind: 'executable',
    covering_ids,
    action,
    expected,
    expected_sha256: expectedSha256(expected),
    requirement_id: covering_ids[0],
  }
}

function outOfScopeCovering(claim, planText, fail) {
  if (!hasOutOfScopeRow(planText, claim)) {
    fail(`overlay out-of-scope claim ${claim.claim_key} is missing from the Out of Scope section`)
    return null
  }
  return {
    claim_key: claim.claim_key,
    covering_kind: 'out_of_scope',
    covering_ids: [],
    action: null,
    expected: null,
    expected_sha256: null,
  }
}

function dispositionCovering(claim, scenarios, featureId, fail) {
  const kinds = new Set(['deferred', 'manual', 'lower_level'])
  if (!kinds.has(claim.covering_kind)) {
    fail(`in-scope claim ${claim.claim_key} has no covering`)
    return null
  }
  const ids = scenarios.map((scenario) => requirementId(featureId, scenario))
  if (ids.length === 0) {
    fail(`in-scope claim ${claim.claim_key} has no covering`)
    return null
  }
  return {
    claim_key: claim.claim_key,
    covering_kind: claim.covering_kind,
    covering_ids: ids,
    action: null,
    expected: null,
    expected_sha256: null,
  }
}

export function coveringKeysForStep(step, coverings = []) {
  const action = trimmed(step?.action)
  const expected = trimmed(step?.expected ?? step?.oracle)
  const hit = coverings.find((row) => (
    row.covering_kind === 'executable' && row.action === action && row.expected === expected
  ))
  return hit ? [hit.claim_key] : []
}

export function joinCoverings({
  featureId,
  planText,
  claims = [],
  includeCheckIds = false,
} = {}) {
  const scenarios = executionScenariosFromPlan(planText)
  const failures = []
  const fail = (message) => failures.push(message)
  const coverings = []
  const occupied = new Set()
  for (const claim of claims) {
    if (claim.unresolved) {
      fail(`claim ${claim.claim_key} is unresolved`)
      continue
    }
    if (claim.covering_kind === 'out_of_scope') {
      const row = outOfScopeCovering(claim, planText, fail)
      if (row) coverings.push(row)
      continue
    }
    if (claim.covering_kind === 'executable') {
      const row = executableCovering(claim, scenarios, featureId, includeCheckIds, fail)
      if (!row) continue
      const occupancy = occupancyKey(row)
      if (occupied.has(occupancy)) {
        fail(`duplicate covering occupancy for ${claim.claim_key}`)
        continue
      }
      occupied.add(occupancy)
      coverings.push(row)
      continue
    }
    const row = dispositionCovering(claim, scenarios, featureId, fail)
    if (row) coverings.push(row)
  }
  return { ok: failures.length === 0, failures, coverings }
}
