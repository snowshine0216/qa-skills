// The backfill's source chooser (design-backfill.md T34). Pure. For each run folder and each of its stamped
// sessions one attempt with that session's own usd, tokens and ledger row id. Sources, strongest first:
// transcript (every stamped session is Claude with a live transcript: the skill's own gather path prices
// it, so usd here is null), run-cost, session, shared, unavailable; a run's source is the weakest of its
// sessions'. A run paid by a shared_session unit gets a link attempt of usd 0 (decision 3), or usd null
// when the unit itself has no usd (Codex tokens-only). steps: the run-cost rows' steps minus shared ones,
// raw ({ name, status, usd, tokens: sum of four, aiMs, wallMs }); T35 converts them to the record schema.
import { sessionPlan } from './sessionPlan.mjs'
import { usageKey } from './usageIndex.mjs'

const RANK = Object.freeze(['transcript', 'run-cost', 'session', 'shared', 'unavailable'])
const TRANSCRIPT = Object.freeze({ source: 'transcript', usd: null, tokens: null, from: null, shared: null, steps: null, problem: null })

const weakest = (sources) => sources.reduce((a, b) => (RANK.indexOf(b) > RANK.indexOf(a) ? b : a), RANK[0])

const skillMapOf = (runs, usage) => new Map([
  ...[...usage.sessions.values()].flatMap((row) => row.facts.runs.map((r) => [r.runDir, r.skill])),
  ...[...usage.runCosts.values()].flat().map((row) => [row.facts.runDir, row.facts.skill]),
  ...runs.map((run) => [run.runDir, run.skill]),
])

const plansOf = (runs, usage) => {
  const skillOf = skillMapOf(runs, usage)
  const inputRunDirs = new Set(runs.map((r) => r.runDir))
  const stamped = runs.flatMap((run) => run.sessions.map((s) => ({ ...s, runDir: run.runDir })))
  const bySession = Map.groupBy(stamped, (s) => usageKey(s.runtime, s.sessionId))
  return new Map([...bySession].map(([key, list]) => [key, sessionPlan({
    runtime: list[0].runtime, sessionId: list[0].sessionId, su: usage.sessions.get(key) ?? null,
    rcRows: usage.runCosts.get(key) ?? [], stampRuns: list, skillOf, inputRunDirs,
  })]))
}

const isTranscriptRun = (run, transcripts) => run.sessions.every((s) => s.runtime === 'claude' && transcripts.has(`claude:${s.sessionId}`))

const attemptOf = (session, share, model) => ({
  runtime: session.runtime, sessionId: session.sessionId, startedAt: session.startedAt, endedAt: session.endedAt,
  usd: share.usd, tokens: share.tokens, model, from: share.from, shared: share.shared,
})

const problemsOf = (run, ledgerShares, transcript) => [
  ...ledgerShares.filter((s) => s.problem && !transcript).map((s) => ({ runDir: run.runDir, code: s.problem })),
  ...(transcript && ledgerShares.some((s) => s.shared) ? [{ runDir: run.runDir, code: 'TRANSCRIPT_OVERLAPS_SHARED' }] : []),
]

const chooseRun = (run, plans, usage, transcripts) => {
  const keys = run.sessions.map((s) => usageKey(s.runtime, s.sessionId))
  const ledgerShares = keys.map((key) => plans.get(key).perRun.get(run.runDir))
  const transcript = isTranscriptRun(run, transcripts)
  const shares = transcript ? ledgerShares.map(() => TRANSCRIPT) : ledgerShares
  const source = weakest(shares.map((s) => s.source))
  const attempts = run.sessions.map((s, i) => attemptOf(s, shares[i], usage.sessions.get(keys[i])?.facts.primaryModel ?? null))
  return {
    run: {
      skill: run.skill, runDir: run.runDir, source, attempts,
      steps: source === 'run-cost' ? shares.flatMap((s) => s.steps) : null,
      sharedTaskIds: [...new Set(shares.map((s) => s.shared).filter(Boolean))],
    },
    problems: problemsOf(run, ledgerShares, transcript),
  }
}

/** { runs (groupRuns), usage (indexUsageRows), transcripts: Set<'claude:<id>'> } → { runs, shared, excluded, problems }. */
export const chooseCosts = ({ runs, usage, transcripts = new Set() }) => {
  const plans = plansOf(runs, usage)
  const chosen = runs.map((run) => chooseRun(run, plans, usage, transcripts))
  return {
    runs: chosen.map((c) => c.run),
    shared: [...plans.values()].flatMap((p) => p.units),
    excluded: [...plans.values()].flatMap((p) => p.excluded),
    problems: chosen.flatMap((c) => c.problems),
  }
}
