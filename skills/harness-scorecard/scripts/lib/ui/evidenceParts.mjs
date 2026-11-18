// Pieces shared by the evidence bundles (SPEC-data-accuracy §4.7, §4.9): a session view (receipt +
// usage row, transcript as a location string, never a served path) and screenshot matching. Pure.
import { isSafeSessionId } from '../readers/usage/values.mjs'

export const list = (value) => (Array.isArray(value) ? value : [])

const TRANSCRIPT = Object.freeze({ claude: (id) => `~/.claude/projects/…/${id}.jsonl`, codex: (id) => `~/.codex/sessions/…/rollout-…-${id}.jsonl` })
export const transcriptOf = ({ runtime, sessionId }) => (isSafeSessionId(sessionId) && Object.hasOwn(TRANSCRIPT, runtime) ? TRANSCRIPT[runtime](sessionId) : null)

export const usageRowOf = (rows, runtime, sessionId) => rows.find((row) => row.id === `session-usage:${runtime}:${sessionId}`)

// r: a listed receipt { file, runtime, sessionId, startedAt?, endedAt? } → the session the panel shows.
export const receiptView = (rows, fallbackModel) => (r) => {
  const usage = usageRowOf(rows, r.runtime, r.sessionId)
  return {
    file: r.file, runtime: r.runtime ?? null, sessionId: r.sessionId ?? null,
    model: usage?.facts?.primaryModel ?? usage?.model ?? r.model ?? fallbackModel ?? null,
    costUsd: typeof usage?.facts?.costUsd === 'number' ? usage.facts.costUsd : null, transcript: transcriptOf(r),
    startedAt: r.startedAt ?? usage?.facts?.firstStartedAt ?? null, endedAt: r.endedAt ?? usage?.facts?.lastEndedAt ?? null,
  }
}

// A screenshot belongs to an id when its name or its folder starts with it (TC-1 is not TC-10).
const startsWithId = (name, id) => name.startsWith(id) && !/^\d/.test(name.slice(id.length))
export const shotOf = (id) => (path) => startsWithId(path.split('/').at(-1), id) || startsWithId(path.split('/').at(-2) ?? '', id)
