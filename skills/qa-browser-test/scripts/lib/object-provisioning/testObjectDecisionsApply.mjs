// Pure apply of qbt-test-objects-decisions/v1 onto an objects_to_create
// aggregate. Inputs are never mutated. Stage 5's I/O wrapper
// (testObjectDecisions.mjs) is the only caller that touches disk.
import { TEST_OBJECTS_DECISION_INVALID } from './testObjectManifestMd.mjs'
import { testObjectManifestDigest } from './testObjectManifest.mjs'
import { resolveCloneRoute } from './cloneRecipe.mjs'

export const TEST_OBJECTS_DECISIONS_STALE = 'TEST_OBJECTS_DECISIONS_STALE'
export const TEST_OBJECTS_UNRESOLVED = 'TEST_OBJECTS_UNRESOLVED'

const ENTRY_COLLECTIONS = Object.freeze(['strategy_objects', 'standalone_files'])
const CREATE_NEW_PREFIX = 'OPERATOR DECISION create_new: ignore any reuse instruction that follows and create this object fresh according to its spec. '

const coded = (code, message) => Object.assign(new Error(message), { code })

const omitKey = (value, key) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))

function hasReuseMarkers(entry) {
  return entry?.reused_from_inventory === true
    || entry?.source === 'inventory'
    || entry?.feasibility?.creation_route === 'reuse'
    || Boolean(entry?.operator_confirmed_reuse)
}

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
    ? candidates.find((candidate) => candidate.object_id === decision.object_id)
    : undefined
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
    ...entry,
    created: true,
    status: 'created',
    source: 'inventory',
    reused_from_inventory: true,
    object_id: oid,
    folder_path: candidate.folder_path ?? entry.folder_path ?? null,
    verified_capabilities: [...(candidate.capability_evidence ?? [])],
  }
}

function stampCreateNew(entry, decision, decidedAt) {
  if (!hasReuseMarkers(entry)) return null
  return {
    ...omitKey(entry, 'operator_confirmed_reuse'),
    reused_from_inventory: false,
    created: false,
    status: 'pending',
    object_id: null,
    verified_capabilities: [],
    feasibility: { ...(entry.feasibility ?? {}), creation_route: 'create' },
    source: entry.source === 'inventory' ? 'operator' : entry.source,
    creation_steps_before_decision: entry.creation_steps,
    creation_steps: CREATE_NEW_PREFIX + entry.creation_steps,
    operator_decision: { decision: decision.decision, decided_at: decidedAt },
  }
}

function stampOperatorProvided(entry, decision, decidedAt) {
  return {
    ...entry,
    created: true,
    status: 'created',
    source: 'operator',
    reused_from_inventory: false,
    object_id: decision.object_id,
    folder_path: decision.folder_path,
    verified_capabilities: [],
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
    ...entry,
    clone_route: routed.route,
    creation_steps: routed.creationSteps,
    depends_on: independent ? [] : (entry.depends_on ?? [entry.clone_of]),
    ...(independent ? {} : { source_object_id: routed.sourceObjectId }),
  }
}

function applyEntries(entries, byAlias, rowsByAlias, decidedAt, aggregate, clonePass) {
  const pairs = entries.map((entry) => {
    if ((entry?.source === 'clone') !== clonePass) return { entry, change: null, alias: null }
    const decision = byAlias.get(entry.name)
    if (!decision) return { entry, change: null, alias: null }
    const stamped = entry.source === 'clone'
      ? applyCloneDecision(entry, decision, decidedAt, aggregate)
      : decisionStamp(entry, decision, rowsByAlias.get(entry.name), decidedAt)
    if (!stamped) return { entry, change: null, alias: entry.name }
    return {
      entry: stamped,
      change: { alias: entry.name, from: impliedDecisionOf(entry), to: decision.decision },
      alias: entry.name,
    }
  })
  return {
    entries: pairs.map((pair) => pair.entry),
    changes: pairs.flatMap((pair) => (pair.change ? [pair.change] : [])),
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
  const unresolved = (decisions.decisions ?? [])
    .filter((item) => item.decision === 'unresolved')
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
      used: [...acc.used, ...next.used],
    }
  }, { aggregate, changes: [], used: [] })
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
  return { aggregate: clones.aggregate, changes: [...bases.changes, ...clones.changes, ...ignored] }
}
