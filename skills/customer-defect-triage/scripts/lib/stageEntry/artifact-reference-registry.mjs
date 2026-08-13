import { readFile } from 'node:fs/promises'
import { sha256 } from '../sha256.mjs'
import { resolveBoundAbsolute } from './boundPaths.mjs'
import { fail } from './fail.mjs'

export { fail }

export const SCHEMA_REGISTRY = Object.freeze({
  'customer-defect-triage/stage-5-predecessor-gate/v1': Object.freeze({
    pathFields: Object.freeze(['evidencePaths', 'predecessorGatePath']),
    referenceFields: Object.freeze(['references']),
    relativePathFields: Object.freeze(['repositoryContractPaths']),
  }),
  'customer-defect-triage/stage-5-evidence/v1': Object.freeze({
    pathFields: Object.freeze(['nestedPaths']),
    referenceFields: Object.freeze(['references']),
    relativePathFields: Object.freeze([]),
  }),
})

const pathLike = (key) => /path/i.test(key) || /reference/i.test(key)
const schemaOf = (value) => SCHEMA_REGISTRY[value?.schemaVersion] ?? fail('UNREGISTERED_REFERENCE')
const listed = (item) => item == null ? [] : Array.isArray(item) ? item : [item]

export const collectDeclaredFields = (value) => {
  const schema = schemaOf(value)
  const paths = []
  const relativePaths = []
  const references = []
  const visit = (node) => {
    if (Array.isArray(node)) { node.forEach(visit); return }
    if (!node || typeof node !== 'object') return
    for (const [key, item] of Object.entries(node)) {
      const values = listed(item).filter((entry) => typeof entry === 'string' && entry)
      if (schema.pathFields.includes(key)) paths.push(...values)
      else if (schema.relativePathFields.includes(key)) relativePaths.push(...values)
      else if (schema.referenceFields.includes(key)) references.push(...values)
      else if (pathLike(key) && values.length) fail('UNREGISTERED_REFERENCE')
      else visit(item)
    }
  }
  visit(value)
  return { paths, relativePaths, references }
}

const readArtifact = async (path, gateRoot) => {
  try {
    await resolveBoundAbsolute(gateRoot, path)
    const bytes = await readFile(path, 'utf8')
    return { path, value: JSON.parse(bytes), sha256: sha256(bytes) }
  } catch (error) {
    if (error instanceof Error && ['PATH_OUTSIDE_ALLOWED_ROOT', 'SYMLINKED_BOUND_PATH', 'UNREGISTERED_REFERENCE'].includes(error.message)) {
      throw error
    }
    fail('MISSING_BOUND_ARTIFACT')
  }
}

const assertUniqueIds = (records) => {
  const ids = records.map((item) => item.logicalId)
  if (new Set(ids).size !== ids.length) fail('DUPLICATE_LOGICAL_ID')
  const known = new Set(ids)
  if (records.some((item) => item.references.some((id) => !known.has(id)))) fail('UNREGISTERED_REFERENCE')
}

const visitArtifact = async (path, gateRoot, active, seen, records, contracts) => {
  if (active.has(path)) fail('CYCLE_REFERENCE')
  if (seen.has(path)) return
  seen.add(path)
  const nextActive = new Set(active)
  nextActive.add(path)
  const artifact = await readArtifact(path, gateRoot)
  const fields = collectDeclaredFields(artifact.value)
  records.push({
    logicalId: artifact.value.logicalId ?? fail('UNREGISTERED_REFERENCE'),
    path, sha256: artifact.sha256, schemaVersion: artifact.value.schemaVersion,
    references: fields.references,
  })
  contracts.push(...fields.relativePaths)
  for (const next of fields.paths) {
    await visitArtifact(next, gateRoot, nextActive, seen, records, contracts)
  }
}

export const walkArtifactClosure = async ({ roots, gateRoot }) => {
  const seen = new Set()
  const records = []
  const contracts = []
  for (const root of roots) await visitArtifact(root, gateRoot, new Set(), seen, records, contracts)
  assertUniqueIds(records)
  return { records, contracts: [...new Set(contracts)] }
}
