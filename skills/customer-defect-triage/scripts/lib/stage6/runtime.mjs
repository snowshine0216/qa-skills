import { runTriageServe } from '../http/serve.mjs'
import { runOperatorReview } from '../operator/review.mjs'
import { runOperatorVerify } from '../operator/verify.mjs'
import { failure } from '../stage4/options.mjs'

export const STAGE6_IMPLEMENTED_COMMANDS = Object.freeze([
  'review-operator-directory', 'verify-operator-directory', 'serve',
])

const wrap = (fn) => (runtime) => async (args) => {
  try {
    const result = await fn(args, runtime)
    return { exitCode: 0, stdout: result?.path ? `${result.path}\n` : '', stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

const handleServe = (runtime) => async (args) => {
  try {
    return await runTriageServe({ args, runtime })
  } catch (error) {
    return failure(error)
  }
}

export const stage6DomainHandlers = (runtime) => ({
  'review-operator-directory': wrap(runOperatorReview)(runtime),
  'verify-operator-directory': wrap(runOperatorVerify)(runtime),
  serve: handleServe(runtime),
})
