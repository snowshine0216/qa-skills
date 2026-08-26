import { formatStructuredHalt } from '../../../../qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs'

const analyzeResumeCommand = ({ feature, runId }) => [
  'bash skills/qa-wdio-author/scripts/run.sh',
  feature,
  '--resume',
  `--run-id ${runId}`,
].join(' ')

export function formatAnalyzeHalt({ feature, runId, errors = [] } = {}) {
  return formatStructuredHalt({
    phaseId: 'analyze',
    reason: 'analysis-unconfirmed',
    expectedInput: 'ledger/automation_contract.draft.json',
    expectedOutput: 'validated ledger/automation_contract.json',
    nextAction: analyzeResumeCommand({ feature, runId }),
    failures: errors,
  })
}

export function analyzeHaltMarkdown(structuredHalt) {
  return [
    '# Halt — analyze',
    '',
    '```',
    structuredHalt,
    '```',
    '',
  ].join('\n')
}
