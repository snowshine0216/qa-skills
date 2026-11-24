import { assertApprovePlanAllowed } from './approvePlanGuard.mjs'
import { UsageError } from './parseArgs.mjs'

const FEEDBACK_HALT_USAGE = '--plan-feedback is only accepted on the plan-unconfirmed halt'
// Once author starts, the worktree, branch commits, reuse pre-edit record, PR and CI build
// all follow the approved contract; reopening analyze/plan cannot carry a revision into them.
const AUTHORED_STAGES = Object.freeze(['author', 'local_run', 'pr', 'ci_job', 'ci_run', 'finalize'])

/** Pure: the first stage from author on that has left pending, or null. */
export function firstAuthoredStage(task = {}) {
  return AUTHORED_STAGES.find((stage) => {
    const status = task.stages?.[stage]?.status
    return status != null && status !== 'pending'
  }) ?? null
}

function authoredUsage(stage, status) {
  return `--plan-feedback is refused once author has started (${stage} is ${status}): `
    + 'the worktree, PR and CI build already follow the approved contract. '
    + 'Start a successor run with --supersede-run <run-id> and give the feedback at its plan halt.'
}

function hasPlanFeedback(parsed) {
  return String(parsed?.planFeedback ?? '').trim() !== ''
}

/** Pure: --plan-feedback is usage until a plan halt has offered a digest. */
export function assertPlanFeedbackAllowed(parsed = {}, task = {}) {
  if (parsed.approvePlan && hasPlanFeedback(parsed)) {
    throw new UsageError('--approve-plan and --plan-feedback are mutually exclusive')
  }
  if (!hasPlanFeedback(parsed)) return
  const authored = firstAuthoredStage(task)
  if (authored) throw new UsageError(authoredUsage(authored, task.stages[authored].status))
  const planStatus = task.stages?.plan?.status
  const hasDigest = String(task.plan_digest ?? '').trim() !== ''
  if (planStatus === 'halted' || hasDigest) return
  throw new UsageError(FEEDBACK_HALT_USAGE)
}

export function assertPlanFlags(parsed = {}, task = {}) {
  assertPlanFeedbackAllowed(parsed, task)
  assertApprovePlanAllowed(parsed, task)
}
