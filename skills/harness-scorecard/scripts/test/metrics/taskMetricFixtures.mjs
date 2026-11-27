// Row builders for the task-metric lane and the legacy areview rows beside it. Pure data.
const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-26T00:00:00Z' }

export const attempt = (n, kind, cost, elapsed = 10, outcome = 'ok') => ({ n, kind, outcome, model: 'm', elapsed_seconds: elapsed, llm_cost_usd: cost })

// A record step (readers/taskmetrics/rows.mjs stepOf): ai = ai_seconds, tokens; unknown stays null.
export const step = (name, { ai = null, tokens = null, usd = 0, wall = null } = {}) => ({
  name, group: 'agent', phase: null, status: 'ok', llm_cost_usd: usd, tokens, ai_seconds: ai, wall_seconds: wall, machine_seconds: null,
})

// A task-metric row. facts override any default; attempts default to one `judge` attempt of `costUsd`.
export const tm = (key, { date = '2026-11-26', view = 'Grid', job = 'J1', type = 'failure_triage', skill = 'automation-review', costUsd = 1, attempts, ...facts } = {}) => {
  const list = attempts ?? [attempt(1, 'judge', costUsd)]
  const known = list.every((a) => a.llm_cost_usd !== null)
  return {
    id: `task-metric:${skill}:${key}`, lane: 'task-metric', date, project: null, view, job, model: 'm', source,
    facts: {
      skill, taskType: type, pipeline: 'grid', platformVersion: '11.6.1', roundId: 'grid@11.6.1', runId: 'grid:2026-11-26', attempt: list.length, attempts: list,
      costUsd: known ? list.reduce((s, a) => s + a.llm_cost_usd, 0) : null, costSource: known ? 'transcript' : 'unavailable',
      elapsedSeconds: list.reduce((s, a) => s + a.elapsed_seconds, 0), humanMinutes: 0, agentVerdict: 'SCRIPT', referenceVerdict: null,
      evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null }, tcId: null, build: null, parentBuild: null, ...facts,
    },
    corrections: [], verdictOverride: null,
  }
}

// A legacy-shaped areview pipeline-tc row (no task metrics), as the reader writes it.
export const legacyTc = (tc, { date = '2026-11-20', view = 'CustomAppWebTest', job = 'J1', build = 10, profile = 'afternoon', triage = 'script', run = '2026-11-20', ...facts } = {}) => ({
  id: `pipeline-tc:areview:${profile}:${date}:${job}:${tc}`, lane: 'pipeline-tc', date, project: null, view, job, model: null, source,
  facts: { origin: 'areview', tc, triage, hand: null, inSummary: true, build, runId: `${profile}:${run}`, jiraKeys: [], platformVersion: '11.6.1', ...facts },
  corrections: [], verdictOverride: null,
})

export const receipt = (sourceId, status = 'ok') => ({ sourceId, status, startedAt: 'a', finishedAt: 'b', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null })
export const sources = (...ids) => new Map(ids.map((id) => [id, { status: 'ok' }]))
