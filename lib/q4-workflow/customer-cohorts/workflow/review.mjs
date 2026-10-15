import { reviewExactRevision } from '../../review/workflow.mjs'
import { validateReview } from '../../review/contract.mjs'
import { recoveryFailure } from '../../recovery/failure.mjs'
import { readCustomerCohorts } from './read.mjs'

export async function reviewCustomerCohorts(request, dependencies = {}) {
  try {
    validateReview(request)
    const current = await readCustomerCohorts(request.id, dependencies)
    if (current.exitCode !== 0) return current
    return await reviewExactRevision(request, dependencies)
  } catch (error) { return recoveryFailure(error) }
}
