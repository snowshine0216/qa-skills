// The synthetic plan round r1 of a qa-test-plan folder with no closed owner-review round (design-backfill.md
// decision 7). Pure. It is fed to qa-test-plan's own buildPlanRoundRecord so the field rules stay in one place:
// agent_verdict is the plan stage (detailed once a detailed window opened or the plan's Status says detailed or
// approved, else skeleton), no owner decision (reference_verdict null), no minutes, no gate clock
// (context.gate_wall_seconds null) and context.synthetic_round 1. The cost is put on later (overlay.mjs).
import { buildPlanRoundRecord } from '../../../../qa-test-plan/scripts/lib/metrics/record.mjs'
import { HARNESS_UNKNOWN } from './overlay.mjs'

const DETAILED_STATUSES = Object.freeze(['detailed', 'approved'])

const opensDetailed = (r) => r?.kind === 'stage' && r.stage === 'detailed' && r.lifecycle === 'open'

/** { traceRecords, planStatus (test-plan.md Status: value or null) } → 'detailed' | 'skeleton'. */
export const planStageOf = ({ traceRecords = [], planStatus = null }) =>
  (traceRecords.some(opensDetailed) || DETAILED_STATUSES.includes(planStatus) ? 'detailed' : 'skeleton')

/** { endedAt (the folder's last stamp end), stage } → a planRounds-shaped round 1. */
export const syntheticRound = ({ endedAt, stage }) => ({
  n: 1, start: null, end: endedAt, gate: { openedAt: endedAt, closedAt: endedAt, status: null }, stage,
  decision: null, reason: null, minutes: null, stageWindows: [],
})

/**
 * { folder, stage, endedAt, facts, evidence, sessions } → the plan_round r1 record. sessions (buildPlanRoundRecord's shape,
 * transcript usage clipped) price a transcript-sourced folder; with none the cost is unavailable until overlaid.
 */
export const syntheticPlanRecord = ({ folder, stage, endedAt, facts = {}, evidence = [], sessions = [] }) => {
  const record = buildPlanRoundRecord({
    folder, round: syntheticRound({ endedAt, stage }), sessions, facts, harnessVersion: HARNESS_UNKNOWN, recordedAt: endedAt, evidence,
  })
  return { ...record, context: { ...record.context, gate_wall_seconds: null, synthetic_round: 1 } }
}
