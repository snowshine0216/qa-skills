// defect-verify batch overhead (SPEC-verify-metrics V2). Pure. In batch mode one session pays for several
// run folders; each run record holds only its own share (runShare.mjs). What no run owns goes to one
// verify_batch record in the first run folder: main-thread usage outside every run's step windows (the
// batch-dispatch step, the one message with every case list) and subagents that name no run, or name a
// run with no trace (that run's own record is unavailable). Run records + this record = the session.
import { basename, dirname } from 'node:path'
import { withThinkingEffort } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { partitionMain } from './runShare.mjs'

const tokenTotal = (m) => Object.values(m.tokens ?? {}).reduce((s, n) => s + n, 0)
/** The model with the most tokens in a costSessionUsage result, or null. */
export const mainModelOf = (cost) => Object.entries(cost?.models ?? {}).sort((a, b) => tokenTotal(b[1]) - tokenTotal(a[1]))[0]?.[0] ?? null
const priced = (cost) => cost?.transcriptFound === true && typeof cost.usd === 'number'
const relativeRun = (runDir) => `${basename(dirname(runDir))}/${basename(runDir)}`

/** views: { [runId]: loadSessionUsage() of that run } → per subagent index, the run that names it, or null. */
export const subagentOwners = (views, runs) => {
  const count = Math.max(0, ...runs.map((r) => views[r.id]?.subagents?.length ?? 0))
  return Array.from({ length: count }, (_, i) => runs.find((r) => views[r.id]?.subagents?.[i]?.namesThisRun)?.id ?? null)
}

/** → { main, subagents }: the usage no run record holds. pricedHere: the runs whose own record prices this
 * session (default: all); a run whose record reads another session (its latest stamp is a fork's) claims
 * nothing of this one, so what its windows and subagents would hold stays here and is counted once. */
export const batchRestUsage = ({ main, subagents, owners, runs, pricedHere = null }) => {
  const claiming = pricedHere ? runs.filter((r) => pricedHere.has(r.id)) : runs
  const traced = new Set(claiming.filter((r) => r.windows.length > 0).map((r) => r.id))
  return {
    main: partitionMain(main, claiming).rest,
    subagents: subagents.filter((_, i) => !traced.has(owners[i])).map((s, n) => ({ id: `batch-subagent-${n + 1}`, usage: s.usage })),
  }
}

const earliest = (values) => values.filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null
const latest = (values) => values.filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? null

/** views: every batch run's loadSessionUsage() → { startedAt, endedAt }: the span of their stamp windows
 *  (null at an end none recorded). The same whichever run ends last, and never "now". */
export const batchWindowOf = (views) => ({
  startedAt: earliest(views.map((v) => v?.startedAt)), endedAt: latest(views.map((v) => v?.endedAt)),
})

const firstStart = (run) => (run.windows.length ? Math.min(...run.windows.map((w) => w.start)) : Infinity)

/** The run whose trace began first (no trace = last); ties go by path. */
export const firstRunOf = (runs) => [...runs]
  .sort((a, b) => firstStart(a) - firstStart(b) || a.id.localeCompare(b.id))[0]?.id ?? null

/** One verify_batch record. elapsed_seconds is 0: the batch's wall time is already in its run records.
 *  humanMinutes / effortContext: the batch-round owner minutes (runEffort.mjs batchEffortOf).
 *  thinkingEffort: the session's thinking effort, on the attempt when known. */
export const buildBatchRecord = ({ sessionId, runDirs, firstRunName, window, cost, harnessVersion, recordedAt, evidence, humanMinutes = 0, effortContext = {}, thinkingEffort = null }) => {
  const available = priced(cost)
  const model = mainModelOf(cost) ?? 'unknown'
  const usd = available ? cost.usd : null
  return {
    schema: 'qa-task-metrics/v1', skill: 'defect-verify', task_id: `verify_batch:${sessionId}`, run_id: firstRunName,
    task_type: 'verify_batch', model, harness_version: harnessVersion, product_area: 'batch', build_id: null, platform_version: null,
    agent_verdict: null, reference_verdict: null, evidence, round_id: firstRunName, attempt: 1,
    attempts: [withThinkingEffort({ n: 1, kind: 'batch', started_at: window.startedAt, ended_at: window.endedAt, outcome: 'overhead', model, elapsed_seconds: 0, llm_cost_usd: usd }, thinkingEffort)],
    human_intervention_minutes: humanMinutes, elapsed_seconds: 0, llm_cost_usd: usd, llm_cost_source: available ? 'transcript' : 'unavailable',
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    context: { batch_runs: runDirs.map(relativeRun).join(';'), batch_size: runDirs.length, session_id: sessionId, ...effortContext },
    recorded_at: recordedAt,
  }
}

