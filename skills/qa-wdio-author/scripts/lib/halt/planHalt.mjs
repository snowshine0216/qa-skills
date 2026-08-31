import { formatStructuredHalt } from '../../../../qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs'

const present = (value) => String(value ?? '').trim()

const planResumeCommand = ({ feature, runId }) => [
  'bash skills/qa-wdio-author/scripts/run.sh',
  feature,
  '[--approve-plan | --plan-feedback FEEDBACK_FILE]',
  '--resume',
  `--run-id ${runId}`,
].join(' ')

const withPlanDigest = (halt, digest) => {
  const lines = halt.split('\n')
  const index = lines.findIndex((line) => line.startsWith('NEXT_ACTION:'))
  const digestLine = `PLAN_DIGEST: ${digest}`
  if (index === -1) return [...lines, digestLine].join('\n')
  return [...lines.slice(0, index), digestLine, ...lines.slice(index)].join('\n')
}

/** Pure: plan-unconfirmed. Digest optional so the Stage 2 stub still compiles. */
export function formatPlanHalt({ feature, runId, digest, failures } = {}) {
  const hasDigest = present(digest)
  const halt = formatStructuredHalt({
    phaseId: 'plan',
    reason: 'plan-unconfirmed',
    expectedInput: hasDigest ? 'ledger/automation_contract.json' : '--approve-plan',
    expectedOutput: hasDigest
      ? '--approve-plan whose digest matches PLAN_DIGEST'
      : 'approved automation_plan.md (Stage 3)',
    nextAction: planResumeCommand({ feature, runId }),
    failures,
  })
  return hasDigest ? withPlanDigest(halt, present(digest)) : halt
}

/** Pure: halt_plan.md body — structured halt + inlined automation_plan.md. */
export function planHaltMarkdown({ structuredHalt, planMarkdown } = {}) {
  return [
    '# Halt — plan',
    '',
    '```',
    structuredHalt,
    '```',
    '',
    '---',
    '',
    planMarkdown,
  ].join('\n')
}
