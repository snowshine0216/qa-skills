// Pieces shared by the evidence bundles (SPEC-data-accuracy §4.7, §4.9, SPEC-records-only T39, T41): a session
// view (the receipt only; no transcript location), the task-metric records under a run folder, and screenshot
// matching. Pure.
import { listedRuns } from '../readers/taskmetrics/listedRuns.mjs'

export const list = (value) => (Array.isArray(value) ? value : [])

// A session's cost is not a record field and the session rows are retired (T41), so it is not recorded here:
// the run's records (recordsUnder) carry the cost. fallbackModel: the run row's model (the record's,
// settle/usage.mjs). r: a listed receipt { file, runtime, sessionId, model?, startedAt?, endedAt? } → the session.
export const receiptView = (fallbackModel) => (r) => ({
  file: r.file, runtime: r.runtime ?? null, sessionId: r.sessionId ?? null, model: r.model ?? fallbackModel ?? null,
  costUsd: null, startedAt: r.startedAt ?? null, endedAt: r.endedAt ?? null,
})

// --- task-metric records -------------------------------------------------------------------
// A record's attempts as the panels show them: number, kind, outcome, model, thinking effort (null = not recorded),
// time and cost (never timestamps).
export const attemptView = (a) => ({
  n: a.n ?? null, kind: a.kind ?? null, outcome: a.outcome ?? null, model: a.model ?? null,
  elapsedSeconds: a.elapsed_seconds ?? null, costUsd: a.llm_cost_usd ?? null, thinkingEffort: a.thinking_effort ?? null,
})

const recordView = (row) => {
  const f = row.facts
  return {
    rowId: row.id, path: row.source?.ref ?? null, skill: f.skill, taskType: f.taskType ?? null, runId: f.runId ?? null, model: row.model ?? null,
    costUsd: f.costUsd ?? null, costSource: f.costSource ?? null, elapsedSeconds: f.elapsedSeconds ?? null, attempts: list(f.attempts).map(attemptView),
  }
}

const isUnder = (ref) => (row) => row.lane === 'task-metric' && (String(row.source?.ref ?? '').startsWith(`${ref}/`) || listedRuns(row).includes(ref))
const byPath = (a, b) => String(a.path).localeCompare(String(b.path))

// ref: a run or plan folder under output/ → its records (path under that folder) and the shared_session and
// batch records that list it (listedRuns.mjs), by path.
export const recordsUnder = (rows, ref) => (typeof ref === 'string' && ref ? rows.filter(isUnder(ref)).map(recordView).sort(byPath) : [])

// A screenshot belongs to an id when its name or its folder starts with it (TC-1 is not TC-10).
const startsWithId = (name, id) => name.startsWith(id) && !/^\d/.test(name.slice(id.length))
export const shotOf = (id) => (path) => startsWithId(path.split('/').at(-1), id) || startsWithId(path.split('/').at(-2) ?? '', id)
