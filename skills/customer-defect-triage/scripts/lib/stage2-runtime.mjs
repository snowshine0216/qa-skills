export const STAGE2_DOMAIN_COMMANDS = Object.freeze([
  'consolidate',
  'evaluate-triage',
  'verify-spawn-resume',
  'prepare-real-observation-capture',
  'resume-real-observation-capture',
  'verify-real-spawn-resume',
  'review-real-spawn-resume',
])

const unavailable = (command) => async () => ({
  exitCode: 3,
  stdout: '',
  stderr: `Stage 2 command '${command}' is not implemented\n`,
})

const failure = (error) => ({ exitCode: error.message === 'REAL_E2_USAGE' ? 1 : 3, stdout: '', stderr: `${error.message}\n` })

const realHandler = (kind, runtime) => async (args) => {
  try {
    const [{ parseRealCommand }, lifecycle, verification] = await Promise.all([
      import('./realEvidence/options.mjs'), import('./realEvidence/lifecycle.mjs'), import('./realEvidence/verification.mjs'),
    ])
    const options = parseRealCommand(kind, args)
    const effects = { currentCommit: runtime.currentCommit }
    const result = kind === 'prepare' ? await lifecycle.prepareRealEvidence(options, effects)
      : kind === 'resume' ? await lifecycle.resumeRealEvidence(options, effects)
        : kind === 'verify' ? await verification.verifyRealEvidence(options, effects)
          : await verification.reviewRealEvidence(options, effects)
    return { exitCode: 0, stdout: `${kind}: ${result.runId ?? result.status ?? result.approvedBy}\n`, stderr: '' }
  } catch (error) { return failure(error) }
}

const REAL_COMMANDS = Object.freeze({
  'prepare-real-observation-capture': 'prepare',
  'resume-real-observation-capture': 'resume',
  'verify-real-spawn-resume': 'verify',
  'review-real-spawn-resume': 'review',
})

export const stage2DomainHandlers = (runtime) => Object.fromEntries(STAGE2_DOMAIN_COMMANDS.map((command) => [command,
  REAL_COMMANDS[command] ? realHandler(REAL_COMMANDS[command], runtime) : unavailable(command),
]))
