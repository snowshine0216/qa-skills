import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { readJson, writeFileAtomicExclusive, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { digestOf } from '../delivery/digest.mjs'
import { validateSource } from './source.mjs'

export const LINEAGE_EDGE_SCHEMA_VERSION = 'customer-defect-trends-lineage-edge/v1'
const POINTER_SCHEMA_VERSION = 'customer-defect-trends-lineage-current/v1'
const DECISIONS = Object.freeze(['accepted', 'proposed', 'unknown'])
const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const nullableText = (value, label) => {
  assert(value == null || (typeof value === 'string' && value.length > 0), `${label} must be a string or null`)
  return value ?? null
}

const arrayOfText = (value) => {
  assert(Array.isArray(value) && value.every((item) => typeof item === 'string' && item.length > 0), 'evidenceRefs must be an array of strings')
  return [...value].toSorted()
}

export function lineageHistoryPath(outputRoot, key) {
  assert(typeof key === 'string' && KEY_PATTERN.test(key), `unsafe lineage key: ${key}`)
  return join(outputRoot, 'lineage', key)
}

const revisionPath = (outputRoot, key, revision) => join(lineageHistoryPath(outputRoot, key), 'revisions', `${revision}.json`)
const pointerPath = (outputRoot, key) => join(lineageHistoryPath(outputRoot, key), 'current.json')

export function buildLineageEdge({ key, source, reportBuild = null, decision = 'unknown', evidenceRefs = [], reviewer = null, provenance = null, availableAt = null, retrievedAt = null, acceptedAt = null, supersedes = null } = {}) {
  assert(typeof key === 'string' && KEY_PATTERN.test(key), 'key must be a Jira issue key')
  validateSource(source)
  assert(DECISIONS.includes(decision), 'decision must be accepted, proposed, or unknown')
  assert(provenance == null || (typeof provenance === 'object' && !Array.isArray(provenance)), 'provenance must be an object or null')
  const base = {
    schemaVersion: LINEAGE_EDGE_SCHEMA_VERSION, key, targetKey: key, source, reportBuild: nullableText(reportBuild, 'reportBuild'), decision,
    evidenceRefs: arrayOfText(evidenceRefs), reviewer: nullableText(reviewer, 'reviewer'), provenance: provenance == null ? null : { ...provenance },
    availableAt: nullableText(availableAt, 'availableAt'), retrievedAt: nullableText(retrievedAt, 'retrievedAt'), acceptedAt: nullableText(acceptedAt, 'acceptedAt'), supersedes: nullableText(supersedes, 'supersedes'),
  }
  return { ...base, revision: digestOf(base) }
}

export function validateLineageEdge(value) {
  const edge = buildLineageEdge(value)
  assert(isDeepStrictEqual(value, edge), 'lineage edge must equal canonical content')
  return value
}

const validatePointer = (value, key) => {
  assert(value && typeof value === 'object' && value.schemaVersion === POINTER_SCHEMA_VERSION, 'invalid lineage current pointer')
  assert(value.key === key && typeof value.revision === 'string' && /^[a-f0-9]{64}$/.test(value.revision), 'lineage current pointer key mismatch')
  assert(isDeepStrictEqual(value, {
    schemaVersion: POINTER_SCHEMA_VERSION, key, revision: value.revision,
  }), 'lineage current pointer must equal canonical content')
  return value
}

export async function readCurrentLineageEdge(outputRoot, key) {
  const pointer = await readJson(pointerPath(outputRoot, key), null)
  if (pointer == null) return null
  const valid = validatePointer(pointer, key)
  const edge = await readJson(revisionPath(outputRoot, key, valid.revision), null)
  assert(edge != null, `lineage current revision is missing: ${valid.revision}`)
  validateLineageEdge(edge)
  assert(edge.key === key && edge.revision === valid.revision, 'lineage current revision key mismatch')
  return edge
}

const sameEdge = (left, right) => left.revision === right.revision

export async function appendLineageEdge(outputRoot, input) {
  const current = await readCurrentLineageEdge(outputRoot, input.key)
  const retry = buildLineageEdge({ ...input, supersedes: current?.supersedes ?? input.supersedes ?? null })
  if (current && sameEdge(current, retry)) return current
  const edge = buildLineageEdge({ ...input, supersedes: current?.revision ?? input.supersedes ?? null })
  if (input.revision != null && input.revision !== edge.revision) throw new Error('immutable lineage revision conflict')
  const path = revisionPath(outputRoot, edge.key, edge.revision)
  try {
    await writeFileAtomicExclusive(path, `${JSON.stringify(edge, null, 2)}\n`)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const existing = await readJson(path, null)
    validateLineageEdge(existing)
    if (!sameEdge(existing, edge)) throw new Error('immutable lineage revision conflict', { cause: error })
  }
  await writeJsonAtomic(pointerPath(outputRoot, edge.key), {
    schemaVersion: POINTER_SCHEMA_VERSION, key: edge.key, revision: edge.revision,
  })
  return edge
}
