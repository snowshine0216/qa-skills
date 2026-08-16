import { optionValue } from './cli-options.mjs'

const failure = (error) => ({
  exitCode: error.type === 'USAGE_ERROR' ? 1 : 3,
  stdout: '', stderr: `${error.message}\n`,
})

const requiredOptions = (args, names, command) => {
  const options = Object.fromEntries(names.map((name) => [name, optionValue(args, `--${name}`)]))
  if (Object.values(options).some((value) => !value)) {
    throw Object.assign(new Error(`${command} requires ${names.map((name) => `--${name} <value>`).join(', ')}`), { type: 'USAGE_ERROR' })
  }
  return options
}

export const capturePromotionCommand = async (args, runtime) => {
  try {
    const options = requiredOptions(args, ['stage', 'gate-root', 'gate-commit', 'squash-commit', 'handoff-commit', 'bootstrap-commit', 'output-dir'], 'capture-stage-promotion')
    if (options.stage !== '1') throw Object.assign(new Error('capture-stage-promotion requires --stage 1'), { type: 'USAGE_ERROR' })
    const result = await runtime.captureStagePromotion(options)
    return { exitCode: 0, stdout: `Stage 1 promotion closure: ${result.path}\n`, stderr: '' }
  } catch (error) { return failure(error) }
}

export const verifyPromotionCommand = async (args, runtime) => {
  try {
    const result = await runtime.verifyStagePromotion(requiredOptions(args, ['closure', 'current-head', 'output'], 'verify-stage-promotion'))
    return { exitCode: 0, stdout: `Stage 1 promotion verification: ${result.path}\n`, stderr: '' }
  } catch (error) { return failure(error) }
}

export const reviewPromotionCommand = async (args, runtime) => {
  try {
    const result = await runtime.reviewStagePromotion(requiredOptions(args, ['closure', 'verification', 'approved-by', 'output'], 'review-stage-promotion'))
    return { exitCode: 0, stdout: `Stage 1 promotion seal: ${result.path ?? result.contentHash}\n`, stderr: '' }
  } catch (error) { return failure(error) }
}
