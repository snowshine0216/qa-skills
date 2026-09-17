const candidateId = (candidate) => candidate.id ?? candidate.unit_id
const normalizedPriority = (value) => String(value ?? '').trim().toUpperCase()
const canonicalIds = (values) => [...new Set(values)].sort()
const sameArray = (left, right) => JSON.stringify(left) === JSON.stringify(right)

export function normalizedExpression(value) {
  return String(value ?? '').trim()
}

export function selectorOf(expression) {
  const normalized = normalizedExpression(expression)
  if (!normalized) return { kind: 'all', value: null }
  const priority = normalized.match(/^priority\s*:\s*(P\d+)$/i)
  if (priority) return { kind: 'priority', value: normalizedPriority(priority[1]) }
  return {
    kind: 'ids',
    value: canonicalIds(normalized.split(',').map((id) => id.trim()).filter(Boolean)),
  }
}

export function expressionOf(selector) {
  if (selector.kind === 'all') return null
  if (selector.kind === 'priority') return `priority:${selector.value}`
  return selector.value.join(',')
}

export function scenarioIdOfUnitId(token) {
  return String(token).split('--')[0]
}

function unknownSelectorIds(candidates, selector) {
  const known = new Set(candidates.map(candidateId))
  return selector.value.filter((id) => !known.has(id))
}

function selectedCandidates(candidates, selector) {
  if (selector.kind === 'all') return candidates
  if (selector.kind === 'priority') {
    return candidates.filter((candidate) => normalizedPriority(candidate.priority) === selector.value)
  }
  const unknown = unknownSelectorIds(candidates, selector)
  if (unknown.length > 0) {
    throw new Error(`--scenario contains unknown scenario id(s): ${unknown.join(', ')}`)
  }
  const requested = new Set(selector.value)
  return candidates.filter((candidate) => requested.has(candidateId(candidate)))
}

export function projectExecutionScope({ expression, candidates = [], sourceDigest = null }) {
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
  }
}

function structureReasons(scope, ids, sourceDigest) {
  const reasons = []
  const selected = Array.isArray(scope.selected_ids) ? scope.selected_ids : []
  const excluded = Array.isArray(scope.excluded_ids) ? scope.excluded_ids : []
  const selector = scope.selector
  if (scope.schema_version !== 1) reasons.push('schema_version must be 1')
  if (!ids.every((id) => typeof id === 'string' && id.length > 0)) reasons.push('candidate ids must be non-empty strings')
  if (new Set(ids).size !== ids.length) reasons.push('candidate ids must be unique')
  if (!(selector && ['all', 'priority', 'ids'].includes(selector.kind))) reasons.push('selector is missing or invalid')
  if (!selected.every((id) => typeof id === 'string')) reasons.push('selected_ids must contain strings')
  if (!excluded.every((id) => typeof id === 'string')) reasons.push('excluded_ids must contain strings')
  if (new Set(selected).size !== selected.length) reasons.push('selected_ids contains duplicates')
  if (new Set(excluded).size !== excluded.length) reasons.push('excluded_ids contains duplicates')
  if (!(typeof scope.created_at === 'string' && scope.created_at.length > 0)) reasons.push('created_at is missing')
  if (sourceDigest !== null && scope.source_digest !== sourceDigest) reasons.push('source_digest does not match')
  return reasons
}

function partitionReasons(scope, candidates, sourceDigest) {
  const selector = scope.selector
  if (!selector || !['all', 'priority', 'ids'].includes(selector.kind)) return []
  const selected = Array.isArray(scope.selected_ids) ? scope.selected_ids : []
  const excluded = Array.isArray(scope.excluded_ids) ? scope.excluded_ids : []
  const priorities = Array.isArray(scope.selected_priorities) ? scope.selected_priorities : []
  try {
    const expected = projectExecutionScope({ expression: scope.expression, candidates, sourceDigest })
    return [
      JSON.stringify(selectorOf(scope.expression)) === JSON.stringify(selector) ? null : 'expression and selector disagree',
      sameArray(selected, expected.selected_ids) ? null : 'selected_ids do not match selector and candidates',
      sameArray(excluded, expected.excluded_ids) ? null : 'selected/excluded ids do not form the candidate partition',
      sameArray(priorities, expected.selected_priorities) ? null : 'selected_priorities do not match selected candidates',
    ].filter(Boolean)
  } catch (error) {
    return [error.message]
  }
}

export function executionScopeReasons(scope, { candidates = [], sourceDigest = null } = {}) {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) return ['scope must be an object']
  return [...structureReasons(scope, candidates.map(candidateId), sourceDigest), ...partitionReasons(scope, candidates, sourceDigest)]
}

function scenarioIdsForPriority(selector, scenarios) {
  const ids = (scenarios ?? [])
    .filter((scenario) => normalizedPriority(scenario.priority) === selector.value)
    .map((scenario) => scenario.id)
  return [...new Set(ids)].sort()
}

export function scenarioIdsForExpression({ expression, scenarios }) {
  const selector = selectorOf(expression)
  if (selector.kind === 'all') return null
  if (selector.kind === 'priority') return scenarioIdsForPriority(selector, scenarios)
  return [...new Set(selector.value.map(scenarioIdOfUnitId))].sort()
}
