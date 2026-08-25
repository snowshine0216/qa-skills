import { formatStructuredHalt } from '../../../../qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs'

const present = (value) => String(value ?? '').trim()
const placeholder = (value, flag, token) => (present(value) ? `${flag} ${present(value)}` : `${flag} ${token}`)

const qaPlanToken = (qaPlan, qaPlanHint) => present(qaPlan) || present(qaPlanHint)

const expectedInput = (requireIneligibleUser) => {
  const fields = ['--qa-plan <path to qa_plan_final.md>', '--automation-user <name>']
  if (requireIneligibleUser) fields.push('--ineligible-user <name>')
  return fields.join(' and ')
}

/** Pure: resume command that names every still-missing flag plus --resume --run-id. */
export function resumeCommand({
  feature,
  runId,
  qaPlan,
  automationUser,
  ineligibleUser,
  requireIneligibleUser = false,
  qaPlanHint = '',
} = {}) {
  const parts = [
    'bash skills/qa-wdio-author/scripts/run.sh',
    feature,
    placeholder(qaPlanToken(qaPlan, qaPlanHint), '--qa-plan', '<qa_plan_final.md>'),
    placeholder(automationUser, '--automation-user', '<name>'),
  ]
  if (requireIneligibleUser) parts.push(placeholder(ineligibleUser, '--ineligible-user', '<name>'))
  parts.push('--resume', `--run-id ${runId}`)
  return parts.join(' ')
}

/** Pure: packed inputs-unconfirmed block. Wraps QPO formatStructuredHalt. */
export function formatInputsHalt({
  feature,
  runId,
  missing = [],
  qaPlan,
  automationUser,
  ineligibleUser,
  requireIneligibleUser = false,
  qaPlanHint = '',
} = {}) {
  return formatStructuredHalt({
    phaseId: 'inputs',
    reason: 'inputs-unconfirmed',
    expectedInput: expectedInput(requireIneligibleUser),
    expectedOutput: 'confirmed inputs persisted in task.json',
    nextAction: resumeCommand({
      feature, runId, qaPlan, automationUser, ineligibleUser, requireIneligibleUser, qaPlanHint,
    }),
    failures: missing,
  })
}


