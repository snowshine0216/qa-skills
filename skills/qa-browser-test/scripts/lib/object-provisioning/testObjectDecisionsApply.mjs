// Pure apply of qbt-test-objects-decisions/v1 onto an objects_to_create aggregate.
import { TEST_OBJECTS_DECISION_INVALID } from './testObjectDecisionsMd.mjs'
import { testObjectManifestDigest } from './testObjectManifest.mjs'
import { resolveCloneRoute } from './cloneRecipe.mjs'

export const TEST_OBJECTS_DECISIONS_STALE = 'TEST_OBJECTS_DECISIONS_STALE'
export const TEST_OBJECTS_UNRESOLVED = 'TEST_OBJECTS_UNRESOLVED'

const ENTRY_COLLECTIONS = Object.freeze(['strategy_objects', 'standalone_files'])
const CREATE_NEW_PREFIX = 'OPERATOR DECISION create_new: ignore any reuse instruction that follows and create this object fresh according to its spec. '
const coded = (code, message) => Object.assign(new Error(message), { code })
const omitKey = (value, key) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))
const hasReuseMarkers = (entry) => entry?.reused_from_inventory === true
  || entry?.source === 'inventory' || entry?.feasibility?.creation_route === 'reuse'
  || Boolean(entry?.operator_confirmed_reuse)
const isDeferredByScope = (entry) =>
  entry?.status === 'out_of_scope' && entry?.status_reason?.code === 'EXECUTION_SCOPE_DEFERRED'
const isCreatedOrPartial = (entry) =>
  entry?.created === true || entry?.status === 'created' || entry?.status === 'partial'
const shouldIgnoreCreated = (entry) =>
  isCreatedOrPartial(entry) && (entry?.source === 'clone' || !hasReuseMarkers(entry))

/** Pure: the decision implied by an entry's current reuse / operator stamps. */
export function impliedDecisionOf(entry) {
  if (entry?.source === 'clone') {
    return entry.clone_route === 'independent' ? 'create_new' : 'clone_from_inventory'
  }
  if (hasReuseMarkers(entry)) return 'reuse_inventory'
  if (entry?.source === 'operator' && entry.created === true) return 'operator_provided'
  return 'create_new'
}

function resolveReuseCandidate(decision, row, entry) {
  const candidates = row?.candidates ?? []
  const override = decision.object_id
    ? candidates.find((candidate) => candidate.object_id === decision.object_id) : undefined
  if (override) return override
  const eligible = candidates.find((candidate) => candidate.reuse_eligible === true)
  if (eligible) return eligible
  const currentOid = row?.current?.object_id ?? entry.object_id
  return candidates.find((candidate) => candidate.object_id === currentOid) ?? {
    object_id: currentOid ?? null,
    folder_path: decision.folder_path ?? row?.current?.folder_path ?? entry.folder_path ?? null,
    capability_evidence: entry.verified_capabilities ?? [],
  }
}

function stampReuse(entry, decision, row) {
  const candidate = resolveReuseCandidate(decision, row, entry)
  const oid = candidate.object_id ?? null
  if (entry.reused_from_inventory === true && entry.object_id === oid) return null
  return {
    ...entry, created: true, status: 'created', source: 'inventory', reused_from_inventory: true,
    object_id: oid, folder_path: candidate.folder_path ?? entry.folder_path ?? null,
    verified_capabilities: [...(candidate.capability_evidence ?? [])],
  }
}

function stampCreateNew(entry, decision, decidedAt) {
  if (!hasReuseMarkers(entry)) return null
  return {
    ...omitKey(entry, 'operator_confirmed_reuse'), reused_from_inventory: false, created: false,
    status: 'pending', object_id: null, verified_capabilities: [],
    feasibility: { ...(entry.feasibility ?? {}), creation_route: 'create' },
    source: entry.source === 'inventory' ? 'operator' : entry.source,
    creation_steps_before_decision: entry.creation_steps,
    creation_steps: CREATE_NEW_PREFIX + entry.creation_steps,
    operator_decision: { decision: decision.decision, decided_at: decidedAt },
  }
}

function stampOperatorProvided(entry, decision, decidedAt) {
  return {
    ...entry, created: true, status: 'created', source: 'operator', reused_from_inventory: false,
    object_id: decision.object_id, folder_path: decision.folder_path, verified_capabilities: [],
    operator_decision: { decision: decision.decision, decided_at: decidedAt },
  }
}

/** Pure: stamp one entry for one decision, or null when the decision is a no-op. */
export function decisionStamp(entry, decision, row, decidedAt) {
  if (decision.decision === 'reuse_inventory') return stampReuse(entry, decision, row)
  if (decision.decision === 'create_new') return stampCreateNew(entry, decision, decidedAt)
  if (decision.decision === 'operator_provided') return stampOperatorProvided(entry, decision, decidedAt)
  return null
}

/** Pure: clone-row stamp before decisionStamp (CI-11). Unknown tokens stay null. */
export function applyCloneDecision(entry, decision, decidedAt, aggregate) {
  const token = decision?.decision
  if (token === 'operator_provided') {
    return {
      ...entry, created: true, status: 'created', source: 'clone',
      reused_from_inventory: false, object_id: decision.object_id,
      folder_path: decision.folder_path, clone_route: 'operator_provided',
      decision_source: 'operator',
      operator_decision: { decision: token, decided_at: decidedAt },
    }
  }
  if (token !== 'create_new' && token !== 'clone_from_inventory') return null
  const routed = resolveCloneRoute({ entry, aggregate, decision: token })
  const independent = token === 'create_new'
  return {
    ...entry, clone_route: routed.route, creation_steps: routed.creationSteps,
    depends_on: independent ? [] : (entry.depends_on ?? [entry.clone_of]),
    ...(independent ? {} : { source_object_id: routed.sourceObjectId }),
  }
}

function ignoredCreatedWarning(entry, decision) {
  const implied = impliedDecisionOf(entry)
  if (decision.decision === implied) return null
  return { code: 'DECISION_IGNORED_CREATED_ENTRY', alias: entry.name, decision: decision.decision, implied }
}

function stampOrSkip(entry, decision, row, decidedAt, aggregate) {
  if (isDeferredByScope(entry)) return { entry, change: null, warning: null }
  if (shouldIgnoreCreated(entry)) return { entry, change: null, warning: ignoredCreatedWarning(entry, decision) }
  const stamped = entry.source === 'clone'
    ? applyCloneDecision(entry, decision, decidedAt, aggregate)
    : decisionStamp(entry, decision, row, decidedAt)
  if (!stamped) return { entry, change: null, warning: null }
  return {
    entry: stamped, warning: null,
    change: { alias: entry.name, from: impliedDecisionOf(entry), to: decision.decision },
  }
}

function applyEntries(entries, byAlias, rowsByAlias, decidedAt, aggregate, clonePass) {
  const pairs = entries.map((entry) => {
    if ((entry?.source === 'clone') !== clonePass) return { entry, change: null, warning: null, alias: null }
    const decision = byAlias.get(entry.name)
    if (!decision) return { entry, change: null, warning: null, alias: null }
    return { ...stampOrSkip(entry, decision, rowsByAlias.get(entry.name), decidedAt, aggregate), alias: entry.name }
  })
  return {
    entries: pairs.map((pair) => pair.entry),
    changes: pairs.flatMap((pair) => (pair.change ? [pair.change] : [])),
    warnings: pairs.flatMap((pair) => (pair.warning ? [pair.warning] : [])),
    used: pairs.flatMap((pair) => (pair.alias ? [pair.alias] : [])),
  }
}

function assertPreconditions(decisions, manifest) {
  if (decisions.schema_version !== 1) {
    throw coded(TEST_OBJECTS_DECISION_INVALID, `decisions.schema_version ${decisions.schema_version} is not 1`)
  }
  if (decisions.manifest_sha256 !== testObjectManifestDigest(manifest)) {
    throw coded(TEST_OBJECTS_DECISIONS_STALE, 'decisions.manifest_sha256 does not match the current test-object manifest digest')
  }
  const rowsByAlias = new Map((manifest.rows ?? []).map((row) => [row.alias, row]))
  const unresolved = (decisions.decisions ?? [])
    .filter((item) => item.decision === 'unresolved' && rowsByAlias.get(item.alias)?.scope !== 'deferred')
    .map((item) => item.alias)
  if (unresolved.length > 0) {
    throw coded(TEST_OBJECTS_UNRESOLVED, `unresolved decisions remain: ${unresolved.join(', ')}`)
  }
}

function applyPass(aggregate, byAlias, rowsByAlias, decidedAt, clonePass) {
  return ENTRY_COLLECTIONS.reduce((acc, key) => {
    if (!Array.isArray(aggregate[key])) return acc
    const next = applyEntries(aggregate[key], byAlias, rowsByAlias, decidedAt, acc.aggregate, clonePass)
    return {
      aggregate: { ...acc.aggregate, [key]: next.entries },
      changes: [...acc.changes, ...next.changes],
      warnings: [...acc.warnings, ...next.warnings],
      used: [...acc.used, ...next.used],
    }
  }, { aggregate, changes: [], warnings: [], used: [] })
}

/** Pure: apply decisions onto a copy; base rows first, clone rows second (CI-12). */
export function applyTestObjectDecisions({ aggregate, decisions, manifest }) {
  assertPreconditions(decisions, manifest)
  const byAlias = new Map((decisions.decisions ?? []).map((item) => [item.alias, item]))
  const rowsByAlias = new Map((manifest.rows ?? []).map((row) => [row.alias, row]))
  const bases = applyPass(aggregate, byAlias, rowsByAlias, decisions.decided_at, false)
  const clones = applyPass(bases.aggregate, byAlias, rowsByAlias, decisions.decided_at, true)
  const used = new Set([...bases.used, ...clones.used])
  const ignored = (decisions.decisions ?? [])
    .filter((item) => !used.has(item.alias))
    .map((item) => ({ alias: item.alias, from: null, to: item.decision, ignored: 'no_entry' }))
  const changes = [...bases.changes, ...clones.changes, ...ignored]
  Object.defineProperty(changes, 'warnings', { value: [...bases.warnings, ...clones.warnings], enumerable: false })
  return { aggregate: clones.aggregate, changes }
}
