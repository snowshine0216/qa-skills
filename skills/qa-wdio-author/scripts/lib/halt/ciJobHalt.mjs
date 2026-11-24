import { formatStructuredHalt } from '../../../../../lib/qa-plan-contract/structuredHalt.mjs'

const present = (value) => String(value ?? '').trim()

function identityField(identity, key, fallback) {
  return present(identity?.[key]) || fallback
}

/** Pure: resume command for ci-job-unconfirmed. */
export function ciJobResumeCommand({ feature, runId, ciJob } = {}) {
  const token = present(ciJob) ? present(ciJob) : '<name-or-token>'
  return [
    'bash skills/qa-wdio-author/scripts/run.sh',
    feature,
    `--ci-job ${token}`,
    '--resume',
    `--run-id ${runId}`,
  ].join(' ')
}

/** Pure: packed ci-job-unconfirmed. Missing name and checklist-fail share the token. */
export function formatCiJobHalt({ feature, runId, ciJob, errors = [], identity = {} } = {}) {
  const configFile = identityField(identity, 'configFile', 'contract ConfigFile')
  const storedBranch = identityField(identity, 'storedBranch', 'stored base')
  return formatStructuredHalt({
    phaseId: 'ci_job',
    reason: 'ci-job-unconfirmed',
    expectedInput: '--ci-job <name-or-token>',
    expectedOutput: `matching leaf Jenkins job (scriptPath, ConfigFile ${configFile}, stored Branch ${storedBranch}, empty tcList)`,
    nextAction: ciJobResumeCommand({ feature, runId, ciJob }),
    failures: errors,
  })
}

/** Pure: halt_ci_job.md body — structured halt + copy-a-leaf checklist. */
export function ciJobHaltMarkdown(structuredHalt, identity = {}) {
  const configFile = identityField(identity, 'configFile', 'contract ConfigFile')
  const storedBranch = identityField(identity, 'storedBranch', 'stored base')
  const triggerHead = identityField(identity, 'triggerHead', 'trigger head')
  return [
    '# Halt — ci_job',
    '',
    '```',
    structuredHalt,
    '```',
    '',
    '## Copy a leaf job',
    '',
    'Copy a **leaf** `LibraryWeb_*` job (Pipeline WorkflowJob), not a MultiJob or folder.',
    `Set stored ConfigFile to \`${configFile}\`, stored Branch to \`${storedBranch}\`, and stored tcList empty.`,
    `The **trigger** Branch is the contract head \`${triggerHead}\` (not the stored Branch).`,
    'Stored TestURL / Password are not compared.',
    '',
    '## Stored Tester',
    '',
    'Jenkins logs in as the job\'s stored Tester.',
    'A tracked shared Jenkinsfile resets the stored Tester to its own default every run.',
    'When the stored Tester is not the automation user, the spec must pin its users in a',
    'committed constants module under `tests/wdio/constants/` (its credentials helper reads that module,',
    'not `browsers.params.credentials`). Otherwise pick or configure a job whose stored Tester is the',
    'automation user.',
    '',
  ].join('\n')
}
