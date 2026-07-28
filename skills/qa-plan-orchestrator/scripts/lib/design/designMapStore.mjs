// The ONLY production read/write boundary for the design map — this feature's
// answer to "where is the design doc, or was ingestion deliberately skipped?"
//
// Storage mirrors the parity map (ADR 0025 §6) deliberately: per-feature SHARDS
// at references/design-map/<KEY>.json (injectable via FQPO_DESIGN_MAP_DIR), each
// write an atomic read-modify-write through a single fail-closed schema boundary,
// and single-writer-per-shard (a feature's phases run sequentially). Same-shard
// concurrency safety is DEFERRED for the same reason and with the same remedy: if
// a parallel batch runner ever writes one shard concurrently, a lock belongs HERE.
//
// It is a SEPARATE store from the parity map rather than two more fields on that
// shard. The parity shard answers "what kind of change is this"; this one answers
// "what evidence is available". Merging them would force a schema-version bump on
// a fail-closed validator that every existing run reads, to couple two decisions
// that are made at different times by different reasoning.
//
// Fail-closed is the point. A corrupt answer must never degrade to "never asked":
// that would silently re-ask on every run (the friction this removes) or, worse,
// silently proceed with no design evidence at all — which is exactly how the
// 2026-07-27 BCIN-8194 pilot ran its whole wiki retrieval on a bare Jira key.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'

export const DESIGN_SHARD_SCHEMA_VERSION = 1

/** ingest: a seed URL is on file. skipped: an operator signed off on no design doc. */
export const DESIGN_INGESTION = Object.freeze({ INGEST: 'ingest', SKIPPED: 'skipped' })

const VALID_INGESTION = Object.values(DESIGN_INGESTION)
const FEATURE_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

const fail = (code, detail) => { throw new Error(`${code}: ${detail}`) }

// Pure: injectable shard directory — the ONLY resolver, used by both sides.
export function resolveDesignMapDir(env = process.env) {
  return env.FQPO_DESIGN_MAP_DIR || join(getSkillRoot(), 'references', 'design-map')
}

// Pure: <dir>/<KEY>.json, with the key validated first — a feature key becomes a
// filename, so traversal/space/empty keys are rejected before any path join.
export function shardPathFor(mapDir, featureId) {
  if (typeof featureId !== 'string' || !FEATURE_KEY_RE.test(featureId)) {
    fail('DESIGN_MAP_INVALID_FEATURE_KEY', `${JSON.stringify(featureId)} is not a safe feature key (expected ${FEATURE_KEY_RE})`)
  }
  return join(mapDir, `${featureId}.json`)
}

// Pure: a persisted seed URL must still be an http(s) URL when it is read back.
// Validated on read as well as write, because the file is hand-editable.
function validateSeedUrl(url, path) {
  if (url === undefined || url === null) return
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) {
    fail('DESIGN_MAP_INVALID_SEED_URL', `${path} seed_confluence_url must be an http/https URL`)
  }
  try { new URL(url) } catch {
    fail('DESIGN_MAP_INVALID_SEED_URL', `${path} seed_confluence_url is not a valid URL`)
  }
}

// Pure: known fields must satisfy their enums/types. Unknown additive fields stay
// allowed and preserved, matching ADR 0019.
export function validateEntry(entry, path) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    fail('DESIGN_MAP_SHARD_MALFORMED', `${path} entry must be a plain object`)
  }
  if (entry.design_ingestion !== undefined && !VALID_INGESTION.includes(entry.design_ingestion)) {
    fail('DESIGN_MAP_INVALID_INGESTION', `${path} design_ingestion ${JSON.stringify(entry.design_ingestion)} (allowed: ${VALID_INGESTION.join('|')})`)
  }
  validateSeedUrl(entry.seed_confluence_url, path)
  for (const field of ['decided_by', 'decided_at']) {
    if (entry[field] !== undefined && typeof entry[field] !== 'string') {
      fail('DESIGN_MAP_INVALID_SIGNATURE', `${path} ${field} must be a string`)
    }
  }
  return entry
}

// Pure: whole-document schema. Valid JSON with the wrong shape is a hard failure,
// never a normalization into a fresh document.
export function validateShardDocument(doc, featureId, path) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    fail('DESIGN_MAP_SHARD_MALFORMED', `${path} root must be a JSON object`)
  }
  if (doc.schema_version !== DESIGN_SHARD_SCHEMA_VERSION) {
    fail('DESIGN_MAP_SHARD_SCHEMA_VERSION', `${path} has schema_version ${JSON.stringify(doc.schema_version)} (expected ${DESIGN_SHARD_SCHEMA_VERSION})`)
  }
  if (doc.feature_key !== featureId) {
    fail('DESIGN_MAP_SHARD_KEY_MISMATCH', `${path} declares feature_key ${JSON.stringify(doc.feature_key)} but is filed under ${featureId}`)
  }
  return validateEntry(doc.entry, path)
}

// Pure: is this a COMPLETE answer? Only a complete one is ever persisted, so a
// half-filled shard can never suppress the halt that would have asked properly.
export function validateDecisionCompleteness(fields, path) {
  const errors = []
  if (!VALID_INGESTION.includes(fields?.design_ingestion)) {
    errors.push(`design_ingestion must be one of ${VALID_INGESTION.join('|')}`)
  }
  if (fields?.design_ingestion === DESIGN_INGESTION.INGEST && !String(fields?.seed_confluence_url || '').trim()) {
    errors.push('an ingest decision needs a seed_confluence_url — "yes, ingest a design" with no link is not an answer')
  }
  for (const field of ['decided_by', 'decided_at']) {
    if (!String(fields?.[field] || '').trim()) {
      errors.push(`${field} is required — skipping design ingestion is an operator decision and is recorded as one`)
    }
  }
  if (errors.length > 0) fail('DESIGN_MAP_INCOMPLETE_DECISION', `${path}: ${errors.join('; ')}`)
}

// I/O: one shard. ENOENT (unmapped — the expected common case) is the ONLY
// tolerated fault; syntax errors, permission faults, and schema corruption throw
// with the bytes preserved for a human to repair.
export async function readDesignShard(mapDir, featureId) {
  const path = shardPathFor(mapDir, featureId)
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    fail('DESIGN_MAP_SHARD_UNREADABLE', `${path} could not be read (${err.message}) — refusing to treat a persisted answer as unmapped`)
  }
  let doc
  try {
    doc = JSON.parse(raw)
  } catch (err) {
    fail('DESIGN_MAP_SHARD_MALFORMED', `${path} is not valid JSON (${err.message}) — repair or delete it; it will not be silently replaced`)
  }
  return validateShardDocument(doc, featureId, path)
}

// I/O: whole-map read for operator inspection and backtest planning.
export async function readAllDesignShards(mapDir) {
  let names
  try {
    names = await readdir(mapDir)
  } catch (err) {
    if (err && err.code === 'ENOENT') return { features: {} }
    fail('DESIGN_MAP_DIR_UNREADABLE', `${mapDir} could not be listed (${err.message})`)
  }
  const keys = names.filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -'.json'.length)).sort()
  const entries = await Promise.all(keys.map(async (key) => [key, await readDesignShard(mapDir, key)]))
  return { features: Object.fromEntries(entries.filter(([, entry]) => entry !== null)) }
}

// I/O: the ONLY decision writer. Validates completeness BEFORE touching the file,
// so a rejected write leaves the previous answer byte-identical.
export async function persistDesignDecision(mapDir, featureId, fields) {
  const path = shardPathFor(mapDir, featureId)
  validateDecisionCompleteness(fields, path)
  const existing = await readDesignShard(mapDir, featureId) // fails closed on corruption
  const entry = validateEntry({ ...(existing ?? {}), ...fields }, path)
  await writeJsonAtomic(path, { schema_version: DESIGN_SHARD_SCHEMA_VERSION, feature_key: featureId, entry })
  return structuredClone(entry)
}
