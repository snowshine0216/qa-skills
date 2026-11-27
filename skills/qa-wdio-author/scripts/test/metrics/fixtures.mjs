// Real-shaped inputs for the wdio_author_run record tests: trace records from the run-trace builders the
// stage lifecycle uses (stageLifecycle.mjs), halt reasons from the skill's own halt formatters, task.json /
// run.json / ci_trigger.json shapes from runState.mjs and persistTrigger.mjs, and session usage in the
// clipSessionUsage shape ({ main, active, subagents: [{ task, usage, active }] }).
import { buildGateRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { formatCiJobHalt } from '../../lib/halt/ciJobHalt.mjs'
import { formatPlanHalt } from '../../lib/halt/planHalt.mjs'

export const FEATURE = 'BCIN-7001'
export const RUN_ID = '20261126-0900-ab12'
export const OPUS = 'claude-opus-5-5'
export const SONNET = 'claude-sonnet-5-5'

export const T = (hms) => `2026-11-26T${hms}.000Z`
export const entry = (hms, input, output = 0, model = OPUS) => ({
  ts: T(hms), model, input, output, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0,
})
export const interval = (hms, ms) => ({ ts: T(hms), ms })
export const usd = (entries) => costRow(entries, LLM_RATE_AUTHORITY).usd

const ctx = (stage, hms) => ({ runId: RUN_ID, stage, attempt: 1, timestamp: T(hms) })
export const open = (stage, hms) => buildStageRecord({ ...ctx(stage, hms), lifecycle: 'open' })
export const close = (stage, hms) => buildStageRecord({ ...ctx(stage, hms), lifecycle: 'close' })
export const fail = (stage, hms, error) => buildStageRecord({ ...ctx(stage, hms), lifecycle: 'fail', error })
export const gate = (stage, hms, name, verdict) => buildGateRecord({ ...ctx(stage, hms), gate: name, verdict, violations: [] })
export const pause = (stage, hms) => buildStepRecord({ ...ctx(stage, hms), name: 'spawn_pause', status: 'ok', reason: 'stage paused for a subagent' })
export const io = (stage, hms) => buildIoRecord({ ...ctx(stage, hms), direction: 'out', path: `halt_${stage}.md`, declared: true, present: true })
export const halt = (stage, hms, reason) => buildStepRecord({ ...ctx(stage, hms), name: 'phase_halt', status: 'halted', reason })

export const planHaltText = formatPlanHalt({ feature: FEATURE, runId: RUN_ID, digest: 'sha256:abc' })
export const ciJobHaltText = formatCiJobHalt({ feature: FEATURE, runId: RUN_ID })

export const PLANNER_TASK = 'Write 3. `/runs/x/ledger/automation_contract.draft.json` matching contract schema v2.'
export const IMPLEMENTER_TASK = 'Write `work/author_coverage_receipt.json` at `/runs/x/work/author_coverage_receipt.json`.'

const closed = (stage, from, to) => [open(stage, from), close(stage, to)]

// A: one session; the plan halt is answered inside the same session; the run finalizes.
export const traceA = [
  ...closed('init', '10:00:01', '10:00:02'), ...closed('inputs', '10:00:03', '10:00:05'),
  open('analyze', '10:00:06'), pause('analyze', '10:00:07'), close('analyze', '10:05:00'),
  open('plan', '10:05:01'), gate('plan', '10:05:02', 'plan_approval', 'fail'), halt('plan', '10:05:03', planHaltText),
  io('plan', '10:05:04'), gate('plan', '10:15:03', 'plan_approval', 'pass'), close('plan', '10:15:04'),
  ...closed('bind', '10:15:05', '10:15:06'),
  open('author', '10:15:07'), pause('author', '10:15:08'), close('author', '10:30:00'),
  ...closed('local_run', '10:30:01', '10:35:01'), ...closed('pr', '10:35:02', '10:35:10'),
  ...closed('ci_job', '10:35:11', '10:35:12'), ...closed('ci_run', '10:35:13', '10:55:13'),
  ...closed('finalize', '10:55:14', '10:55:15'),
]
export const mainA = [
  entry('10:00:04', 1000, 100), entry('10:02:00', 4000, 200), entry('10:10:00', 500, 50),
  entry('10:20:00', 3000, 300), entry('10:56:00', 800, 20),
]
export const plannerA = [entry('10:01:00', 6000, 900, SONNET), entry('10:03:00', 2000, 100, SONNET)]
export const implementerA = [entry('10:16:00', 7000, 1200), entry('10:25:00', 1500, 400)]
export const sessionA = {
  sessionId: 'sess-a', runtime: 'claude', startedAt: T('10:00:00'), endedAt: T('11:00:00'),
  usage: {
    main: mainA, active: [interval('10:00:04', 20_000), interval('10:20:00', 30_000)],
    subagents: [
      { task: PLANNER_TASK, usage: plannerA, active: [interval('10:01:00', 40_000)] },
      { task: IMPLEMENTER_TASK, usage: implementerA, active: [interval('10:16:00', 90_000)] },
    ],
  },
}
export const taskA = {
  run_id: RUN_ID, feature: FEATURE, ci_job: 'author-ci-leaf', plan_feedback_round: null,
  pr_url: 'https://github.com/example-org/example-repo/pull/4321',
}
export const runA = { run_id: RUN_ID, feature: FEATURE, started_at: T('10:00:00'), finalized_at: T('10:55:15') }
export const triggerA = { queueUrl: 'https://ci.example.test/queue/item/77/', job: 'author-ci-leaf', buildNumber: 512 }

// B: session 1 halts at plan; session 2 resumes with --approve-plan and halts at ci_job.
export const traceB = [
  ...closed('init', '09:00:01', '09:00:02'), ...closed('inputs', '09:00:03', '09:00:05'),
  open('analyze', '09:00:06'), pause('analyze', '09:00:07'), close('analyze', '09:14:00'),
  open('plan', '09:15:00'), gate('plan', '09:15:01', 'plan_approval', 'fail'), halt('plan', '09:15:02', planHaltText),
  io('plan', '09:15:03'),
  gate('plan', '13:00:05', 'plan_approval', 'pass'), close('plan', '13:00:06'),
  ...closed('bind', '13:00:07', '13:00:08'),
  open('author', '13:00:09'), pause('author', '13:00:10'), close('author', '13:20:00'),
  ...closed('local_run', '13:20:01', '13:30:01'), ...closed('pr', '13:30:02', '13:30:12'),
  open('ci_job', '13:40:00'), halt('ci_job', '13:40:02', ciJobHaltText), io('ci_job', '13:40:03'),
]
export const plannerB = [entry('09:02:00', 5000, 800, SONNET)]
export const implementerB = [entry('13:05:00', 6000, 1000)]
export const mainB1 = [entry('09:01:00', 2000, 100)]
export const mainB2 = [entry('13:00:30', 1000, 50), entry('13:25:00', 900, 30)]
export const sessionsB = [
  {
    sessionId: 'sess-b1', runtime: 'claude', startedAt: T('09:00:00'), endedAt: T('09:20:00'),
    usage: { main: mainB1, active: null, subagents: [{ task: PLANNER_TASK, usage: plannerB, active: null }] },
  },
  {
    sessionId: 'sess-b2', runtime: 'claude', startedAt: T('13:00:00'), endedAt: T('14:00:00'),
    usage: { main: mainB2, active: null, subagents: [{ task: IMPLEMENTER_TASK, usage: implementerB, active: null }] },
  },
]
export const taskB = { run_id: RUN_ID, feature: FEATURE, ci_job: null, plan_feedback_round: 1, pr_url: 'https://github.com/example-org/example-repo/pull/99' }
export const runB = { run_id: RUN_ID, feature: FEATURE, started_at: T('09:00:00'), finalized_at: null }
export const effortB = [{ schema: 'qa-human-effort/v1', at: T('13:00:01'), skill: 'qa-wdio-author', activity: 'plan-unconfirmed', minutes: 7, round: null, note: null }]

// C: one session; local_run goes red (failStage, exit 3).
export const traceC = [
  ...closed('init', '11:00:01', '11:00:02'), ...closed('inputs', '11:00:03', '11:00:05'),
  ...closed('analyze', '11:00:06', '11:10:00'), open('plan', '11:10:01'), gate('plan', '11:10:02', 'plan_approval', 'pass'),
  close('plan', '11:10:03'), ...closed('bind', '11:10:04', '11:10:05'), ...closed('author', '11:10:06', '11:29:00'),
  open('local_run', '11:30:00'), gate('local_run', '11:34:00', 'local_green', 'fail'), fail('local_run', '11:34:01', 'wdio red'),
]
export const mainC = [entry('11:05:00', 3000, 200), entry('11:20:00', 2000, 100)]
export const sessionC = {
  sessionId: 'sess-c', runtime: 'claude', startedAt: T('11:00:00'), endedAt: T('11:35:00'),
  usage: { main: mainC, active: [interval('11:05:00', 10_000)], subagents: [] },
}
export const taskC = { run_id: RUN_ID, feature: FEATURE, ci_job: null, plan_feedback_round: null, pr_url: null }
export const runC = { run_id: RUN_ID, feature: FEATURE, started_at: T('11:00:00'), finalized_at: null }
