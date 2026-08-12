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

export const stage2DomainHandlers = () => Object.fromEntries(
  STAGE2_DOMAIN_COMMANDS.map((command) => [command, unavailable(command)]),
)
