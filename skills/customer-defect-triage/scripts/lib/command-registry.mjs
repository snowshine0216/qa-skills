import { normalizeSourceRecordV2 } from './source-record.mjs'
import { reconcileOptions, optionValue } from './cli-options.mjs'
import { requireGate, stageFromArgs, writeGateOptions } from './gate-command.mjs'
import { rebuildSourceArtifacts } from './source-rebuild.mjs'

export const USAGE = `Usage: customer-defect-triage <command> [options]

Commands:
  ingest --fixture <path> --output-dir <dir>  Normalize and sanitize a Jira fixture
  rebuild-source --from-policy customer-defect-source-v1 --to-policy customer-defect-source-v2 --fixture <path> --output-dir <dir>
  reconcile --keys <CSV> --output-dir <dir>  Compare persisted metadata with live Jira
  review-source-approvals --support-allowlist <path> --support-approval <path> --case-status-decision <path> --approved-by <name> --output-dir <dir>
  verify-source-approvals --support-allowlist <path> --support-approval <path> --case-status-decision <path> --output-dir <dir>
  verify-source-policy-contract --vitest-json <path> --output-dir <dir>
  write-gate --stage <N> --automated <CSV> --eyeball <CSV> --decision green --approved-by <name>
  require-gate --stage <positive-integer>  Validate a completed stage gate
  help                                     Show this help
`

const commandFailure = (error) => ({
  exitCode: error.type === 'USAGE_ERROR' ? 1 : 3,
  stdout: '',
  stderr: `${error.message}\n`,
})

const ingestFixture = async (args, runtime) => {
  const fixturePath = optionValue(args, '--fixture')
  const outputDir = optionValue(args, '--output-dir')
  if (!fixturePath || !outputDir) {
    throw Object.assign(new Error('ingest requires --fixture <path> --output-dir <dir>'), {
      type: 'USAGE_ERROR',
    })
  }
  const source = await runtime.readJson(fixturePath)
  if (!source) throw new Error(`Fixture not found: ${fixturePath}`)
  const records = source.issues.map((item) =>
    normalizeSourceRecordV2({ ...item, catalog: source.catalog, policy: source.policy }))
  const results = await Promise.all(records.map((record) =>
    runtime.writeSourceRecord(outputDir, record)))
  return { count: results.length }
}

const handleIngest = async (args, runtime) => {
  try {
    const result = await ingestFixture(args, runtime)
    const suffix = result.count === 1 ? '' : 's'
    return { exitCode: 0, stdout: `Ingested ${result.count} customer defect${suffix}\n`, stderr: '' }
  } catch (error) {
    return commandFailure(error)
  }
}

const handleRebuildSource = async (args, runtime) => {
  const fixturePath = optionValue(args, '--fixture')
  const outputDir = optionValue(args, '--output-dir')
  const fromPolicy = optionValue(args, '--from-policy')
  const toPolicy = optionValue(args, '--to-policy')
  if (!fixturePath || !outputDir || !fromPolicy || !toPolicy) {
    return commandFailure(Object.assign(new Error('rebuild-source requires --from-policy customer-defect-source-v1 --to-policy customer-defect-source-v2 --fixture <path> --output-dir <dir>'), {
      type: 'USAGE_ERROR',
    }))
  }
  try {
    const fixture = await runtime.readJson(fixturePath)
    if (!fixture) throw new Error(`Fixture not found: ${fixturePath}`)
    if (fromPolicy !== 'customer-defect-source-v1' || toPolicy !== 'customer-defect-source-v2' ||
      fixture.policy?.sourcePolicyVersion !== toPolicy) throw new Error('Rebuild policy versions do not match the v1-to-v2 contract')
    const result = await runtime.rebuildSource({ fixture, outputDir, fromPolicy, toPolicy, commit: runtime.currentCommit() })
    return { exitCode: 0, stdout: `excludedProjectRecordCount: ${result.excludedProjectRecordCount}\nreplayMismatchCount: ${result.replayMismatchCount}\n`, stderr: '' }
  } catch (error) {
    return commandFailure(error)
  }
}

const handleReconcile = async (args, runtime) => {
  try {
    const report = await runtime.reconcile(reconcileOptions(args))
    return {
      exitCode: report.mismatchCount === 0 ? 0 : 3,
      stdout: `mismatchCount: ${report.mismatchCount}\nReview: ${report.reportPath}\n`,
      stderr: '',
    }
  } catch (error) {
    return commandFailure(error)
  }
}

const handleGate = async (args, runtime) => {
  const stage = stageFromArgs(args)
  if (!stage) {
    return { exitCode: 1, stdout: '', stderr: `require-gate requires --stage <positive-integer>\n${USAGE}` }
  }
  try {
    await requireGate(stage, runtime)
    return { exitCode: 0, stdout: `Stage ${stage} gate: green\n`, stderr: '' }
  } catch (error) {
    return commandFailure(error)
  }
}

const handleReviewSourceApprovals = async (args, runtime) => {
  const options = {
    supportAllowlistPath: optionValue(args, '--support-allowlist'),
    supportApprovalPath: optionValue(args, '--support-approval'),
    caseStatusDecisionPath: optionValue(args, '--case-status-decision'),
    approvedBy: optionValue(args, '--approved-by'), outputDir: optionValue(args, '--output-dir'),
  }
  if (Object.values(options).some((value) => !value)) {
    return commandFailure(Object.assign(new Error('review-source-approvals requires all declared approval paths, --approved-by, and --output-dir'), { type: 'USAGE_ERROR' }))
  }
  try {
    const result = await runtime.reviewSourceApprovals(options)
    return { exitCode: result.approved ? 0 : 3, stdout: `${result.approved ? 'APPROVED' : 'NEEDS_CONTEXT'}: ${result.reportPath}\n`, stderr: '' }
  } catch (error) { return commandFailure(error) }
}

const handleVerifySourceApprovals = async (args, runtime) => {
  const options = {
    supportAllowlistPath: optionValue(args, '--support-allowlist'),
    supportApprovalPath: optionValue(args, '--support-approval'),
    caseStatusDecisionPath: optionValue(args, '--case-status-decision'), outputDir: optionValue(args, '--output-dir'),
  }
  if (Object.values(options).some((value) => !value)) {
    return commandFailure(Object.assign(new Error('verify-source-approvals requires all declared approval paths and --output-dir'), { type: 'USAGE_ERROR' }))
  }
  try {
    const result = await runtime.verifySourceApprovals(options)
    return { exitCode: 0, stdout: `A5: ${result.reportPath}\n`, stderr: '' }
  } catch (error) { return commandFailure(error) }
}

const handleVerifySourcePolicyContract = async (args, runtime) => {
  const vitestJsonPath = optionValue(args, '--vitest-json')
  const outputDir = optionValue(args, '--output-dir')
  if (!vitestJsonPath || !outputDir) {
    return commandFailure(Object.assign(new Error('verify-source-policy-contract requires --vitest-json <path> --output-dir <dir>'), { type: 'USAGE_ERROR' }))
  }
  try {
    const result = await runtime.verifySourcePolicyContract({ vitestJsonPath, outputDir })
    return { exitCode: 0, stdout: `A1: ${result.reportPath}\n`, stderr: '' }
  } catch (error) { return commandFailure(error) }
}

const handleWriteGate = async (args, runtime) => {
  try {
    const result = await runtime.writeGate(writeGateOptions(args, runtime.home()))
    return { exitCode: 0, stdout: `Stage ${stageFromArgs(args)} gate written: ${result.path}\n`, stderr: '' }
  } catch (error) {
    return commandFailure(error)
  }
}

export const createCommandRegistry = (runtime, injectedHandlers = {}) => ({
  ingest: (args) => handleIngest(args, runtime),
  'rebuild-source': (args) => handleRebuildSource(args, runtime),
  reconcile: (args) => handleReconcile(args, runtime),
  'review-source-approvals': (args) => handleReviewSourceApprovals(args, runtime),
  'verify-source-approvals': (args) => handleVerifySourceApprovals(args, runtime),
  'verify-source-policy-contract': (args) => handleVerifySourcePolicyContract(args, runtime),
  'write-gate': (args) => handleWriteGate(args, runtime),
  'require-gate': (args) => handleGate(args, runtime),
  ...injectedHandlers,
})

export const dispatchCommand = async (args, registry) => {
  const [command, ...commandArgs] = args
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    return { exitCode: 0, stdout: USAGE, stderr: '' }
  }
  const handler = registry[command]
  if (!handler) return { exitCode: 1, stdout: '', stderr: `Unknown command '${command}'\n${USAGE}` }
  return handler(commandArgs)
}
