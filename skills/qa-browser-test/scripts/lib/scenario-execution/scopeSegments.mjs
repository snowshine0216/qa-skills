import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import {
  executionScopeReasons,
  projectExecutionScope,
  scenarioIdOfUnitId,
} from './scopeScenarioIds.mjs'

export function segmentRequestSha256({ expression, selected_ids }) {
  return sha256Bytes(canonicalLeanJson({ expression, selected_ids }))
}

function addedScenarioIds(addedIds) {
  return [...new Set((addedIds ?? []).map(scenarioIdOfUnitId))].sort()
}

export function makeScopeSegment({
  index, expression, selector, selected_ids, added_ids, created_at, source_digest,
}) {
  return {
    index,
    expression,
    selector,
    selected_ids,
    added_ids,
    added_scenario_ids: addedScenarioIds(added_ids),
    created_at,
    request_sha256: segmentRequestSha256({ expression, selected_ids }),
    source_digest,
  }
}

export function unionExpression(ids) {
  return [...new Set(ids)].sort().join(',')
}

export function normalizeScopeSegments(scope) {
  if (scope?.segments !== undefined) return Array.isArray(scope.segments) ? scope.segments : []
  const selectedIds = Array.isArray(scope?.selected_ids) ? scope.selected_ids : []
  return [makeScopeSegment({
    index: 1,
    expression: scope?.expression,
    selector: scope?.selector,
    selected_ids: selectedIds,
    added_ids: selectedIds,
    created_at: scope?.created_at,
    source_digest: scope?.source_digest,
  })]
}

function segmentIndexReasons(segments) {
  if (segments.every((segment, index) => segment?.index === index + 1)) return []
  return ['segments indices must be 1..n contiguous']
}

function segmentSubsetReasons(segments, candidates) {
  const allowed = new Set(candidates.map((candidate) => candidate.id ?? candidate.unit_id))
  const hasUnknown = segments.some((segment) => {
    const ids = Array.isArray(segment?.selected_ids) ? segment.selected_ids : []
    return ids.some((id) => !allowed.has(id))
  })
  return hasUnknown ? ['segment selected_ids must be a subset of candidate ids'] : []
}

function sameIdSet(left, right) {
  const leftSet = new Set(left)
  const rightSet = new Set(right)
  return leftSet.size === rightSet.size && [...leftSet].every((id) => rightSet.has(id))
}

function segmentUnionReasons(scope) {
  const selected = Array.isArray(scope.selected_ids) ? scope.selected_ids : []
  const union = scope.segments.flatMap((segment) => (
    Array.isArray(segment?.selected_ids) ? segment.selected_ids : []
  ))
  return sameIdSet(union, selected) ? [] : ['segments union does not match selected_ids']
}

export function validateScopeSegments(scope, { candidates = [] } = {}) {
  if (!Array.isArray(scope?.segments)) return ['segments must be an array']
  return [
    ...segmentIndexReasons(scope.segments),
    ...segmentSubsetReasons(scope.segments, candidates),
    ...segmentUnionReasons(scope),
  ]
}

function continuationRefused(reason, detail) {
  return { ok: false, reason, detail }
}

function existingScopeReasons(existing, { candidates, sourceDigest }) {
  const reasons = executionScopeReasons(existing, { candidates, sourceDigest })
  if (existing?.segments === undefined) return reasons
  return [...reasons, ...validateScopeSegments(existing, { candidates })]
}

function requestedProjection({ expression, candidates, sourceDigest }) {
  try {
    return { ok: true, projection: projectExecutionScope({ expression, candidates, sourceDigest }) }
  } catch (error) {
    return continuationRefused('scenario_selector_invalid', error.message)
  }
}

function addedIdsFor(existing, requestedIds) {
  const previous = new Set(existing?.selected_ids ?? [])
  return requestedIds.filter((id) => !previous.has(id))
}

function appendContinuationSegment({ existing, requested, addedIds, candidates, sourceDigest, now }) {
  const previous = normalizeScopeSegments(existing)
  const projection = projectExecutionScope({
    expression: unionExpression([...(existing.selected_ids ?? []), ...requested.selected_ids]),
    candidates,
    sourceDigest,
  })
  const segment = makeScopeSegment({
    index: previous.length + 1,
    expression: requested.expression,
    selector: requested.selector,
    selected_ids: requested.selected_ids,
    added_ids: addedIds,
    created_at: now ?? nowIso(),
    source_digest: sourceDigest,
  })
  return {
    ok: true,
    scope: {
      ...projection,
      created_at: existing.created_at,
      segments: [...previous, segment],
    },
    segment,
    addedIds,
  }
}

export function resolveScopeContinuation({ existing, expression, candidates, sourceDigest, now }) {
  const reasons = existingScopeReasons(existing, { candidates, sourceDigest })
  if (reasons.length > 0) {
    return continuationRefused('execution_scope_invalid', `EXECUTION_SCOPE_INVALID: ${reasons.join('; ')}`)
  }
  const requested = requestedProjection({ expression, candidates, sourceDigest })
  if (requested.ok === false) return requested
  const addedIds = addedIdsFor(existing, requested.projection.selected_ids)
  if (addedIds.length === 0) {
    return continuationRefused('continuation_adds_nothing', 'requested selection is already in the frozen scope')
  }
  return appendContinuationSegment({
    existing,
    requested: requested.projection,
    addedIds,
    candidates,
    sourceDigest,
    now,
  })
}
