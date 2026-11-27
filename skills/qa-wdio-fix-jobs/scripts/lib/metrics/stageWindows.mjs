// The trace stages of one wdio_fix_run round (SPEC-fixjobs-metrics) — PURE.
// trace.jsonl stage records (stamp.sh qa_wdio_fix_trace) → stepsFromTrace windows → the windows inside the
// round, in ms, the shape lib/task-metrics ownCost.mjs stepsOf takes ({ name, start, end, group, status }).
// A verb stage (validate, scan, pr-body, record-pr ...) is clipped to the round, so one spanning an approval
// counts in both rounds, each for its own part. The `plan-review` gate (halt → approval) belongs wholly to
// the round it opened in: it ends at its close, else at the next approval (status ok), else stays open until
// recordedAt, and never runs past that round's end (the approval it waited for).
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { inRound } from './rounds.mjs'

export const PLAN_REVIEW = 'plan-review'

const ms = (iso) => Date.parse(iso)
const endOf = (round, recordedAt) => (round.end === null ? ms(recordedAt) : ms(round.end))
const nextApproval = (approvals, openedAt) => approvals.find((a) => ms(a.approvedAt) > ms(openedAt)) ?? null

const gateWindow = (round, approvals, recordedAt) => (w) => {
  const approval = w.closedAt === null ? nextApproval(approvals, w.openedAt) : null
  const closedAt = w.closedAt ?? approval?.approvedAt ?? recordedAt
  const status = w.closedAt === null && approval === null ? 'open' : w.status === 'open' ? 'ok' : w.status
  return { name: w.name, start: ms(w.openedAt), end: Math.min(ms(closedAt), endOf(round, recordedAt)), group: 'gate', status }
}

const overlaps = (round) => (w) => (round.end === null || ms(w.openedAt) <= ms(round.end))
  && (w.closedAt === null || round.start === null || ms(w.closedAt) > ms(round.start))

const stageWindow = (round, recordedAt) => (w) => ({
  name: w.name,
  start: round.start !== null && ms(w.openedAt) < ms(round.start) ? ms(round.start) : ms(w.openedAt),
  end: Math.min(w.closedAt === null ? ms(recordedAt) : ms(w.closedAt), endOf(round, recordedAt)),
  group: 'agent',
  status: w.status,
})

/** traceRecords, round, approvals (approvalsOf), recordedAt → the round's stage windows in time order. */
export const roundStageWindows = ({ traceRecords, round, approvals, recordedAt }) => {
  const windows = stepsFromTrace(Array.isArray(traceRecords) ? traceRecords : [])
  const gates = windows.filter((w) => w.name === PLAN_REVIEW && inRound(round, w.openedAt)).map(gateWindow(round, approvals, recordedAt))
  const stages = windows.filter((w) => w.name !== PLAN_REVIEW).filter(overlaps(round)).map(stageWindow(round, recordedAt))
  return [...gates, ...stages].sort((a, b) => a.start - b.start)
}

/** → seconds in closed plan-review gates (an open one counts 0), or null when the round has no gate. */
export const gateSecondsIn = (windows) => {
  const gates = windows.filter((w) => w.group === 'gate')
  if (gates.length === 0) return null
  return Math.round(gates.filter((w) => w.status !== 'open').reduce((sum, w) => sum + Math.max(0, w.end - w.start), 0) / 1000)
}

/** → true when the round's last verb stage failed. */
export const lastStageFailed = (windows) => windows.filter((w) => w.group !== 'gate').at(-1)?.status === 'failed'
