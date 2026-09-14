import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { lineageHistoryPath, validateLineageEdge } from './history.mjs'
import { lineagePath, validateLineage } from './lineage.mjs'

const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const POINTER_SCHEMA_VERSION = 'customer-defect-trends-lineage-current/v1'
const TERMINAL = new Set(['accepted', 'unknown'])

const unavailable = (reason) => ({ error: 'origin_source_unavailable', reason })

const copySource = (source) => (source == null ? null : { ...source })

const copyEdge = (edge) => (edge == null ? null : Object.freeze({
  ...edge,
  source: copySource(edge.source),
  evidenceRefs: [...(edge.evidenceRefs ?? [])],
  provenance: edge.provenance == null ? null : { ...edge.provenance },
}))

const enoent = (error) => error?.code === 'ENOENT'

async function listEntries(dir) {
  try {
    return await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if (enoent(error)) return []
    throw error
  }
}

export function originChainOf({ key, pointer = null, edges = [] } = {}) {
  if (pointer?.revision == null) return { chain: [] }
  const byRevision = new Map((edges ?? []).filter((edge) => edge?.revision).map((edge) => [edge.revision, edge]))
  const chain = []
  const seen = new Set()
  let revision = pointer.revision
  while (revision) {
    if (seen.has(revision)) return unavailable('lineage-cycle')
    seen.add(revision)
    const edge = byRevision.get(revision)
    if (edge == null) return unavailable('missing-lineage-revision')
    if (edge.key !== key) return unavailable('lineage-key-mismatch')
    chain.push(edge)
    revision = edge.supersedes
  }
  return { chain }
}

function validatePointer(value, key) {
  if (value == null) return { pointer: null }
  if (value.schemaVersion !== POINTER_SCHEMA_VERSION || value.key !== key
    || typeof value.revision !== 'string' || !/^[a-f0-9]{64}$/.test(value.revision)) {
    return unavailable('lineage-unreadable')
  }
  return { pointer: Object.freeze({ ...value }) }
}

function asLegacy(value, key) {
  if (value == null) return { legacy: null }
  try {
    const legacy = validateLineage(value)
    if (legacy.key !== key) return unavailable('lineage-key-mismatch')
    return { legacy: Object.freeze({ ...legacy, source: copySource(legacy.source) }) }
  } catch {
    return unavailable('lineage-unreadable')
  }
}

function asEdge(value, key) {
  try {
    validateLineageEdge(value)
  } catch {
    return unavailable('lineage-digest-mismatch')
  }
  if (value.key !== key) return unavailable('lineage-key-mismatch')
  return { edge: copyEdge(value) }
}

async function readJsonQuiet(path, reason) {
  try {
    return { value: await readJson(path, null) }
  } catch {
    return unavailable(reason)
  }
}

async function readEdges(outputRoot, key) {
  const dir = join(lineageHistoryPath(outputRoot, key), 'revisions')
  const files = (await listEntries(dir)).filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  const edges = []
  for (const file of files) {
    const loaded = await readJsonQuiet(join(dir, file.name), 'lineage-unreadable')
    if (loaded.error) return loaded
    if (loaded.value == null) return unavailable('lineage-unreadable')
    const parsed = asEdge(loaded.value, key)
    if (parsed.error) return parsed
    edges.push(parsed.edge)
  }
  return { edges }
}

async function readKeyHistory(outputRoot, key) {
  const legacyFile = await readJsonQuiet(lineagePath(outputRoot, key), 'lineage-unreadable')
  if (legacyFile.error) return legacyFile
  const legacy = asLegacy(legacyFile.value, key)
  if (legacy.error) return legacy
  const pointerFile = await readJsonQuiet(join(lineageHistoryPath(outputRoot, key), 'current.json'), 'lineage-unreadable')
  if (pointerFile.error) return pointerFile
  const pointer = validatePointer(pointerFile.value, key)
  if (pointer.error) return pointer
  const edges = await readEdges(outputRoot, key)
  if (edges.error) return edges
  if (pointer.pointer == null && edges.edges.length > 0) return unavailable('missing-lineage-revision')
  const walked = originChainOf({ key, pointer: pointer.pointer, edges: edges.edges })
  if (walked.error) return walked
  const terminal = walked.chain.find((edge) => TERMINAL.has(edge.decision)) ?? null
  return {
    entry: Object.freeze({
      key, pointer: pointer.pointer, edges: Object.freeze(edges.edges.map(copyEdge)), legacy: legacy.legacy,
    }),
    terminal: copyEdge(terminal),
    proposals: Object.freeze(walked.chain.filter((edge) => edge.decision === 'proposed').map(copyEdge)),
  }
}

async function discoverKeys(outputRoot) {
  const entries = await listEntries(join(outputRoot, 'lineage'))
  const keys = new Set()
  for (const entry of entries) {
    const key = entry.isFile() && entry.name.endsWith('.json') ? entry.name.slice(0, -'.json'.length) : entry.name
    if (entry.isFile() && !entry.name.endsWith('.json')) continue
    if (!entry.isFile() && !entry.isDirectory()) continue
    if (!KEY_PATTERN.test(key)) return unavailable('lineage-unreadable')
    keys.add(key)
  }
  return { keys: [...keys].toSorted() }
}

export async function readOriginHistory(outputRoot) {
  const discovered = await discoverKeys(outputRoot)
  if (discovered.error) return discovered
  const lineage = []
  const proposals = []
  const terminals = []
  for (const key of discovered.keys) {
    const row = await readKeyHistory(outputRoot, key)
    if (row.error) return row
    lineage.push(row.entry)
    proposals.push(...row.proposals)
    if (row.terminal) terminals.push(row.terminal)
  }
  return Object.freeze({
    lineage: Object.freeze(lineage),
    proposals: Object.freeze(proposals),
    terminals: Object.freeze(terminals),
  })
}
