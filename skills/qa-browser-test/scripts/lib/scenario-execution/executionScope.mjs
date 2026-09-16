import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import {
  executionScopeReasons,
  expressionOf,
  normalizedExpression,
  projectExecutionScope,
  selectorOf,
} from './scopeScenarioIds.mjs'
import { makeScopeSegment, validateScopeSegments } from './scopeSegments.mjs'

export const EXECUTION_SCOPE_FILENAME = 'execution_scope.json'

export function resolveFrozenScenarioExpression(frozenExpression, requestedExpression) {
  const frozen = normalizedExpression(frozenExpression)
  const requested = normalizedExpression(requestedExpression)
  if (!frozen) return requested || null
  if (!requested) return expressionOf(selectorOf(frozen))
  if (JSON.stringify(selectorOf(frozen)) !== JSON.stringify(selectorOf(requested))) {
    throw new Error(
      `--scenario "${requested}" conflicts with frozen execution scope request "${frozen}"`,
    )
  }
  return expressionOf(selectorOf(frozen))
}

export function buildExecutionScope({ expression, candidates = [], sourceDigest = null }) {
  const projection = projectExecutionScope({ expression, candidates, sourceDigest })
  const created_at = nowIso()
  return {
    ...projection,
    created_at,
    segments: [makeScopeSegment({
      index: 1,
      expression: projection.expression,
      selector: projection.selector,
      selected_ids: projection.selected_ids,
      added_ids: projection.selected_ids,
      created_at,
      source_digest: sourceDigest,
    })],
  }
}

function sameRequestedScope(existing, expression) {
  if (!normalizedExpression(expression)) return true
  const requested = selectorOf(expression)
  return JSON.stringify(requested) === JSON.stringify(existing.selector)
}

const scopeError = (reasons) => {
  throw new Error(`EXECUTION_SCOPE_INVALID: ${reasons.join('; ')}`)
}

export function validateExecutionScope(scope, { candidates = [], sourceDigest = null } = {}) {
  const segmentReasons = scope?.segments === undefined
    ? []
    : validateScopeSegments(scope, { candidates })
  const reasons = [...executionScopeReasons(scope, { candidates, sourceDigest }), ...segmentReasons]
  if (reasons.length > 0) scopeError(reasons)
  return scope
}

export async function resolveExecutionScope({ runDir, expression, candidates, sourceDigest = null }) {
  const path = join(runDir, EXECUTION_SCOPE_FILENAME)
  const existing = await readJson(path, null)
  if (existing) {
    validateExecutionScope(existing, { candidates, sourceDigest })
    if (!sameRequestedScope(existing, expression)) {
      throw new Error(
        `--scenario "${normalizedExpression(expression)}" conflicts with frozen execution scope ` +
        `"${existing.expression ?? 'all'}" in ${path}`,
      )
    }
    return existing
  }
  const scope = buildExecutionScope({ expression, candidates, sourceDigest })
  await writeJsonAtomic(path, scope)
  return scope
}

function isScopeExcluded(scenario) {
  return scenario.status === 'out_of_scope' && scenario.status_reason?.code === 'EXECUTION_SCOPE_EXCLUDED'
}

function restoreSelectedScenario(scenario) {
  const { status_reason: _ignored, ...rest } = scenario
  return { ...rest, status: 'pending', testable: true }
}

function excludedScenario(scenario, scope) {
  return {
    ...scenario,
    status: 'out_of_scope',
    testable: false,
    status_reason: {
      code: 'EXECUTION_SCOPE_EXCLUDED',
      detail: `Excluded by frozen execution scope ${scope.expression ?? 'all'}`,
    },
  }
}

export function projectScenariosToScope(scenarios, scope) {
  if (scope.selector?.kind === 'all') return scenarios ?? []
  const selected = new Set(scope.selected_ids)
  return (scenarios ?? []).map((scenario) => {
    if (!selected.has(scenario.id)) return excludedScenario(scenario, scope)
    return isScopeExcluded(scenario) ? restoreSelectedScenario(scenario) : scenario
  })
}

export function scopeV3Runtime(runtime, scope) {
  const selected = new Set(scope.selected_ids)
  const units = runtime.view.units.filter((unit) => selected.has(unit.unit_id))
  const campaignIds = new Set(units.map((unit) => unit.campaign_id))
  return {
    view: {
      ...runtime.view,
      campaigns: runtime.view.campaigns.filter((campaign) => campaignIds.has(campaign.id)),
      units,
    },
    document: runtime.document,
  }
}
