// Settled ledger rows for the cost metric tests: run rows already carry facts.usage and session
// rows already carry facts.attribution, as collector/settle/usage.mjs leaves them.
const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-16T00:00:00Z' }

export const fixRow = (tc, { date = '2026-11-16', outcome = 'green', model = null, usage = null, origin = 'direct' } = {}) => ({
  id: `fix:${origin}:${tc}:${date}`, lane: 'fix', date, project: null, view: null, job: null, model, source,
  facts: { tc, origin, outcome, step: 'merged', bounced: false, ...(usage ? { usage } : {}) },
  corrections: [], verdictOverride: null,
})

export const covered = (sessions) => ({ sessions, covered: true, costUsd: null, tokensOnly: false })
export const notCovered = (sessions, tokensOnly = false) => ({ sessions, covered: false, costUsd: null, tokensOnly })

export const TOKENS = (input, output, cacheRead, cacheCreation) => ({ input, output, cacheRead, cacheCreation })

// runs: the session's stamped runs ([{ skill, runDir }]); [] = an old row that names no run.
export const sessionRow = (sid, rowIds, { cls = 'single', status = 'reported', costUsd = 1, tokens = TOKENS(1, 1, 1, 1), model = 'claude-opus-5-5', runtime = 'claude', runs = [], date = '2026-11-16' } = {}) => ({
  id: `session-usage:${runtime}:${sid}`, lane: 'session-usage', date, project: null, view: null, job: null, model,
  facts: {
    runtime, sessionId: sid, status, costUsd: status === 'reported' ? costUsd : null, costSource: status === 'reported' ? 'reported' : null,
    costSkipReason: null, tokens, models: [], primaryModel: model, runs, attribution: { class: cls, rowIds: [...rowIds].sort() },
  },
  source: { kind: `usage-${runtime}`, ref: `harness-scorecard/cache/usage/${runtime}-${sid}.json`, hash: null, readAt: '2026-11-16T00:00:00Z' },
  corrections: [], verdictOverride: null,
})

export const run1 = (skill, runDir) => [{ skill, runDir }]

// An automation-review pipeline TC row: an areview.coverage unit when in the summary, an
// areviewhand.conclusive unit when hand is set.
export const pipelineRow = (tc, { date = '2026-11-17', triage = 'script', hand = null, inSummary = true, usage = null } = {}) => ({
  id: `pipeline-tc:areview:afternoon:${date}:JOB_A:${tc}`, lane: 'pipeline-tc', date, project: null, view: 'LibraryHome', job: 'JOB_A', model: null,
  source: { kind: 'areview-case', ref: `output/automation-review/afternoon/${date}/cases/${tc}.json#c1`, hash: null, readAt: '2026-11-17T00:00:00Z' },
  facts: { origin: 'areview', tc, triage, hand, inSummary, ...(usage ? { usage } : {}) },
  corrections: [], verdictOverride: null,
})

export const COST_SOURCES = new Map(['qa-wdio-fix-jobs', 'areview-fix', 'github', 'qa-test-plan', 'qa-test-run', 'usage', 'taskmetrics'].map((id) => [id, { status: 'ok' }]))
