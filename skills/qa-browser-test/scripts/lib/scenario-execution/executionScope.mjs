import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'

export const EXECUTION_SCOPE_FILENAME = 'execution_scope.json'

const candidateId = (candidate) => candidate.id ?? candidate.unit_id
const normalizedPriority = (value) => String(value ?? '').trim().toUpperCase()
const normalizedExpression = (value) => String(value ?? '').trim()
const canonicalIds = (values) => [...new Set(values)].sort()
const sameArray = (left, right) => JSON.stringify(left) === JSON.stringify(right)

function selectorOf(expression) {
  const normalized = normalizedExpression(expression)
  if (!normalized) return { kind: 'all', value: null }
  const priority = normalized.match(/^priority\s*:\s*(P\d+)$/i)
  if (priority) return { kind: 'priority', value: normalizedPriority(priority[1]) }
  return { kind: 'ids', value: canonicalIds(normalized.split(',').map((id) => id.trim()).filter(Boolean)) }
}

const expressionOf = (selector) => {
  if (selector.kind === 'all') return null
  if (selector.kind === 'priority') return `priority:${selector.value}`
  return selector.value.join(',')
}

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

function selectedCandidates(candidates, selector) {
  if (selector.kind === 'all') return candidates
  if (selector.kind === 'priority') {
    return candidates.filter((candidate) => normalizedPriority(candidate.priority) === selector.value)
  }
  const known = new Set(candidates.map(candidateId))
  const unknown = selector.value.filter((id) => !known.has(id))
  if (unknown.length > 0) throw new Error(`--scenario contains unknown scenario id(s): ${unknown.join(', ')}`)
  const requested = new Set(selector.value)
  return candidates.filter((candidate) => requested.has(candidateId(candidate)))
}

export function buildExecutionScope({ expression, candidates = [], sourceDigest = null }) {
  const selector = selectorOf(expression)
  const selected = selectedCandidates(candidates, selector)
  if (selector.kind !== 'all' && selected.length === 0) {
    throw new Error(`--scenario ${normalizedExpression(expression)} matched no scenarios`)
  }
  const selectedIds = selected.map(candidateId)
  const selectedSet = new Set(selectedIds)
  return {
    schema_version: 1,
    expression: expressionOf(selector),
    selector,
    selected_ids: selectedIds,
    excluded_ids: candidates.map(candidateId).filter((id) => !selectedSet.has(id)),
    selected_priorities: [...new Set(selected.map((candidate) => normalizedPriority(candidate.priority)).filter(Boolean))],
    source_digest: sourceDigest,
    created_at: nowIso(),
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
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) scopeError(['scope must be an object'])
  const ids = candidates.map(candidateId)
  const reasons = []
  const add = (condition, reason) => { if (!condition) reasons.push(reason) }
  const selected = Array.isArray(scope.selected_ids) ? scope.selected_ids : []
  const excluded = Array.isArray(scope.excluded_ids) ? scope.excluded_ids : []
  const priorities = Array.isArray(scope.selected_priorities) ? scope.selected_priorities : []
  const selector = scope.selector

  add(scope.schema_version === 1, 'schema_version must be 1')
  add(ids.every((id) => typeof id === 'string' && id.length > 0), 'candidate ids must be non-empty strings')
  add(new Set(ids).size === ids.length, 'candidate ids must be unique')
  add(selector && ['all', 'priority', 'ids'].includes(selector.kind), 'selector is missing or invalid')
  add(selected.every((id) => typeof id === 'string'), 'selected_ids must contain strings')
  add(excluded.every((id) => typeof id === 'string'), 'excluded_ids must contain strings')
  add(new Set(selected).size === selected.length, 'selected_ids contains duplicates')
  add(new Set(excluded).size === excluded.length, 'excluded_ids contains duplicates')
  add(typeof scope.created_at === 'string' && scope.created_at.length > 0, 'created_at is missing')
  if (sourceDigest !== null) add(scope.source_digest === sourceDigest, 'source_digest does not match')

  if (selector && ['all', 'priority', 'ids'].includes(selector.kind)) {
    try {
      const parsed = selectorOf(scope.expression)
      const expected = buildExecutionScope({ expression: scope.expression, candidates, sourceDigest })
      add(JSON.stringify(parsed) === JSON.stringify(selector), 'expression and selector disagree')
      add(sameArray(selected, expected.selected_ids), 'selected_ids do not match selector and candidates')
      add(sameArray(excluded, expected.excluded_ids), 'selected/excluded ids do not form the candidate partition')
      add(sameArray(priorities, expected.selected_priorities), 'selected_priorities do not match selected candidates')
    } catch (error) {
      reasons.push(error.message)
    }
  }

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

export function projectScenariosToScope(scenarios, scope) {
  if (scope.selector?.kind === 'all') return scenarios ?? []
  const selected = new Set(scope.selected_ids)
  return (scenarios ?? []).map((scenario) => selected.has(scenario.id)
    ? scenario
    : {
        ...scenario,
        status: 'out_of_scope',
        testable: false,
        status_reason: {
          code: 'EXECUTION_SCOPE_EXCLUDED',
          detail: `Excluded by frozen execution scope ${scope.expression ?? 'all'}`,
        },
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
