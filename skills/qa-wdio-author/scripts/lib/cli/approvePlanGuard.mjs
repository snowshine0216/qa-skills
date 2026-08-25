import { UsageError } from './parseArgs.mjs'

/** Pure: --approve-plan is usage until a plan halt has offered a digest. */
export function assertApprovePlanAllowed(parsed = {}, task = {}) {
  if (!parsed.approvePlan) return
  const planStatus = task.stages?.plan?.status
  const hasDigest = String(task.plan_digest ?? '').trim() !== ''
  if (planStatus === 'halted' || hasDigest) return
  throw new UsageError('--approve-plan is only accepted on the plan-unconfirmed halt')
}
