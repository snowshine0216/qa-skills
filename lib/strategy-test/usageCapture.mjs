// lib/strategy-test/usageCapture.mjs
import { appendFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseAgentUsageBlock } from '../cost-tracker/usageParser.mjs'
import { writeJsonAtomic } from './costRecordingCli.mjs'

export const USAGE_INSTRUCTION = [
  '<usage>',
  'total_tokens: <integer>',
  'tool_uses: <integer>',
  'duration_ms: <integer>',
  '</usage>',
].join('\n')

const USAGE_FILE = 'run_usage.json'
const OBS_FILE = 'usage_observations.jsonl'

function emptyTotals() {
  return {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    total_tokens: 0,
    tool_uses: 0,
    duration_ms: 0,
    total_tokens_scope: 'not_reported',
  }
}

export async function seedRunUsageFile(runDir) {
  const seed = {
    requested: true,
    captured_keys: [],
    missing_keys: [],
    coverage_status: 'not_reported',
    breakdown_status: 'not_reported',
    totals: emptyTotals(),
  }
  await writeJsonAtomic(join(runDir, USAGE_FILE), seed)
  return seed
}

export function parseUsageFromText(text) {
  if (typeof text !== 'string' || !text) return { parse_status: 'missing' }
  if (!text.includes('<usage>')) return { parse_status: 'missing' }
  const parsed = parseAgentUsageBlock(text)
  if (!parsed) return { parse_status: 'malformed' }
  return {
    parse_status: 'valid',
    totals: {
      total_tokens: Number(parsed.total_tokens ?? 0),
      tool_uses: Number(parsed.tool_uses ?? 0),
      duration_ms: Number(parsed.duration_ms ?? 0),
    },
  }
}

export async function appendUsageObservation(runDir, observation) {
  await appendFile(join(runDir, OBS_FILE), `${JSON.stringify(observation)}\n`, 'utf8')
}

async function readObservations(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, OBS_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const out = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* skip malformed */ }
  }
  return out
}

function canonicalize(observations) {
  const observedOrder = []
  const seen = new Set()
  const latestValid = new Map()
  for (const obs of observations) {
    const key = obs?.usage_key
    if (typeof key !== 'string' || !key) continue
    if (!seen.has(key)) { seen.add(key); observedOrder.push(key) }
    if (obs.parse_status === 'valid') latestValid.set(key, obs)
  }
  const capturedKeys = [...latestValid.keys()].sort()
  const missingKeys = observedOrder.filter((k) => !latestValid.has(k)).sort()
  const totals = emptyTotals()
  for (const obs of latestValid.values()) {
    totals.total_tokens += Number(obs.total_tokens ?? 0)
    totals.tool_uses += Number(obs.tool_uses ?? 0)
    totals.duration_ms += Number(obs.duration_ms ?? 0)
  }
  const coverage_status = capturedKeys.length === 0
    ? 'not_reported'
    : missingKeys.length === 0 ? 'complete' : 'partial'
  const breakdown_status = capturedKeys.length === 0 ? 'not_reported' : 'total_only'
  totals.total_tokens_scope = capturedKeys.length === 0
    ? 'not_reported'
    : missingKeys.length === 0 ? 'exact_all_keys' : 'captured_keys_only'
  return {
    requested: true,
    captured_keys: capturedKeys,
    missing_keys: missingKeys,
    coverage_status,
    breakdown_status,
    totals,
  }
}

export async function recomputeCanonical(runDir) {
  const observations = await readObservations(runDir)
  const canon = canonicalize(observations)
  await writeJsonAtomic(join(runDir, USAGE_FILE), canon)
  return canon
}

export async function recordUsageAttempt({ runDir, usageKey, rawText, now = () => new Date().toISOString() }) {
  const parsed = parseUsageFromText(rawText)
  const observation = {
    usage_key: usageKey,
    recorded_at: now(),
    captured: parsed.parse_status === 'valid',
    parse_status: parsed.parse_status,
    ...(parsed.totals ?? {}),
  }
  await appendUsageObservation(runDir, observation)
  await recomputeCanonical(runDir)
  const result = {
    ok: true,
    usage_key: usageKey,
    requested: true,
    captured: observation.captured,
    observation_stored_in: join(runDir, OBS_FILE),
    canonical_stored_in: join(runDir, USAGE_FILE),
  }
  if (observation.captured) {
    result.source = 'usage_block'
  } else {
    result.parse_status = observation.parse_status
  }
  return result
}
