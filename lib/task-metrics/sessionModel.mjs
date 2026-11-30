// The model a session ran on, from its own transcript lines (the same lines thinkingEffort.mjs reads). Pure.
// Codex: turn_context payload.model. Claude Code: assistant message.model (never '<synthetic>').
// The model seen most often wins, ties to the first seen; only a plain model id (modelId.mjs) ever leaves.
// Used when a record's usage window holds no usage, so the attempt still names the session's model, at the same
// whole-session scope its thinking_effort is read at.
import { isModelId } from '../run-trace/usage/modelId.mjs'

const MARKERS = ['"turn_context"', '"assistant"']
const SYNTHETIC = '<synthetic>'

const parsed = (line) => {
  if (typeof line !== 'string' || !MARKERS.some((m) => line.includes(m))) return null
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const modelOfLine = (line) => {
  const entry = parsed(line)
  const model = entry?.type === 'turn_context' ? entry.payload?.model : entry?.type === 'assistant' ? entry.message?.model : null
  return isModelId(model) && model !== SYNTHETIC ? model : null
}

const countsOf = (models) => models.reduce((acc, m) => acc.set(m, (acc.get(m) ?? 0) + 1), new Map())

/** → the session's most-seen model id, or null. */
export const sessionModelOf = (lines) => {
  const models = (Array.isArray(lines) ? lines : []).map(modelOfLine).filter(Boolean)
  const counts = countsOf(models)
  return [...counts.entries()].reduce((best, entry) => (best === null || entry[1] > best[1] ? entry : best), null)?.[0] ?? null
}
