// Pure clone Save-As route + oid fold, plus the always-run Stage 5 I/O pass.
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { REQUIRED_CLONE_COMPONENTS, buildCloneCreationSteps } from './cloneSteps.mjs'
import { updateObjectsManifest } from './objectsRepository.mjs'

const HEX_OID = /^[0-9A-F]{32}$/i
const COLLECTIONS = ['strategy_objects', 'standalone_files']
const DECISIONS_JSON = 'test_objects_decisions.json'

function hexOid(value) {
  return typeof value === 'string' && HEX_OID.test(value) ? value : null
}

function decisionToken(decision) {
  if (decision == null) return null
  return typeof decision === 'string' ? decision : decision.decision
}

function findNamed(aggregate, name) {
  return COLLECTIONS.flatMap((key) => aggregate?.[key] ?? []).find((entry) => entry?.name === name)
}

function listedEntries(aggregate) {
  return COLLECTIONS.flatMap((key) => aggregate?.[key] ?? [])
}

function recordOf(component) {
  return component?.verification ?? component
}

function isReadyComponent(component, id) {
  if (component?.component_id !== id) return false
  if (component.status && component.status !== 'ready') return false
  const record = recordOf(component)
  return (record?.status ?? component.status) === 'ready'
}

function decisionFor(decisions, alias) {
  return (decisions?.decisions ?? []).find((item) => item.alias === alias)?.decision ?? null
}

function sameCloneFields(prev, next) {
  return prev.clone_route === next.clone_route
    && prev.source_object_id === next.source_object_id
    && prev.creation_steps === next.creation_steps
    && JSON.stringify(prev.depends_on ?? null) === JSON.stringify(next.depends_on ?? null)
}

/** Pure: Save-As by oid/name, or independent from the base steps on create_new. */
export function resolveCloneRoute({ entry, aggregate, decision }) {
  const base = findNamed(aggregate, entry?.clone_of) ?? {}
  if (decisionToken(decision) === 'create_new') {
    return { route: 'independent', creationSteps: base.creation_steps, depends_on: [] }
  }
  const sourceObjectId = hexOid(base.object_id)
  return {
    route: 'save_as',
    sourceObjectId,
    creationSteps: buildCloneCreationSteps({
      alias: entry.name,
      base,
      sourceObjectId,
      folderPath: base.folder_path ?? entry.folder_path,
    }),
  }
}

function patchedClone(entry, aggregate, decisions) {
  const routed = resolveCloneRoute({
    entry, aggregate, decision: decisionFor(decisions, entry.name),
  })
  const next = routed.route === 'independent'
    ? { ...entry, clone_route: 'independent', creation_steps: routed.creationSteps, depends_on: [] }
    : {
      ...entry,
      clone_route: 'save_as',
      source_object_id: routed.sourceObjectId,
      creation_steps: routed.creationSteps,
      depends_on: entry.depends_on ?? [entry.clone_of],
    }
  return sameCloneFields(entry, next) ? entry : next
}

/** Pure: refresh every source:'clone' entry; return the input === when unchanged. */
export function resolveCloneRoutes({ aggregate, decisions }) {
  if (!aggregate) return { aggregate, changed: false }
  const next = { ...aggregate }
  let changed = false
  for (const key of COLLECTIONS) {
    if (!Array.isArray(aggregate[key])) continue
    next[key] = aggregate[key].map((entry) => {
      if (entry?.source !== 'clone') return entry
      const patched = patchedClone(entry, aggregate, decisions)
      if (patched !== entry) changed = true
      return patched
    })
  }
  return changed ? { aggregate: next, changed: true } : { aggregate, changed: false }
}

/** I/O: always-run route refresh; persist only when some clone entry changed. */
export async function resolveCloneRoutesOnce(runDir, aggregate) {
  if (!aggregate) return aggregate
  const decisions = await readJson(join(runDir, DECISIONS_JSON), null)
  const { changed } = resolveCloneRoutes({ aggregate, decisions })
  if (!changed) return aggregate
  return updateObjectsManifest(runDir, (current) =>
    resolveCloneRoutes({ aggregate: current, decisions }).aggregate)
}

/** Pure: fold a ready 32-hex object_id component, else null. */
export function cloneIdentityFromResult({ result }) {
  const match = (result?.components ?? []).find((component) => component?.component_id === 'object_id')
  if (!match || !isReadyComponent(match, 'object_id')) return null
  const value = recordOf(match).observed_value
  return hexOid(value) ? { object_id: value } : null
}

/** Pure: required clone components missing from the result → partial override. */
export function cloneCompleteness({ entry, result }) {
  if (entry?.source !== 'clone') return null
  const components = result?.components ?? []
  const missing = REQUIRED_CLONE_COMPONENTS.filter((id) =>
    !components.some((component) => isReadyComponent(component, id)))
  if (missing.length === 0) return null
  return {
    status: 'partial',
    errors: missing.map((component_id) => ({ code: 'CLONE_COMPONENT_MISSING', component_id })),
  }
}

/** Pure: creator-prompt section; '' when the object is not a clone. */
export function cloneSection(obj) {
  if (!obj?.clone_of) return ''
  const source = hexOid(obj.source_object_id)
    ? `Open the source object by oid ${obj.source_object_id}.`
    : `Open the source object by exact name "${obj.clone_of}" inside ${obj.folder_path}.`
  return `
## Clone of ${obj.clone_of}

${source}
Target folder: ${obj.folder_path}.
Required components: ${REQUIRED_CLONE_COMPONENTS.join(', ')}.
`
}

/** Pure: start from commit fields, fold oid, then override completeness. */
export function mergeCloneCommitFields({ entry, result, fields }) {
  const identity = cloneIdentityFromResult({ result })
  const completeness = cloneCompleteness({ entry, result })
  return { ...fields, ...(identity ?? {}), ...(completeness ?? {}) }
}

export function overlayNamedEntry(manifest, name, patch) {
  const overlay = (entries) => (entries ?? []).map((entry) => (
    entry.name === name ? { ...entry, ...patch } : entry
  ))
  return {
    ...manifest,
    strategy_objects: overlay(manifest.strategy_objects),
    standalone_files: overlay(manifest.standalone_files),
  }
}

export function findNamedEntry(manifest, name) {
  return listedEntries(manifest).find((entry) => entry?.name === name)
}
