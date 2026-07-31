// The ONLY production read/write boundary for the collapse map — this feature's
// record of which proposed collapses a person has accepted or refused.
//
// Storage mirrors the design map (and, through it, the parity map of ADR 0025
// §6) deliberately: per-feature SHARDS at references/collapse-map/<KEY>.json
// (injectable via FQPO_COLLAPSE_MAP_DIR), every write an atomic
// read-modify-write through one fail-closed schema boundary, and
// single-writer-per-shard because a feature's phases run sequentially. Same-shard
// concurrency is DEFERRED on the same terms: if a parallel batch runner ever
// writes one shard concurrently, the lock belongs HERE.
//
// It is a SEPARATE store from the design and parity maps rather than more fields
// on either. Those answer "what kind of change is this" and "what evidence
// exists". This one answers "which coverage may this run stop taking" — a
// different question, decided at a different time, on different evidence.
//
// Fail-closed is the point, and it is sharper here than for the other two. A
// corrupt shard that degraded to "never asked" would re-ask on every run; a
// corrupt shard that degraded to "accepted" would silently delete coverage. So a
// shard that cannot be read as valid throws, and only a COMPLETE decision is
// ever written.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import { COLLAPSE_VERDICTS, isCompleteDecision } from './collapseDecisionGate.mjs'

export const COLLAPSE_SHARD_SCHEMA_VERSION = 1

const FEATURE_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
// `<dimension>:<class>` — exactly one colon, neither half empty.
const DECISION_KEY_RE = /^[^:\s][^:]*:[^:\s][^:]*$/

const fail = (code, detail) => { throw new Error(`${code}: ${detail}`) }

/** Pure: injectable shard directory — the ONLY resolver, used by both sides. */
export function resolveCollapseMapDir(env = process.env) {
  return env.FQPO_COLLAPSE_MAP_DIR || join(getSkillRoot(), 'references', 'collapse-map')
}

/** Pure: `<dir>/<KEY>.json`, key validated first — it becomes a filename. */
export function shardPathFor(mapDir, featureId) {
  if (typeof featureId !== 'string' || !FEATURE_KEY_RE.test(featureId)) {
    fail('COLLAPSE_MAP_INVALID_FEATURE_KEY', `${JSON.stringify(featureId)} is not a safe feature key (expected ${FEATURE_KEY_RE})`)
  }
  return join(mapDir, `${featureId}.json`)
}

/**
 * Pure: one decision entry. Validated on read as well as write, because the
 * file is hand-editable and a hand-edit is exactly how an `accept` with no
 * signature would get in.
 */
export function validateDecision(key, decision, path) {
  if (!DECISION_KEY_RE.test(String(key))) {
    fail('COLLAPSE_MAP_INVALID_KEY', `${path} key ${JSON.stringify(key)} is not "<dimension>:<class>"`)
  }
  if (!decision || typeof decision !== 'object' || Array.isArray(decision)) {
    fail('COLLAPSE_MAP_SHARD_MALFORMED', `${path} decision ${key} must be a plain object`)
  }
  if (!COLLAPSE_VERDICTS.includes(decision.verdict)) {
    fail('COLLAPSE_MAP_INVALID_VERDICT', `${path} decision ${key} has verdict ${JSON.stringify(decision.verdict)} (allowed: ${COLLAPSE_VERDICTS.join('|')})`)
  }
  if (!isCompleteDecision(decision)) {
    fail('COLLAPSE_MAP_INCOMPLETE_DECISION', `${path} decision ${key} needs decided_by and decided_at — a collapse is an operator decision and is recorded as one`)
  }
  if (decision.evidence_refs !== undefined && !Array.isArray(decision.evidence_refs)) {
    fail('COLLAPSE_MAP_INVALID_EVIDENCE', `${path} decision ${key} evidence_refs must be an array`)
  }
  if (decision.semantic_id !== undefined && !/^collapse:v1:[a-f0-9]{64}$/.test(decision.semantic_id)) {
    fail('COLLAPSE_MAP_INVALID_SEMANTIC_ID', `${path} decision ${key} semantic_id is not a collapse:v1 SHA-256 fingerprint`)
  }
  return decision
}

/** Pure: whole-document schema. Valid JSON with the wrong shape is a hard failure. */
export function validateShardDocument(doc, featureId, path) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    fail('COLLAPSE_MAP_SHARD_MALFORMED', `${path} root must be a JSON object`)
  }
  if (doc.schema_version !== COLLAPSE_SHARD_SCHEMA_VERSION) {
    fail('COLLAPSE_MAP_SHARD_SCHEMA_VERSION', `${path} has schema_version ${JSON.stringify(doc.schema_version)} (expected ${COLLAPSE_SHARD_SCHEMA_VERSION})`)
  }
  if (doc.feature_key !== featureId) {
    fail('COLLAPSE_MAP_SHARD_KEY_MISMATCH', `${path} declares feature_key ${JSON.stringify(doc.feature_key)} but is filed under ${featureId}`)
  }
  const decisions = doc.decisions ?? {}
  if (typeof decisions !== 'object' || Array.isArray(decisions)) {
    fail('COLLAPSE_MAP_SHARD_MALFORMED', `${path} decisions must be an object keyed by "<dimension>:<class>"`)
  }
  for (const [key, decision] of Object.entries(decisions)) validateDecision(key, decision, path)
  return decisions
}

/**
 * I/O: one shard's decisions, or `{}` when the feature has none.
 *
 * ENOENT (unmapped — the expected common case for a first run) is the ONLY
 * tolerated fault. Syntax errors, permission faults and schema corruption throw
 * with the bytes left on disk for a human to repair.
 */
export async function readCollapseShard(mapDir, featureId) {
  const path = shardPathFor(mapDir, featureId)
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return {}
    fail('COLLAPSE_MAP_SHARD_UNREADABLE', `${path} could not be read (${err.message}) — refusing to treat a persisted answer as unasked`)
  }
  let doc
  try {
    doc = JSON.parse(raw)
  } catch (err) {
    fail('COLLAPSE_MAP_SHARD_MALFORMED', `${path} is not valid JSON (${err.message}) — repair or delete it; it will not be silently replaced`)
  }
  return validateShardDocument(doc, featureId, path)
}

/** I/O: whole-map read, for operator inspection and backtest planning. */
export async function readAllCollapseShards(mapDir) {
  let names
  try {
    names = await readdir(mapDir)
  } catch (err) {
    if (err && err.code === 'ENOENT') return { features: {} }
    fail('COLLAPSE_MAP_DIR_UNREADABLE', `${mapDir} could not be listed (${err.message})`)
  }
  const keys = names.filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -'.json'.length)).sort()
  const entries = await Promise.all(keys.map(async (key) => [key, await readCollapseShard(mapDir, key)]))
  return { features: Object.fromEntries(entries.filter(([, d]) => Object.keys(d).length > 0)) }
}

/**
 * I/O: the ONLY decision writer. Validates every incoming decision BEFORE
 * touching the file, so a rejected write leaves the previous answers
 * byte-identical rather than half-applied.
 */
export async function persistCollapseDecisions(mapDir, featureId, incoming) {
  const path = shardPathFor(mapDir, featureId)
  for (const [key, decision] of Object.entries(incoming ?? {})) validateDecision(key, decision, path)
  const existing = await readCollapseShard(mapDir, featureId) // fails closed on corruption
  const decisions = { ...existing, ...incoming }
  await writeJsonAtomic(path, { schema_version: COLLAPSE_SHARD_SCHEMA_VERSION, feature_key: featureId, decisions })
  return structuredClone(decisions)
}
