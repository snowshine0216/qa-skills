import { runAssignmentReplay } from '../assignment/replay.mjs'
import { runOperatorReview } from '../operator/review.mjs'
import { runOperatorVerify } from '../operator/verify.mjs'
import { failure } from '../stage4/options.mjs'

export const STAGE6_IMPLEMENTED_COMMANDS = Object.freeze([
  'review-operator-directory', 'verify-operator-directory', 'replay-assignment-commands',
])

const wrap = (fn) => (runtime) => async (args) => {
  try {
    const result = await fn(args, runtime)
    return { exitCode: 0, stdout: result?.path ? `${result.path}\n` : '', stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

export const stage6DomainHandlers = (runtime) => ({
  'review-operator-directory': wrap(runOperatorReview)(runtime),
  'verify-operator-directory': wrap(runOperatorVerify)(runtime),
  'replay-assignment-commands': wrap(runAssignmentReplay)(runtime),
})
