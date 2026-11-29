// Defect verify drilldown fixtures (SPEC-verify-metrics verify-view). Records are made by the real defect-verify
// builders (taskMetrics, runSteps, runUsage, stageFacts, traceGaps, batchRecord, pilotMetrics) and turned into ledger
// rows by the real task-metric reader, so the view reads exactly what a collect would store.
//   BCIN-1  run A single (11-24, 9 stages ok) and run B batch (11-25, browser-confirm failed, comment skipped)
//   BCIN-2  run C in the same batch, SKIPPED at build-inclusion (AWAIT_ENV_UPGRADE)
//   BCIN-3  pilot defect_assessment (11-26) plus the pilot's verify_batch record
//   BCIN-4  run D unavailable (no session): usd null, no steps
//   batch   the 11-25 batch's verify_batch record, stored in run B's folder
import { buildDefectRecord, outcomeOf } from '../../../../defect-verify/scripts/lib/verify/taskMetrics.mjs'
import { runStepsOf } from '../../../../defect-verify/scripts/lib/verify/runSteps.mjs'
import { attemptCostsOf, singleRunUsage } from '../../../../defect-verify/scripts/lib/verify/runUsage.mjs'
import { stageFactsOf } from '../../../../defect-verify/scripts/lib/verify/stageFacts.mjs'
import { traceGaps } from '../../../../defect-verify/scripts/lib/verify/traceGaps.mjs'
import { buildBatchRecord } from '../../../../defect-verify/scripts/lib/verify/batchRecord.mjs'
import { assessmentRecords } from '../../../../defect-verify/scripts/lib/pilot/pilotMetrics.mjs'
import { taskMetricRow } from '../../lib/readers/taskmetrics/rows.mjs'

const OPUS = 'claude-opus-5-5'
const T = (day, hms) => `2026-11-${day}T${hms}.000Z`
const entry = (ts, input) => ({ ts, model: OPUS, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const stage = (name, lifecycle, ts) => ({ kind: 'stage', stage: name, lifecycle, ts })
const pair = (day, name, open, close, end = 'close') => [stage(name, 'open', T(day, open)), stage(name, end, T(day, close))]

const fullTrace = (day, { confirmEnd = 'close', commentEnd = 'close' } = {}) => [
  ...pair(day, 'read-ticket', '01:00:00', '01:01:00'), ...pair(day, 'build-inclusion', '01:01:00', '01:02:00'),
  ...pair(day, 'case-list', '01:02:00', '01:03:00'), ...pair(day, 'approve-cases', '01:03:00', '01:04:00'),
  ...pair(day, 'browser-confirm', '01:04:00', '01:10:00', confirmEnd), ...pair(day, 'verdict', '01:10:00', '01:11:00'),
  ...pair(day, 'approve-verdict', '01:11:00', '01:12:00'), ...pair(day, 'comment', '01:12:00', '01:13:00', commentEnd),
  ...pair(day, 'apply', '01:13:00', '01:14:00'),
]
// One main entry inside each agent stage, one between stages (00:59:30 is before read-ticket), a browser subagent.
const MAIN_TIMES = Object.freeze(['00:59:30', '01:00:30', '01:01:30', '01:02:30', '01:10:30', '01:12:30', '01:13:30'])
const fullSession = (day, times = MAIN_TIMES) => ({
  sessionId: `s-${day}`, startedAt: T(day, '00:59:00'), endedAt: T(day, '01:15:00'),
  main: { measured: true, active: times.map((t) => ({ ts: T(day, t), ms: 4000 })), usage: times.map((t, i) => entry(T(day, t), 1000 * (i + 1))) },
  subagents: [{ usage: [entry(T(day, '01:05:00'), 20000)], active: [{ ts: T(day, '01:05:00'), ms: 120000 }] }],
})

// Run A's session log carried api requests (auto-mode A6): one opus/high request before read-ticket ends, one
// medium in verdict; every stage then records the model and effort in force at its end.
const withRequests = (session, day) => ({
  ...session, main: { ...session.main, requests: [{ ts: T(day, '01:00:30'), model: OPUS, effort: 'high' }, { ts: T(day, '01:10:30'), model: OPUS, effort: 'medium' }] },
})

const FULL_FILES = {
  inclusion: { nextAction: 'VERIFY', prs: [{ n: 1 }], target: { env: 'env-1', container: 'build-7' } },
  cases: { cases: [{ id: 'c1' }, { id: 'c2' }], approvedBy: 'owner', revisions: 1 },
  results: { verdict: 'pass', cases: [{ verdict: 'pass' }, { verdict: 'pass' }] },
  apply: { verdict: 'pass', outcome: 'applied', transition: 'Done', plan: [{ kind: 'label' }] },
  receipt: { commentId: '9001' },
}

const verifyRecord = ({ key, runName, day, trace, session, files }) => {
  const { verdict, skipReason } = outcomeOf(files)
  const windows = [{ startedAt: session?.startedAt ?? T(day, '00:59:00'), endedAt: session?.endedAt ?? T(day, '01:15:00') }]
  const run = singleRunUsage({ session, from: windows[0].startedAt, to: windows[0].endedAt })
  return buildDefectRecord({
    key, runName, verdict, harnessVersion: '3.3.0', inclusion: files.inclusion, results: files.results, windows,
    costs: attemptCostsOf({ run, windows }), steps: runStepsOf({ trace, nowMs: Date.parse(T(day, '02:00:00')), run }),
    facts: { ...stageFactsOf({ ...files, trace }), ...traceGaps({ trace, verdict }), ...(skipReason ? { skip_reason: skipReason } : {}) },
    evidence: [], recordedAt: T(day, '03:00:00'), humanMinutes: 2,
  })
}

const RUN_A = verifyRecord({ key: 'BCIN-1', runName: '20261124T0100Z-claude', day: '24', trace: fullTrace('24'), session: withRequests(fullSession('24'), '24'), files: FULL_FILES })
const RUN_B = verifyRecord({
  key: 'BCIN-1', runName: '20261125T0100Z-claude', day: '25', trace: fullTrace('25', { confirmEnd: 'fail', commentEnd: 'skip' }), session: fullSession('25'), files: FULL_FILES,
})
const RUN_C = verifyRecord({
  key: 'BCIN-2', runName: '20261125T0130Z-claude', day: '25', trace: [...pair('25', 'read-ticket', '01:00:00', '01:01:00'), ...pair('25', 'build-inclusion', '01:01:00', '01:02:00')],
  session: { ...fullSession('25', MAIN_TIMES.slice(0, 3)), subagents: [] }, files: { inclusion: { nextAction: 'AWAIT_ENV_UPGRADE', prs: [] } },
})
const RUN_D = verifyRecord({ key: 'BCIN-4', runName: '20261123T0100Z-codex', day: '23', trace: fullTrace('23'), session: null, files: FULL_FILES })

// The priced batch session, written out: one main-thread message of 5000 opus input tokens at the rate table's
// $0.02. The batch builder reads only transcriptFound, usd and the per-model tokens.
const BATCH_TOKENS = Object.freeze({ input: 5000, output: 0, cacheRead: 0, cacheCreation: 0 })
const BATCH_COST = Object.freeze({ transcriptFound: true, usd: 0.02, tokens: BATCH_TOKENS, models: { [OPUS]: { tokens: BATCH_TOKENS, usd: 0.02 } } })

const BATCH = buildBatchRecord({
  sessionId: 's-25', runDirs: ['/m/output/defect-verify/BCIN-1/20261125T0100Z-claude', '/m/output/defect-verify/BCIN-2/20261125T0130Z-claude'],
  firstRunName: '20261125T0100Z-claude', window: { startedAt: T('25', '00:59:00'), endedAt: T('25', '01:15:00') },
  cost: BATCH_COST,
  harnessVersion: '3.3.0', recordedAt: T('25', '03:00:00'), evidence: [], humanMinutes: 3,
})

const PILOT = assessmentRecords({
  session: { sessionId: 's-26', startedAt: T('26', '01:00:00'), endedAt: T('26', '01:30:00'), main: { measured: true, usage: [entry(T('26', '01:00:10'), 4000)] }, subagents: [{ names: ['BCIN-3'], usage: [entry(T('26', '01:10:00'), 8000)] }] },
  entries: [{ key: 'BCIN-3', testable: true }], pilotName: 'pilot-20261126T0100Z', harnessVersion: '3.3.0', recordedAt: T('26', '03:00:00'),
  evidenceOf: () => [], batchEvidence: [],
})

export const RECORDS = Object.freeze({ runA: RUN_A, runB: RUN_B, runC: RUN_C, runD: RUN_D, batch: BATCH, pilot: PILOT.records[0], pilotBatch: PILOT.batch })

const rowOf = (record) => ({ ...taskMetricRow({ record, ref: `defect-verify/${record.run_id}/metrics.json`, hash: null, readAt: '2026-11-27T00:00:00Z' }), corrections: [], verdictOverride: null })

// The Jira settle of BCIN-1 (a verify lane row) and a foreign task-metric row the view must ignore.
const VERIFY_BCIN_1 = {
  id: 'verify:BCIN-1', lane: 'verify', date: '2026-11-25', project: 'BCIN', view: null, job: null, model: null,
  source: { kind: 'test', ref: 't', hash: null, readAt: '2026-11-27T00:00:00Z' }, corrections: [], verdictOverride: null,
  facts: { label: 'pass', labelName: 'ai-verify-pass', labelAt: '2026-11-25T08:00:00.000+0800', labelDateBasis: 'changelog', reopened: false, featureKeys: ['BCIN-100'] },
}

export const defectVerifyRows = Object.freeze([...Object.values(RECORDS).map(rowOf), VERIFY_BCIN_1])
export const taskMetricRowsOnly = Object.freeze(Object.values(RECORDS).map(rowOf))
