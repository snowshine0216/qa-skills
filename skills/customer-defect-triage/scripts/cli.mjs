#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { chmod, lstat, mkdir, open, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCommandRegistry, dispatchCommand } from './lib/command-registry.mjs'
import { defaultNow } from './lib/journal/io.mjs'
import { CANONICAL_REPOSITORY_ROOT } from './lib/runtime/canonicalRoot.mjs'

const repositoryRoot = () => fileURLToPath(new URL('../../../', import.meta.url))

const sync = async (path) => {
  const handle = await open(path, 'r')
  await handle.sync()
  await handle.close()
}

const privatePromotionDirectory = async (path, expected) => {
  let before
  try { before = await lstat(path) } catch (error) { if (error?.code !== 'ENOENT') throw error }
  if (before && (!before.isDirectory() || before.isSymbolicLink() || before.nlink < 2 || (before.mode & 0o777) !== 0o700 ||
    (typeof process.getuid === 'function' && before.uid !== process.getuid()))) throw new Error('PROMOTION_SEAL_UNPROTECTED')
  await mkdir(path, { recursive: true, mode: 0o700 })
  await chmod(path, 0o700)
  const current = await lstat(path)
  if (!current.isDirectory() || current.isSymbolicLink() || (await realpath(path)) !== path ||
    JSON.stringify((await readdir(path)).sort()) !== JSON.stringify(expected)) throw new Error('PROMOTION_SEAL_CARDINALITY')
}

const writePromotionJson = async (path, document, expected) => {
  const outputDir = resolve(path, '..')
  await privatePromotionDirectory(outputDir, expected)
  await writeFile(path, `${JSON.stringify(document, null, 2)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o400 })
  await sync(path)
  await sync(outputDir)
  return { path }
}

const captureStagePromotion = async (options) => {
  const { buildStage1PromotionClosure, CANONICAL_PROMOTION_DIR } = await import('./lib/stage-promotion.mjs')
  if (resolve(options['output-dir']) !== CANONICAL_PROMOTION_DIR) throw new Error('PATH_OUTSIDE_ALLOWED_ROOT')
  const closure = await buildStage1PromotionClosure({
    repositoryRoot: repositoryRoot(), gateRoot: options['gate-root'], gateCommit: options['gate-commit'],
    squashCommit: options['squash-commit'], handoffCommit: options['handoff-commit'], bootstrapCommit: options['bootstrap-commit'],
  })
  return writePromotionJson(resolve(options['output-dir'], 'closure.json'), closure, [])
}

const verifyStagePromotion = async (options) => {
  const { CANONICAL_PROMOTION_DIR, validateStage1Promotion } = await import('./lib/stage-promotion.mjs')
  if (resolve(options.output, '..') !== CANONICAL_PROMOTION_DIR) throw new Error('PATH_OUTSIDE_ALLOWED_ROOT')
  const result = await validateStage1Promotion({ repositoryRoot: repositoryRoot(), closureFile: options.closure, currentHead: options['current-head'] })
  return writePromotionJson(options.output, { schemaVersion: 'customer-defect-triage/stage-promotion-verification/v1', status: 'green', ...result }, ['closure.json'])
}

const reviewStagePromotion = async (options) => {
  const [{ CANONICAL_PROMOTION_DIR }, { sealStage1Promotion }] = await Promise.all([
    import('./lib/stage-promotion.mjs'), import('./lib/stage-promotion-seal.mjs'),
  ])
  const sealDir = resolve(options.output, '..')
  if (sealDir !== CANONICAL_PROMOTION_DIR) throw new Error('PATH_OUTSIDE_ALLOWED_ROOT')
  const document = await sealStage1Promotion({ closureFile: options.closure, verificationFile: options.verification,
    sealDir, sealFile: options.output, approvalFile: resolve(sealDir, 'approval.json'), approvedBy: options['approved-by'] }, {
    currentHead: currentHeadCommit,
  })
  return { path: options.output, ...document }
}

const defaultHome = () => CANONICAL_REPOSITORY_ROOT

const currentHeadCommit = () => {
  const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', timeout: 10_000 })
  if (result.error) throw new Error(`git rev-parse HEAD failed: ${result.error.message}`)
  if (result.signal) throw new Error(`git rev-parse HEAD stopped by signal ${result.signal}`)
  if (result.status !== 0) throw new Error(`git rev-parse HEAD failed: ${result.stderr.trim() || `exit ${result.status}`}`)
  const commit = result.stdout.trim()
  if (!/^[0-9a-f]{40}$/i.test(commit)) throw new Error('git rev-parse HEAD returned an invalid commit')
  return commit
}
const currentHeadTree = () => {
  const result = spawnSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: repositoryRoot(), encoding: 'utf8', timeout: 10_000 })
  if (result.status !== 0 || !/^[0-9a-f]{40}$/i.test(result.stdout.trim())) throw new Error('git rev-parse HEAD tree failed')
  return result.stdout.trim()
}

const readTextIfPresent = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

const readJsonIfPresent = async (path) => {
  const content = await readTextIfPresent(path)
  return content == null ? null : JSON.parse(content)
}

const writeSourceRecordLazy = async (...args) => {
  const { writeSourceRecord } = await import('./lib/source-store.mjs')
  return writeSourceRecord(...args)
}

const rebuildSourceLazy = async (...args) => {
  const { rebuildSourceArtifacts } = await import('./lib/source-rebuild.mjs')
  return rebuildSourceArtifacts(...args)
}

const reconcileLazy = async (options, deps) => {
  const { runLiveReconciliation } = await import('./lib/reconcile.mjs')
  return runLiveReconciliation(options, { currentCommit: deps.currentCommit ?? currentHeadCommit })
}

const reviewSourceApprovalsLazy = async (...args) => {
  const { reviewSourceApprovals } = await import('./lib/approval-review.mjs')
  return reviewSourceApprovals(...args)
}

const verifySourceApprovalsLazy = async (options, deps) => {
  const { verifySourceApprovals } = await import('./lib/approval-review.mjs')
  return verifySourceApprovals(options, { currentCommit: deps.currentCommit ?? currentHeadCommit })
}

const verifySourcePolicyContractLazy = async (options, deps) => {
  const { verifySourcePolicyContract } = await import('./lib/source-policy-contract.mjs')
  return verifySourcePolicyContract(options, { currentCommit: deps.currentCommit ?? currentHeadCommit })
}

const writeGateLazy = async (...args) => {
  const { writeGateResult } = await import('./lib/gate-writer.mjs')
  return writeGateResult(...args)
}

const validatePromotionLazy = async (...args) => {
  const { validateStage1Promotion } = await import('./lib/stage-promotion.mjs')
  return validateStage1Promotion(...args)
}

const realEvidenceAdaptersLazy = async (deps) => {
  const { createProductionRealEvidenceAdapters } = await import('./lib/realEvidence/adapters/index.mjs')
  return createProductionRealEvidenceAdapters({ canonicalRoot: deps.canonicalRoot, ...deps.outerDispatchAuthorityOptions,
    ...(deps.attemptVersion ? { attemptVersion: deps.attemptVersion } : {}) })
}

const loadDurableRecordLazy = async (options, deps) => (await realEvidenceAdaptersLazy(deps)).loadDurableRecord(options)
const verifyDispatchAuthorityLazy = async (options, deps) => (await realEvidenceAdaptersLazy(deps)).verifyDispatchAuthority(options)

export const runtimeFor = (deps) => ({
  home: deps.home ?? defaultHome,
  readJson: deps.readJson ?? readJsonIfPresent,
  readText: deps.readText ?? readTextIfPresent,
  writeSourceRecord: deps.writeSourceRecord ?? writeSourceRecordLazy,
  rebuildSource: deps.rebuildSource ?? rebuildSourceLazy,
  reconcile: deps.reconcile ?? ((options) => reconcileLazy(options, deps)),
  reviewSourceApprovals: deps.reviewSourceApprovals ?? reviewSourceApprovalsLazy,
  verifySourceApprovals: deps.verifySourceApprovals ?? ((options) => verifySourceApprovalsLazy(options, deps)),
  verifySourcePolicyContract: deps.verifySourcePolicyContract ?? ((options) => verifySourcePolicyContractLazy(options, deps)),
  captureStagePromotion: deps.captureStagePromotion ?? captureStagePromotion,
  verifyStagePromotion: deps.verifyStagePromotion ?? verifyStagePromotion,
  reviewStagePromotion: deps.reviewStagePromotion ?? reviewStagePromotion,
  validatePromotion: deps.validatePromotion ?? validatePromotionLazy,
  currentCommit: deps.currentCommit ?? currentHeadCommit,
  currentTree: deps.currentTree ?? currentHeadTree,
  entrySeal: deps.entrySeal,
  createReadOnlyJiraAdapter: deps.createReadOnlyJiraAdapter,
  jiraAdapter: deps.jiraAdapter,
  jiraConfig: deps.jiraConfig,
  rosterPolicy: deps.rosterPolicy,
  fetchCompleteIssues: deps.fetchCompleteIssues,
  now: deps.now ?? defaultNow,
  stage2Public: deps.stage2Public,
  writeGate: deps.writeGate ?? writeGateLazy,
  canonicalRoot: deps.canonicalRoot ?? CANONICAL_REPOSITORY_ROOT + '/output/customer-defect-triage',
  publisher: deps.publisher,
  amendmentDescriptor: deps.amendmentDescriptor,
  rateAuthority: deps.rateAuthority,
  loadDurableRecord: deps.loadDurableRecord ?? ((options) => loadDurableRecordLazy(options, { ...deps, attemptVersion: 'v7' })),
  verifyDispatchAuthority: deps.verifyDispatchAuthority ?? ((options) => verifyDispatchAuthorityLazy(options, deps)),
})

export const runCli = (args, deps = {}) =>
  dispatchCommand(args, createCommandRegistry(runtimeFor(deps), deps.commandHandlers))

const writeResult = ({ exitCode, stdout, stderr }) => {
  if (stdout) process.stdout.write(stdout)
  if (stderr) process.stderr.write(stderr)
  process.exitCode = exitCode
}

const executedPath = process.argv[1] ? resolve(process.argv[1]) : ''
const currentPath = fileURLToPath(import.meta.url)
if (executedPath === currentPath) {
  runCli(process.argv.slice(2)).then(writeResult).catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 3
  })
}
