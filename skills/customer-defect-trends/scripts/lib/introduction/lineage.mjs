import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { appendLineageEdge, lineageHistoryPath, readCurrentLineageEdge } from './history.mjs'
import { validateSource } from './source.mjs'

export const LINEAGE_SCHEMA_VERSION = 'customer-defect-trends-lineage/v1'

const LINEAGE_KEYS = Object.freeze(['schemaVersion', 'key', 'source'])
const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/

const throwInvalid = (message) => {
  throw new Error(message)
}

function assertLineageKeys(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throwInvalid('lineage must be an object')
  }
  const present = Object.keys(value)
  const extra = present.filter((key) => !LINEAGE_KEYS.includes(key))
  if (extra.length > 0) throwInvalid(`lineage has unexpected key: ${extra[0]}`)
  const missing = LINEAGE_KEYS.filter((key) => !Object.hasOwn(value, key))
  if (missing.length > 0) throwInvalid(`lineage missing key: ${missing[0]}`)
}

function assertIssueKey(value, label) {
  if (typeof value !== 'string' || !KEY_PATTERN.test(value)) {
    throwInvalid(`${label} must be a Jira issue key`)
  }
}

function assertPresentSource(source) {
  if (source === null) throwInvalid('source must be a source object')
  return validateSource(source)
}

export function validateLineage(value) {
  assertLineageKeys(value)
  if (value.schemaVersion !== LINEAGE_SCHEMA_VERSION) {
    throwInvalid(`schemaVersion must be ${LINEAGE_SCHEMA_VERSION}`)
  }
  assertIssueKey(value.key, 'key')
  assertPresentSource(value.source)
  return value
}

export function lineagePath(outputRoot, key) {
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
    throw new Error(`unsafe lineage key: ${key}`)
  }
  return join(outputRoot, 'lineage', `${key}.json`)
}

export { lineageHistoryPath }

const lineageView = (key, source, edge = {}) => ({
  schemaVersion: LINEAGE_SCHEMA_VERSION,
  key,
  source,
  decision: edge.decision ?? 'accepted',
  reportBuild: edge.reportBuild ?? null,
  evidenceRefs: [...(edge.evidenceRefs ?? [])],
  reviewer: edge.reviewer ?? null,
  provenance: edge.provenance == null ? null : { ...edge.provenance },
  availableAt: edge.availableAt ?? null,
  retrievedAt: edge.retrievedAt ?? null,
  acceptedAt: edge.acceptedAt ?? null,
  supersedes: edge.supersedes ?? null,
  ...(edge.revision == null ? {} : { revision: edge.revision }),
})

const validatePathKey = (value, key) => {
  const lineage = validateLineage(value)
  if (lineage.key !== key) throwInvalid(`lineage key mismatch: ${lineage.key} != ${key}`)
  return lineage
}

async function readLegacyLineage(outputRoot, key) {
  const value = await readJson(lineagePath(outputRoot, key), null)
  return value == null ? null : validatePathKey(value, key)
}

export async function writeLineage(outputRoot, { key, source, ...metadata }) {
  const valid = validateLineage({ schemaVersion: LINEAGE_SCHEMA_VERSION, key, source })
  const path = lineagePath(outputRoot, valid.key)
  const legacy = await readLegacyLineage(outputRoot, valid.key)
  if (legacy == null) await writeJsonAtomic(path, valid)
  const current = await readCurrentLineageEdge(outputRoot, valid.key)
  if (current == null && legacy != null) {
    await appendLineageEdge(outputRoot, { key: valid.key, source: legacy.source, decision: 'accepted' })
  }
  await appendLineageEdge(outputRoot, {
    key: valid.key, source: valid.source, decision: metadata.decision ?? 'accepted', ...metadata,
  })
  return path
}

export async function readLineage(outputRoot, key) {
  const legacy = await readLegacyLineage(outputRoot, key)
  if (legacy == null) return null
  const current = await readCurrentLineageEdge(outputRoot, key)
  if (current == null) return lineageView(key, legacy.source)
  validateLineage({ schemaVersion: LINEAGE_SCHEMA_VERSION, key, source: current.source })
  return lineageView(key, current.source, current)
}

const byKey = (left, right) => left.key.localeCompare(right.key)

const readListedLineage = async (path) => {
  try {
    const key = path.slice(path.lastIndexOf('/') + 1, -'.json'.length)
    return await readLineage(path.slice(0, path.lastIndexOf('/lineage/')), key)
  } catch (error) {
    throw new Error(`invalid lineage record at ${path}: ${error.message}`, { cause: error })
  }
}

export async function listLineage(outputRoot) {
  const dir = join(outputRoot, 'lineage')
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  const rows = await Promise.all(files.map((entry) => readListedLineage(join(dir, entry.name))))
  return rows.filter(Boolean).toSorted(byKey)
}
