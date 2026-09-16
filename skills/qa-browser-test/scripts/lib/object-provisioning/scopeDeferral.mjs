// Pure: stamp exclusive clones whose owner scenario sits outside the frozen
// execution scope, and project selected/deferred onto a test-object manifest.
const CREATED_LIKE = new Set(['created', 'partial', 'failed', 'blocked'])
const DEFERRED_CODE = 'EXECUTION_SCOPE_DEFERRED'
const DEFERRED_DETAIL = (scenarioId) =>
  `clone owner ${scenarioId} is outside the frozen execution scope`

const listOf = (owner, key) => (Array.isArray(owner?.[key]) ? owner[key] : [])
const ownerScenarioId = (value) => value?.clone_owner?.scenario_id ?? null
const isCloneEntry = (entry) => entry?.source === 'clone'
const isCloneRow = (row) => row?.kind === 'clone'
const sortedNames = (names) => [...new Set(names)].sort()
const selectedSet = (scenarioIds) => (scenarioIds == null ? null : new Set(scenarioIds))

function omitKey(value, key) {
  return Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))
}

function mapStrategyObjects(aggregate, transform) {
  const objects = listOf(aggregate, 'strategy_objects')
  const next = objects.map(transform)
  if (next.every((entry, index) => entry === objects[index])) return aggregate
  return { ...aggregate, strategy_objects: next }
}

function isCreatedLike(entry) {
  return entry?.created === true || CREATED_LIKE.has(entry?.status)
}

function isScopeDeferred(entry) {
  return entry?.status === 'out_of_scope' && entry?.status_reason?.code === DEFERRED_CODE
}

function isOwnerOutOfScope(ownerId, scenarioIds) {
  const selected = selectedSet(scenarioIds)
  return selected != null && Boolean(ownerId) && !selected.has(ownerId)
}

/** Pure: clone aliases whose owner scenario is outside scenarioIds; empty when null. */
export function deferredCloneAliases({ aggregate, scenarioIds }) {
  if (scenarioIds == null) return []
  return sortedNames(listOf(aggregate, 'strategy_objects')
    .filter((entry) => isCloneEntry(entry) && isOwnerOutOfScope(ownerScenarioId(entry), scenarioIds))
    .map((entry) => entry.name))
}

function stampDeferred(entry, deferredAt) {
  if (isScopeDeferred(entry)) return entry
  return {
    ...entry,
    status: 'out_of_scope',
    created: false,
    status_reason: { code: DEFERRED_CODE, detail: DEFERRED_DETAIL(ownerScenarioId(entry)) },
    deferred_at: deferredAt,
  }
}

/** Pure: stamp listed pending clones out_of_scope; created-like entries are left ===. */
export function deferOutOfScopeEntries({ aggregate, deferredAliases, deferredAt }) {
  const aliases = new Set(deferredAliases ?? [])
  if (aliases.size === 0) return aggregate
  return mapStrategyObjects(aggregate, (entry) => {
    if (!aliases.has(entry.name) || isCreatedLike(entry)) return entry
    return stampDeferred(entry, deferredAt)
  })
}

function stampUndeferred(entry, undeferredAt, segment) {
  return {
    ...omitKey(entry, 'status_reason'),
    status: 'pending',
    undeferred_by: { segment, at: undeferredAt },
  }
}

/** Pure: restore EXECUTION_SCOPE_DEFERRED clones whose owner re-enters scenarioIds. */
export function undeferEntries({ aggregate, scenarioIds, undeferredAt, segment }) {
  const selected = selectedSet(scenarioIds)
  if (selected == null) return aggregate
  return mapStrategyObjects(aggregate, (entry) => {
    if (!isScopeDeferred(entry) || !selected.has(ownerScenarioId(entry))) return entry
    return stampUndeferred(entry, undeferredAt, segment)
  })
}

function missingOwnerWarnings(rows) {
  return rows
    .filter((row) => isCloneRow(row) && !ownerScenarioId(row))
    .map((row) => ({
      code: 'CLONE_OWNER_MISSING',
      alias: row.alias,
      detail: 'clone has no clone_owner and is never deferred',
    }))
}

function scopedRows(rows, deferredAliases) {
  const deferred = new Set(deferredAliases)
  return rows.map((row) => ({
    ...row,
    scope: deferred.has(row.alias) ? 'deferred' : 'selected',
  }))
}

function withWarnings(manifest, extra) {
  if (extra.length === 0) return manifest.warnings
  return [...(manifest.warnings ?? []), ...extra]
}

/** Pure: add manifest.scope and rows[].scope. Clones without clone_owner stay selected. */
export function applyScopeToManifest({ manifest, scenarioIds, expression = null }) {
  const rows = manifest.rows ?? []
  const deferredAliases = sortedNames(rows
    .filter((row) => isCloneRow(row) && isOwnerOutOfScope(ownerScenarioId(row), scenarioIds))
    .map((row) => row.alias))
  return {
    ...manifest,
    rows: scopedRows(rows, deferredAliases),
    warnings: withWarnings(manifest, missingOwnerWarnings(rows)),
    scope: {
      expression: expression ?? null,
      scenario_ids: scenarioIds ?? null,
      deferred_aliases: deferredAliases,
    },
  }
}
