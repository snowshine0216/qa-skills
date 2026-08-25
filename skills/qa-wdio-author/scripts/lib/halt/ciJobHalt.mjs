import { formatStructuredHalt } from '../../../../qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs'
import { WDIO_BRANCH } from '../plan/authoringTargets.mjs'
import { CONFIG_FILE, STORED_BRANCH } from '../ci/ciConstants.mjs'

const present = (value) => String(value ?? '').trim()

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
export function formatCiJobHalt({ feature, runId, ciJob, errors = [] } = {}) {
  return formatStructuredHalt({
    phaseId: 'ci_job',
    reason: 'ci-job-unconfirmed',
    expectedInput: '--ci-job <name-or-token>',
    expectedOutput: 'matching leaf Jenkins job (scriptPath, ConfigFile, stored Branch m2021, empty tcList)',
    nextAction: ciJobResumeCommand({ feature, runId, ciJob }),
    failures: errors,
  })
}

/** Pure: halt_ci_job.md body — structured halt + copy-a-leaf checklist. */
export function ciJobHaltMarkdown(structuredHalt) {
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
    `Set stored ConfigFile to \`${CONFIG_FILE}\`, stored Branch to \`${STORED_BRANCH}\`, and stored tcList empty.`,
    `The **trigger** Branch is the WDIO branch \`${WDIO_BRANCH}\` (not the stored Branch).`,
    'Stored Tester / TestURL / Password are not compared.',
    '',
  ].join('\n')
}
