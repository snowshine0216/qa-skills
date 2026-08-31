import { assertApprovePlanAllowed } from './approvePlanGuard.mjs'
import { UsageError } from './parseArgs.mjs'

const FEEDBACK_HALT_USAGE = '--plan-feedback is only accepted on the plan-unconfirmed halt'

function hasPlanFeedback(parsed) {
  return String(parsed?.planFeedback ?? '').trim() !== ''
}

/** Pure: --plan-feedback is usage until a plan halt has offered a digest. */
export function assertPlanFeedbackAllowed(parsed = {}, task = {}) {
  if (parsed.approvePlan && hasPlanFeedback(parsed)) {
    throw new UsageError('--approve-plan and --plan-feedback are mutually exclusive')
  }
  if (!hasPlanFeedback(parsed)) return
  const planStatus = task.stages?.plan?.status
  const hasDigest = String(task.plan_digest ?? '').trim() !== ''
  if (planStatus === 'halted' || hasDigest) return
  throw new UsageError(FEEDBACK_HALT_USAGE)
}

export function assertPlanFlags(parsed = {}, task = {}) {
  assertPlanFeedbackAllowed(parsed, task)
  assertApprovePlanAllowed(parsed, task)
}
