// Pieces shared by the evidence bundles (SPEC-data-accuracy §4.7, §4.9, SPEC-records-only T39): a session view
// (receipt + usage row; no transcript location), the task-metric records under a run folder, and screenshot
// matching. Pure.
export const list = (value) => (Array.isArray(value) ? value : [])

export const usageRowOf = (rows, runtime, sessionId) => rows.find((row) => row.id === `session-usage:${runtime}:${sessionId}`)

// r: a listed receipt { file, runtime, sessionId, startedAt?, endedAt? } → the session the panel shows.
export const receiptView = (rows, fallbackModel) => (r) => {
  const usage = usageRowOf(rows, r.runtime, r.sessionId)
  return {
    file: r.file, runtime: r.runtime ?? null, sessionId: r.sessionId ?? null,
    model: usage?.facts?.primaryModel ?? usage?.model ?? r.model ?? fallbackModel ?? null,
    costUsd: typeof usage?.facts?.costUsd === 'number' ? usage.facts.costUsd : null,
    startedAt: r.startedAt ?? usage?.facts?.firstStartedAt ?? null, endedAt: r.endedAt ?? usage?.facts?.lastEndedAt ?? null,
  }
}

// --- task-metric records -------------------------------------------------------------------
// A record's attempts as the panels show them: number, kind, outcome, model, time and cost (never timestamps).
export const attemptView = (a) => ({
  n: a.n ?? null, kind: a.kind ?? null, outcome: a.outcome ?? null, model: a.model ?? null,
  elapsedSeconds: a.elapsed_seconds ?? null, costUsd: a.llm_cost_usd ?? null,
})

const recordView = (row) => {
  const f = row.facts
  return {
    rowId: row.id, path: row.source?.ref ?? null, skill: f.skill, taskType: f.taskType ?? null, runId: f.runId ?? null, model: row.model ?? null,
    costUsd: f.costUsd ?? null, costSource: f.costSource ?? null, elapsedSeconds: f.elapsedSeconds ?? null, attempts: list(f.attempts).map(attemptView),
  }
}

const sharedRuns = (row) => (typeof row.facts?.context?.shared_runs === 'string' ? row.facts.context.shared_runs.split(';') : [])
const isUnder = (ref) => (row) => row.lane === 'task-metric' && (String(row.source?.ref ?? '').startsWith(`${ref}/`) || sharedRuns(row).includes(ref))
const byPath = (a, b) => String(a.path).localeCompare(String(b.path))

// ref: a run or plan folder under output/ → its records (path under that folder) and the shared_session
// records that list it (context.shared_runs), by path.
export const recordsUnder = (rows, ref) => (typeof ref === 'string' && ref ? rows.filter(isUnder(ref)).map(recordView).sort(byPath) : [])

// A screenshot belongs to an id when its name or its folder starts with it (TC-1 is not TC-10).
const startsWithId = (name, id) => name.startsWith(id) && !/^\d/.test(name.slice(id.length))
export const shotOf = (id) => (path) => startsWithId(path.split('/').at(-1), id) || startsWithId(path.split('/').at(-2) ?? '', id)
