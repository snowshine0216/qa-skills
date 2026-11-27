// Claude Code `api-request` transcript lines → request entries — PURE (lines in, values out).
//
// A Claude Code transcript (main and subagent, verified 2026-11-27) writes one line per API request:
// {"type":"api-request","timestamp":...,"params":{"model":"claude-opus-5-5","output_config":{"effort":"high"}}}.
// Only { ts, model, effort } is kept; no prompt text, digest or other params. A model that is not a plain
// model id (modelId.mjs) or an effort that is not a short slug is null, never guessed.
// Codex: no Codex transcript reader exists in lib/run-trace yet, so turn_context.reasoning_effort is not read here.
import { isModelId } from './modelId.mjs'

const EFFORT = /^[a-z][a-z0-9_-]{0,31}$/

const parseLine = (line) => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const requestOf = (record) => {
  if (record?.type !== 'api-request' || typeof record.timestamp !== 'string' || !isObject(record.params)) return null
  const { model, output_config: config } = record.params
  const effort = isObject(config) ? config.effort : undefined
  return { ts: record.timestamp, model: isModelId(model) ? model : null, effort: typeof effort === 'string' && EFFORT.test(effort) ? effort : null }
}

/** Transcript lines → [{ ts, model, effort }] in line order (model / effort null when absent or not plain). */
export const parseApiRequests = (lines) => lines.map(parseLine).map(requestOf).filter(Boolean)

export const isEffort = (v) => typeof v === 'string' && EFFORT.test(v)

/** The most frequent non-null value (a tie goes to the one seen first), or null when none. */
export const mostUsed = (values) => {
  const counts = values.filter((v) => v !== null && v !== undefined)
    .reduce((acc, v) => acc.set(v, (acc.get(v) ?? 0) + 1), new Map())
  return [...counts.entries()].reduce((best, entry) => (best === null || entry[1] > best[1] ? entry : best), null)?.[0] ?? null
}
