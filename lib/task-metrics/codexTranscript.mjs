// Pure Codex rollout reducers: ownership, token deltas and measured task spans.
import { INVALID_MODEL, isModelId } from '../run-trace/usage/modelId.mjs'

const TOKEN_KEYS = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens']

const ABS_ARTIFACT = /\/[A-Za-z0-9._@%+=:,~/-]*\/output\/automation-review\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._@%+=:,~/-]+)?/g
const TOOL_CALLS = new Set(['custom_tool_call', 'function_call'])

const toolRequestText = (record) => {
  const payload = record?.type === 'response_item' ? record.payload : null
  if (!TOOL_CALLS.has(payload?.type)) return null
  return [payload.input, payload.arguments].filter((value) => typeof value === 'string').join('\n')
}

const artifactRefsOf = (records) => records.flatMap((record) => toolRequestText(record)?.match(ABS_ARTIFACT) ?? [])
const isManifest = (path) => /\/[^/]*manifest[^/]*\.json$/.test(path)
const isOutput = (path) => /\/(?:judgment|hand)\//.test(path)

const runRootOf = (path) => {
  const marker = '/output/automation-review/'
  const at = path.indexOf(marker)
  if (at < 0) return null
  const parts = path.slice(at + marker.length).split('/')
  return parts.length >= 2 ? `${path.slice(0, at)}${marker}${parts[0]}/${parts[1]}` : null
}

const triggered = (record) => record?.type === 'inter_agent_communication_metadata'
  && record.payload?.trigger_turn === true

const routedTask = (record) => {
  if (record?.type !== 'response_item' || record.payload?.type !== 'message' || record.payload?.role !== 'developer') return false
  const text = record.payload.content?.map((part) => part?.text ?? '').join('\n').trimStart() ?? ''
  return text.startsWith('Message Type: NEW_TASK') && text.includes('Task name:') && text.includes('Payload:')
}

const ownershipBoundary = (records) => {
  const triggeredAt = records.findIndex(triggered)
  return triggeredAt >= 0 ? triggeredAt : records.findIndex(routedTask)
}

const withPriorContext = (records, boundary, owned) => {
  const prior = records.slice(0, boundary).findLast((record) => record?.type === 'turn_context')
  return prior ? [prior, ...owned] : owned
}

const verifiedOwnership = (records) => {
  const boundary = ownershipBoundary(records)
  if (boundary < 0) return null
  const candidates = records.slice(boundary + 1)
  const refs = artifactRefsOf(candidates)
  const owner = refs.find(isManifest) ?? refs.find(isOutput)
  const root = owner ? runRootOf(owner) : null
  if (!root) return null
  return { records: withPriorContext(records, boundary, candidates), root }
}

export const ownedRecords = (records, isChild) => {
  if (!isChild) return records
  const verified = verifiedOwnership(records)
  if (verified) return verified.records
  const boundary = ownershipBoundary(records)
  return boundary < 0 ? [] : withPriorContext(records, boundary, records.slice(boundary + 1))
}

// Only verified artifact references leave the transcript parser. The first own
// manifest (or output when no manifest was requested) selects exactly one run.
export const codexTaskOf = (records) => {
  const refs = artifactRefsOf(records)
  const owner = refs.find(isManifest) ?? refs.find(isOutput)
  const root = owner ? runRootOf(owner) : null
  return root ? [...new Set(refs.filter((path) => path.startsWith(`${root}/`)))].join('\n') || null : null
}

const count = (value) => (Number.isFinite(value) ? value : 0)
const tokenValues = (usage) => Object.fromEntries(TOKEN_KEYS.map((key) => [key, count(usage?.[key])]))
const minus = (next, prior) => Object.fromEntries(TOKEN_KEYS.map((key) => [key, next[key] - prior[key]]))
const usableDelta = (delta) => TOKEN_KEYS.every((key) => delta[key] >= 0) && TOKEN_KEYS.some((key) => delta[key] > 0)

const deltaOf = (total, last, prior) => {
  if (prior === null) return last
  const delta = minus(total, prior)
  return usableDelta(delta) ? delta : TOKEN_KEYS.every((key) => delta[key] === 0) ? null : last
}

const usageEntry = (record, model, raw) => {
  const cacheRead = raw.cached_input_tokens
  const cacheCreation = raw.cache_write_input_tokens
  return {
    ts: record.timestamp, model: isModelId(model) ? model : INVALID_MODEL,
    input: Math.max(0, raw.input_tokens - cacheRead - cacheCreation),
    output: raw.output_tokens, cacheRead, cacheCreation,
    cacheCreation5m: cacheCreation, cacheCreation1h: 0,
  }
}

export const codexUsageOf = (records) => {
  const state = records.reduce((acc, record) => {
    if (record?.type === 'event_msg' && record.payload?.type === 'task_started') return { ...acc, prior: null }
    if (record?.type === 'turn_context') return { ...acc, model: record.payload?.model ?? acc.model }
    if (record?.type !== 'event_msg' || record.payload?.type !== 'token_count') return acc
    const info = record.payload.info
    if (!info?.total_token_usage) return acc
    const total = tokenValues(info.total_token_usage)
    const last = tokenValues(info.last_token_usage ?? info.total_token_usage)
    const delta = deltaOf(total, last, acc.prior)
    const entry = delta && typeof record.timestamp === 'string' ? usageEntry(record, acc.model, delta) : null
    return { ...acc, prior: total, entries: entry ? [...acc.entries, entry] : acc.entries }
  }, { model: null, prior: null, entries: [] })
  return state.entries
}

export const codexActiveOf = (records) => records.flatMap((record) => {
  const payload = record?.type === 'event_msg' ? record.payload : null
  const ms = payload?.type === 'task_complete' ? payload.duration_ms : null
  const ts = typeof payload?.completed_at === 'string' ? payload.completed_at : record?.timestamp
  return Number.isFinite(ms) && ms >= 0 && typeof ts === 'string' ? [{ ts, ms }] : []
})
