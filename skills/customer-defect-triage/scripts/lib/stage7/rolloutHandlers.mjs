import { join } from 'node:path'
import { optionValue } from '../cli-options.mjs'
import {
  approveCutover, captureRolloutPhase, rehearseRollback, renderRolloutDossier,
  reviewRollback, reviewRolloutPhase, simulateRollout, verifyRealRollout,
} from '../rollout/index.mjs'
import { failure, required } from '../stage4/options.mjs'

const wrap = (fn) => (runtime) => async (args) => {
  try {
    const result = await fn(args, runtime)
    return { exitCode: 0, stdout: result?.path ? `${result.path}\n` : '', stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

const bindings = (runtime) => ({
  currentCommit: () => runtime.currentCommit(),
  currentTree: () => runtime.currentTree(),
})

const handleSimulate = async (args, runtime) => {
  const options = required(args, [
    '--fixture', '--support-approval', '--roster-approval', '--operator-approval', '--output-dir',
  ], 'simulate-rollout requires --fixture <path> --support-approval <path> --roster-approval <path> --operator-approval <path> --output-dir <dir>')
  const document = await simulateRollout({
    fixturePath: options['--fixture'],
    supportApprovalPath: options['--support-approval'],
    rosterApprovalPath: options['--roster-approval'],
    operatorApprovalPath: options['--operator-approval'],
    outputDir: options['--output-dir'],
    commit: runtime.currentCommit(),
    tree: runtime.currentTree(),
  })
  return { path: join(options['--output-dir'], 'result.json'), document }
}

const handleCapture = async (args, runtime) => {
  const options = required(args, [
    '--phase', '--mode', '--exact-commit', '--version-bundle', '--scope', '--window', '--output',
  ], 'capture-real-rollout-phase requires --phase --mode --exact-commit --version-bundle --scope --window --output')
  return captureRolloutPhase({
    phase: options['--phase'],
    mode: options['--mode'],
    exactCommit: options['--exact-commit'],
    versionBundlePath: options['--version-bundle'],
    scopePath: options['--scope'],
    windowPath: options['--window'],
    priorApprovalPath: optionValue(args, '--requires-prior-approval'),
    outputPath: options['--output'],
  }, bindings(runtime))
}

const handleReviewPhase = async (args, runtime) => {
  const options = required(args, ['--phase', '--evidence', '--approved-by', '--output'],
    'review-real-rollout-phase requires --phase --evidence --approved-by --output')
  return reviewRolloutPhase({
    phase: options['--phase'],
    evidencePath: options['--evidence'],
    approvedBy: options['--approved-by'],
    outputPath: options['--output'],
  }, bindings(runtime))
}

const handleRehearse = async (args, runtime) => {
  const options = required(args, ['--exact-commit', '--version-bundle', '--canary-evidence', '--output'],
    'rehearse-real-rollback requires --exact-commit --version-bundle --canary-evidence --output')
  return rehearseRollback({
    exactCommit: options['--exact-commit'],
    versionBundlePath: options['--version-bundle'],
    canaryEvidencePath: options['--canary-evidence'],
    outputPath: options['--output'],
  }, bindings(runtime))
}

const handleReviewRollback = async (args, runtime) => {
  const options = required(args, ['--receipt', '--approved-by', '--output'],
    'review-real-rollback requires --receipt --approved-by --output')
  return reviewRollback({
    receiptPath: options['--receipt'],
    approvedBy: options['--approved-by'],
    outputPath: options['--output'],
  }, bindings(runtime))
}

const handleCutover = async (args, runtime) => {
  const options = required(args, [
    '--exact-commit', '--version-bundle', '--shadow-evidence', '--shadow-approval',
    '--canary-evidence', '--canary-approval', '--rollback-receipt', '--rollback-approval',
    '--approved-by', '--output',
  ], 'approve-real-cutover requires the documented evidence, approval, and --approved-by flags')
  return approveCutover({
    exactCommit: options['--exact-commit'],
    versionBundlePath: options['--version-bundle'],
    shadowEvidencePath: options['--shadow-evidence'],
    shadowApprovalPath: options['--shadow-approval'],
    canaryEvidencePath: options['--canary-evidence'],
    canaryApprovalPath: options['--canary-approval'],
    rollbackReceiptPath: options['--rollback-receipt'],
    rollbackApprovalPath: options['--rollback-approval'],
    approvedBy: options['--approved-by'],
    outputPath: options['--output'],
  }, bindings(runtime))
}

const handleVerify = async (args, runtime) => {
  const options = required(args, ['--expected-commit', '--version-bundle', '--real-root', '--output-dir'],
    'verify-real-rollout requires --expected-commit --version-bundle --real-root --output-dir')
  const document = await verifyRealRollout({
    expectedCommit: options['--expected-commit'],
    versionBundlePath: options['--version-bundle'],
    realRoot: options['--real-root'],
    outputDir: options['--output-dir'],
  }, bindings(runtime))
  return { path: join(options['--output-dir'], 'result.json'), document }
}

const DOSSIER_FLAGS = [
  '--operations', '--delivery', '--completeness', '--retention', '--simulation-regression',
  '--shadow-scope', '--shadow-window', '--real-shadow', '--shadow-approval',
  '--canary-scope', '--canary-window', '--real-canary', '--canary-approval',
  '--rollback-receipt', '--rollback-approval', '--cutover-approval', '--real-verification',
  '--output-dir',
]

const handleDossier = async (args, runtime) => {
  const options = required(args, DOSSIER_FLAGS, 'render-rollout-dossier requires the documented real-rollout paths and --output-dir')
  return renderRolloutDossier({
    operationsPath: options['--operations'],
    deliveryPath: options['--delivery'],
    completenessPath: options['--completeness'],
    retentionPath: options['--retention'],
    simulationPath: options['--simulation-regression'],
    shadowScopePath: options['--shadow-scope'],
    shadowWindowPath: options['--shadow-window'],
    shadowEvidencePath: options['--real-shadow'],
    shadowApprovalPath: options['--shadow-approval'],
    canaryScopePath: options['--canary-scope'],
    canaryWindowPath: options['--canary-window'],
    canaryEvidencePath: options['--real-canary'],
    canaryApprovalPath: options['--canary-approval'],
    rollbackReceiptPath: options['--rollback-receipt'],
    rollbackApprovalPath: options['--rollback-approval'],
    cutoverApprovalPath: options['--cutover-approval'],
    verificationPath: options['--real-verification'],
    outputDir: options['--output-dir'],
    commit: runtime.currentCommit(),
    tree: runtime.currentTree(),
  }, bindings(runtime))
}

export const stage7RolloutHandlers = (runtime) => ({
  'simulate-rollout': wrap(handleSimulate)(runtime),
  'capture-real-rollout-phase': wrap(handleCapture)(runtime),
  'review-real-rollout-phase': wrap(handleReviewPhase)(runtime),
  'rehearse-real-rollback': wrap(handleRehearse)(runtime),
  'review-real-rollback': wrap(handleReviewRollback)(runtime),
  'approve-real-cutover': wrap(handleCutover)(runtime),
  'verify-real-rollout': wrap(handleVerify)(runtime),
  'render-rollout-dossier': wrap(handleDossier)(runtime),
})
