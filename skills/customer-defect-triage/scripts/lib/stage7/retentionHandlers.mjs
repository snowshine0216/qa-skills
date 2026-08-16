import { failure } from '../stage4/options.mjs'
import { runVerifyRetention } from '../retention/verify.mjs'

const wrap = (fn) => (runtime) => async (args) => {
  try {
    const result = await fn(args, runtime)
    return { exitCode: 0, stdout: result?.path ? `${result.path}\n` : '', stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

export const stage7RetentionHandlers = (runtime) => ({
  'verify-retention': wrap(runVerifyRetention)(runtime),
})
