export { USAGE } from './cli-usage.mjs'
import { USAGE } from './cli-usage.mjs'

const commandFailure = (error) => ({ exitCode: error.type === 'USAGE_ERROR' ? 1 : 3, stdout: '', stderr: `${error.message}\n` })

const loadCliOptions = () => import('./cli-options.mjs')

const ingestFixture = async (args, runtime) => {
  const [{ normalizeSourceRecordV2 }, { optionValue }] = await Promise.all([import('./source-record.mjs'), loadCliOptions()])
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
  const { optionValue } = await loadCliOptions()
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
    const { reconcileOptions } = await loadCliOptions()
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
  const [{ requireGate, stageFromArgs }, { optionValue }] = await Promise.all([import('./gate-command.mjs'), loadCliOptions()])
  const stage = stageFromArgs(args)
  if (!stage) {
    return { exitCode: 1, stdout: '', stderr: `require-gate requires --stage <positive-integer>\n${USAGE}` }
  }
  try {
    await requireGate(stage, runtime, optionValue(args, '--promotion-seal'))
    return { exitCode: 0, stdout: `Stage ${stage} gate: green\n`, stderr: '' }
  } catch (error) {
    return commandFailure(error)
  }
}

const handleReviewSourceApprovals = async (args, runtime) => {
  const { optionValue } = await loadCliOptions()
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
  const { optionValue } = await loadCliOptions()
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
  const { optionValue } = await loadCliOptions()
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
    const { stageFromArgs, writeGateOptions } = await import('./gate-command.mjs')
    const result = await runtime.writeGate(writeGateOptions(args, runtime.home()))
    return { exitCode: 0, stdout: `Stage ${stageFromArgs(args)} gate written: ${result.path}\n`, stderr: '' }
  } catch (error) {
    return commandFailure(error)
  }
}

const TRUST_COMMANDS = new Set(['write-gate', 'require-gate', 'capture-stage-promotion', 'verify-stage-promotion', 'review-stage-promotion'])
const STAGE2_COMMANDS = Object.freeze([
  'consolidate', 'evaluate-triage', 'verify-spawn-resume', 'prepare-real-observation-capture',
  'resume-real-observation-capture', 'verify-real-spawn-resume', 'review-real-spawn-resume', 'render-triage-review',
])
const STAGE3_COMMANDS = Object.freeze(['replay-lifecycle', 'render-lifecycle-review'])
const STAGE4_COMMANDS = Object.freeze([
  'research-owner-history', 'review-owner-roster', 'adjudicate-owner-ground-truth', 'freeze-owner-evaluation',
  'verify-real-owner-evaluation', 'verify-real-ranking-decisions', 'evaluate-proposals',
  'reconcile-proposal-metrics', 'verify-proposal-budgets', 'review-owner-ground-truth', 'render-proposal-evaluation',
])
const STAGE5_COMMANDS = Object.freeze(['replay-closures', 'sync-knowledge'])
const unprotectedHandlers = (handlers) => Object.fromEntries(Object.entries(handlers)
  .filter(([command]) => !TRUST_COMMANDS.has(command)))
const domainHandler = (loader, label) => (command, runtime) => async (args) => {
  const handler = unprotectedHandlers((await loader())(runtime))[command]
  if (!handler) return { exitCode: 3, stdout: '', stderr: `${label} command '${command}' is not implemented\n` }
  return handler(args)
}
const stage2Handler = domainHandler(async () => (await import('./stage2/runtime.mjs')).stage2DomainHandlers, 'Stage 2')
const stage3Handler = domainHandler(async () => (await import('./stage3/runtime.mjs')).stage3DomainHandlers, 'Stage 3')
const stage4Handler = domainHandler(async () => (await import('./stage4/runtime.mjs')).stage4DomainHandlers, 'Stage 4')
const stage5Handler = domainHandler(async () => (await import('./stage5/runtime.mjs')).stage5DomainHandlers, 'Stage 5')

const handlePromotion = async (handlerName, args, runtime) =>
  (await import('./stage-promotion-command.mjs'))[handlerName](args, runtime)

export const createCommandRegistry = (runtime, injectedHandlers = {}) => ({
  ingest: (args) => handleIngest(args, runtime),
  'rebuild-source': (args) => handleRebuildSource(args, runtime),
  reconcile: (args) => handleReconcile(args, runtime),
  'review-source-approvals': (args) => handleReviewSourceApprovals(args, runtime),
  'verify-source-approvals': (args) => handleVerifySourceApprovals(args, runtime),
  'verify-source-policy-contract': (args) => handleVerifySourcePolicyContract(args, runtime),
  'write-gate': (args) => handleWriteGate(args, runtime),
  'require-gate': (args) => handleGate(args, runtime),
  'capture-stage-promotion': (args) => handlePromotion('capturePromotionCommand', args, runtime),
  'verify-stage-promotion': (args) => handlePromotion('verifyPromotionCommand', args, runtime),
  'review-stage-promotion': (args) => handlePromotion('reviewPromotionCommand', args, runtime),
  ...Object.fromEntries(STAGE2_COMMANDS.map((command) => [command, stage2Handler(command, runtime)])),
  ...Object.fromEntries(STAGE3_COMMANDS.map((command) => [command, stage3Handler(command, runtime)])),
  ...Object.fromEntries(STAGE4_COMMANDS.map((command) => [command, stage4Handler(command, runtime)])),
  ...Object.fromEntries(STAGE5_COMMANDS.map((command) => [command, stage5Handler(command, runtime)])),
  ...unprotectedHandlers(injectedHandlers),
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
