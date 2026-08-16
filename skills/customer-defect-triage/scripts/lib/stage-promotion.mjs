import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { canonicalJson } from './canonical-json.mjs'
import { createGitEvidence } from './git-evidence.mjs'
import { sha256 } from './sha256.mjs'
import { validateStage1Evidence } from './stage1-evidence.mjs'

export const STAGE1_PROMOTION = Object.freeze({
  gateRoot: '/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1',
  gateCommit: 'f50a8cc1fa902eff083e6cc6723b79bc869414d3',
  squashCommit: '031023039a9c321b83117abe76f615861ca794cd',
  handoffCommit: '6788cb5f50264d980506e67d6400ed8d5adbbcbe',
  docsCommit: 'f17959ce583fc9d03aa33228ed6fc9628dc96e51',
})
export const CANONICAL_PROMOTION_DIR = join(STAGE1_PROMOTION.gateRoot, 'promotion')
const CLOSURE_SCHEMA = 'customer-defect-triage/stage-promotion-closure/v1'
const SEAL_SCHEMA = 'customer-defect-triage/stage-promotion-seal/v1'
const APPROVAL_SCHEMA = 'customer-defect-triage/stage-promotion-approval/v1'
const ALLOWED_CLOSEOUT = new Set([
  'docs/handoffs/2026-08-10-customer-defect-triage.md',
  'docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md',
  'docs/superpowers/specs/2026-08-09-customer-defect-triage-page-design.md',
])
const BOOTSTRAP_PATHS = new Set([
  'skills/customer-defect-triage/scripts/cli.mjs', 'skills/customer-defect-triage/scripts/lib/canonical-json.mjs',
  'skills/customer-defect-triage/scripts/lib/command-registry.mjs', 'skills/customer-defect-triage/scripts/lib/gate-command.mjs',
  'skills/customer-defect-triage/scripts/lib/git-evidence.mjs', 'skills/customer-defect-triage/scripts/lib/sha256.mjs',
  'skills/customer-defect-triage/scripts/lib/stage-promotion-command.mjs', 'skills/customer-defect-triage/scripts/lib/stage-promotion-seal.mjs',
  'skills/customer-defect-triage/scripts/lib/stage-promotion.mjs', 'skills/customer-defect-triage/scripts/lib/stage2-runtime.mjs',
  'skills/customer-defect-triage/scripts/test/gate-command.test.mjs', 'skills/customer-defect-triage/scripts/test/stage-promotion-seal.test.mjs',
  'skills/customer-defect-triage/scripts/test/stage-promotion.test.mjs',
])
const TRUST_CORE_PATHS = new Set([
  'lib/output.mjs', 'skills/customer-defect-triage/scripts/cli.mjs',
  'skills/customer-defect-triage/scripts/lib/canonical-json.mjs', 'skills/customer-defect-triage/scripts/lib/cli-options.mjs',
  'skills/customer-defect-triage/scripts/lib/command-registry.mjs', 'skills/customer-defect-triage/scripts/lib/gate-contracts.mjs',
  'skills/customer-defect-triage/scripts/lib/gate-command.mjs', 'skills/customer-defect-triage/scripts/lib/gate.mjs',
  'skills/customer-defect-triage/scripts/lib/git-evidence.mjs', 'skills/customer-defect-triage/scripts/lib/live-source-approval.mjs',
  'skills/customer-defect-triage/scripts/lib/sha256.mjs', 'skills/customer-defect-triage/scripts/lib/source-approvals.mjs',
  'skills/customer-defect-triage/scripts/lib/source-policy.mjs', 'skills/customer-defect-triage/scripts/lib/source-scope.mjs',
  'skills/customer-defect-triage/scripts/lib/stage1-evidence.mjs', 'skills/customer-defect-triage/scripts/lib/stage1-vitest-contract.mjs',
  'skills/customer-defect-triage/scripts/lib/stage-promotion-command.mjs', 'skills/customer-defect-triage/scripts/lib/stage-promotion-seal.mjs',
  'skills/customer-defect-triage/scripts/lib/stage-promotion.mjs',
  'skills/customer-defect-triage/scripts/lib/support-only.mjs',
])
const fail = (code) => { throw new Error(code) }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const sorted = (items) => [...items].sort()
const hashText = (text, deps) => deps.sha256(text)
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const file = async (path) => readFile(path, 'utf8')
const gateFile = (contract = STAGE1_PROMOTION) => join(contract.gateRoot, 'gate-result.json')
const safeRelative = (root, path) => !relative(resolve(root), resolve(path)).startsWith('..')
const regular = (entry) => entry?.type === 'blob' && /^100(?:644|755)$/.test(entry.mode)
const entry = (oid, mode) => Object.freeze({ oid, mode })

const assertInput = (input, contract = STAGE1_PROMOTION) => {
  for (const key of ['gateRoot', 'gateCommit', 'squashCommit', 'handoffCommit']) {
    if (resolve(input.gateRoot) !== resolve(contract.gateRoot) || input[key] !== contract[key]) fail('UNBOUND_STAGE_GATE')
  }
}

const safePath = async (root, path) => {
  if (!safeRelative(root, path)) fail('PATH_OUTSIDE_ALLOWED_ROOT')
  const rootReal = await realpath(root)
  const targetReal = await realpath(path)
  if (!safeRelative(rootReal, targetReal)) fail('SYMLINKED_BOUND_PATH')
  for (let current = resolve(path); ; current = resolve(current, '..')) {
    if ((await lstat(current)).isSymbolicLink()) fail('SYMLINKED_BOUND_PATH')
    if (current === resolve(root)) return
  }
}

const artifactHashes = async (artifacts, contract) => Object.fromEntries(await Promise.all(Object.keys(artifacts).sort().map(async (path) => {
  const full = join(contract.gateRoot, path)
  await safePath(contract.gateRoot, full)
  return [path, sha256(await file(full))]
})))

const closeout = async (deps, contract) => {
  const commits = await deps.closeoutCommits(contract.squashCommit, contract.docsCommit)
  if (!same(commits, [contract.handoffCommit, contract.docsCommit])) fail('INVALID_CLOSEOUT_CHAIN')
  const results = []
  let parent = contract.squashCommit
  for (const commit of commits) {
    if (await deps.commitParent(commit) !== parent) fail('INVALID_CLOSEOUT_CHAIN')
    const paths = sorted(await deps.changedPaths(commit))
    if (!paths.length || !paths.every((path) => ALLOWED_CLOSEOUT.has(path))) fail('UNEXPECTED_CLOSEOUT_PATH')
    const blobs = Object.fromEntries(await Promise.all(paths.map(async (path) => {
      const value = await deps.entryAtCommit(commit, path)
      if (!regular(value)) fail('INVALID_CLOSEOUT_CHAIN')
      return [path, entry(value.oid, value.mode)]
    })))
    results.push(Object.freeze({ commit, parent: await deps.commitParent(commit), changedPaths: paths, blobs }))
    parent = commit
  }
  return results
}

const boundBootstrap = async (bootstrapCommit, deps, contract) => {
  if (await deps.commitParent(bootstrapCommit) !== contract.docsCommit) fail('BOOTSTRAP_HEAD_MISMATCH')
  const paths = sorted(await deps.changedPaths(bootstrapCommit))
  if (!paths.length || !same(paths, sorted(BOOTSTRAP_PATHS))) fail('BOOTSTRAP_HEAD_MISMATCH')
  return Object.fromEntries(await Promise.all(sorted(TRUST_CORE_PATHS).map(async (path) => {
    const value = await deps.entryAtCommit(bootstrapCommit, path)
    if (!regular(value)) fail('BOOTSTRAP_HEAD_MISMATCH')
    return [path, entry(value.oid, value.mode)]
  })))
}

const defaults = (repositoryRoot) => ({ ...createGitEvidence(repositoryRoot), readJson: json, readText: file, sha256, canonicalJson,
  validateEvidence: validateStage1Evidence, worktreeStatus: () => createGitEvidence(repositoryRoot).worktreeStatus() })

export async function buildStage1PromotionClosure(input, overrides = {}) {
  const deps = { ...defaults(input.repositoryRoot), ...overrides }
  const contract = deps.testStage1Contract ?? STAGE1_PROMOTION
  assertInput(input, contract)
  if (await deps.currentHead() !== input.bootstrapCommit) fail('BOOTSTRAP_HEAD_MISMATCH')
  const gate = await deps.readJson(gateFile(contract))
  let closure
  try { closure = await deps.validateEvidence(contract.gateRoot, contract.gateCommit) } catch { fail('STAGE_GATE_CLOSURE_MISMATCH') }
  if (gate.commit !== contract.gateCommit || !same(gate.artifactHashes, closure.artifactHashes) || !same(gate.evidenceBindings, closure.bindings)) fail('STAGE_GATE_CLOSURE_MISMATCH')
  if (!same(await artifactHashes(gate.artifactHashes, contract), gate.artifactHashes)) fail('STAGE_GATE_CLOSURE_MISMATCH')
  let gateTree
  let squashTree
  try {
    gateTree = await deps.commitTree(contract.gateCommit)
    squashTree = await deps.commitTree(contract.squashCommit)
  } catch { fail('UNBOUND_STAGE_GATE') }
  if (gateTree !== squashTree) fail('PROMOTED_TREE_MISMATCH')
  const bootstrapTree = await deps.commitTree(input.bootstrapCommit)
  return Object.freeze({ schemaVersion: CLOSURE_SCHEMA, gateRoot: contract.gateRoot, gateCommit: contract.gateCommit,
    gateTree, squashCommit: contract.squashCommit, squashTree, closeoutChain: await closeout(deps, contract),
    bootstrapCommit: input.bootstrapCommit, bootstrapTree, artifactHashes: gate.artifactHashes, evidenceBindings: closure.bindings,
    gateDocumentSha256: hashText(await deps.readText(gateFile(contract)), deps), boundRepositoryBlobs: await boundBootstrap(input.bootstrapCommit, deps, contract) })
}

const checkClosure = async (closure, currentHead, deps, contract) => {
  if (closure?.schemaVersion !== CLOSURE_SCHEMA || closure.gateRoot !== contract.gateRoot || closure.gateCommit !== contract.gateCommit ||
    closure.squashCommit !== contract.squashCommit || !closure.bootstrapCommit) fail('UNBOUND_STAGE_GATE')
  let canonical
  try { canonical = await deps.validateEvidence(contract.gateRoot, contract.gateCommit) } catch { fail('STAGE_GATE_CLOSURE_MISMATCH') }
  const gate = await deps.readJson(gateFile(contract))
  if (!same(closure.artifactHashes, canonical.artifactHashes) || !same(closure.evidenceBindings, canonical.bindings) || !same(gate.artifactHashes, canonical.artifactHashes) || !same(gate.evidenceBindings, canonical.bindings) || hashText(await deps.readText(gateFile(contract)), deps) !== closure.gateDocumentSha256) fail('STAGE_GATE_CLOSURE_MISMATCH')
  if (await deps.commitTree(closure.gateCommit) !== closure.gateTree) fail('UNBOUND_STAGE_GATE')
  if (await deps.commitTree(closure.squashCommit) !== closure.squashTree || closure.gateTree !== closure.squashTree) fail('PROMOTED_TREE_MISMATCH')
  if (await deps.commitTree(closure.bootstrapCommit) !== closure.bootstrapTree) fail('BOOTSTRAP_HEAD_MISMATCH')
  const expectedCloseout = await closeout(deps, contract)
  if (!same(closure.closeoutChain, expectedCloseout)) fail('INVALID_CLOSEOUT_CHAIN')
  const expectedBlobs = await boundBootstrap(closure.bootstrapCommit, deps, contract)
  if (!same(closure.boundRepositoryBlobs, expectedBlobs)) fail('BOUND_BLOB_MISMATCH')
  if (!await deps.isFirstParentAncestor(closure.bootstrapCommit, currentHead)) fail('SEALED_BOOTSTRAP_NOT_FIRST_PARENT_ANCESTOR')
  for (const [path, expected] of Object.entries(closure.boundRepositoryBlobs)) {
    const actual = await deps.entryAtCommit(currentHead, path)
    if (!regular(actual) || !same(entry(actual.oid, actual.mode), expected)) fail('BOUND_BLOB_MISMATCH')
  }
  if (await deps.worktreeStatus()) fail('DIRTY_BOUND_PATH')
}

const protectedArtifact = async (path, deps) => {
  const stats = await (deps.lstat ?? lstat)(path)
  if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1 || (stats.mode & 0o777) !== 0o400 ||
    (typeof process.getuid === 'function' && stats.uid !== process.getuid())) fail('PROMOTION_SEAL_UNPROTECTED')
}

const expectedSealText = (closureText, closure, verificationText, approvalText, approval, deps) => `${JSON.stringify({
  schemaVersion: SEAL_SCHEMA,
  closureSha256: hashText(closureText, deps),
  verificationSha256: hashText(verificationText, deps),
  approvalSha256: hashText(approvalText, deps),
  approvedBy: approval.approvedBy,
  bootstrapCommit: closure.bootstrapCommit,
  bootstrapTree: closure.bootstrapTree,
}, null, 2)}\n`

const checkSeal = async (input, closureText, closure, deps) => {
  const sealDir = input.sealDir
  const contract = deps.testPromotionContract ?? { root: STAGE1_PROMOTION.gateRoot, directory: CANONICAL_PROMOTION_DIR }
  if (resolve(sealDir) !== resolve(contract.directory)) fail('PATH_OUTSIDE_ALLOWED_ROOT')
  await safePath(contract.root, sealDir)
  const dir = await (deps.lstat ?? lstat)(sealDir)
  if (!dir.isDirectory() || dir.isSymbolicLink() || dir.nlink < 2 || (dir.mode & 0o777) !== 0o500 ||
    (typeof process.getuid === 'function' && dir.uid !== process.getuid())) fail('PROMOTION_SEAL_UNPROTECTED')
  const expected = ['approval.json', 'closure.json', 'seal.json', 'verification.json']
  const names = sorted(await readdir(sealDir))
  if (!same(names, expected)) fail('PROMOTION_SEAL_CARDINALITY')
  for (const path of [input.closureFile, input.sealFile, input.approvalFile, input.verificationFile]) {
    await safePath(contract.root, path)
    await protectedArtifact(path, deps)
  }
  const texts = await Promise.all(expected.map((name) => deps.readText(join(sealDir, name))))
  const documents = texts.map((text) => JSON.parse(text))
  const [approvalText, closureBytes, sealText, verificationText] = texts
  const [approval, closureRecord, seal, verification] = documents
  if (closureRecord.schemaVersion !== CLOSURE_SCHEMA || closureBytes !== closureText || verification.schemaVersion !== 'customer-defect-triage/stage-promotion-verification/v1') fail('PROMOTION_SEAL_CARDINALITY')
  if (seal.schemaVersion !== SEAL_SCHEMA || seal.closureSha256 !== hashText(closureText, deps) || seal.verificationSha256 !== hashText(verificationText, deps) ||
    seal.bootstrapCommit !== closure.bootstrapCommit || seal.bootstrapTree !== closure.bootstrapTree) fail('PROMOTION_SEAL_HASH_MISMATCH')
  if (approval.schemaVersion !== APPROVAL_SCHEMA || !approval.approvedBy || approval.closureSha256 !== seal.closureSha256 ||
    approval.verificationSha256 !== seal.verificationSha256 || seal.approvalSha256 !== hashText(approvalText, deps) || seal.approvedBy !== approval.approvedBy) fail('PROMOTION_APPROVAL_MISMATCH')
  if (sealText !== expectedSealText(closureText, closure, verificationText, approvalText, approval, deps)) fail('PROMOTION_SEAL_HASH_MISMATCH')
  if (verification.closureSha256 !== seal.closureSha256 || verification.bootstrapCommit !== closure.bootstrapCommit || verification.status !== 'green') fail('PROMOTION_SEAL_HASH_MISMATCH')
}

export async function validateStage1Promotion(input, overrides = {}) {
  const deps = { ...defaults(input.repositoryRoot ?? process.cwd()), ...overrides }
  const contract = deps.testStage1Contract ?? STAGE1_PROMOTION
  if (input.sealFile && (input.closureFile !== join(input.sealDir, 'closure.json') || input.sealFile !== join(input.sealDir, 'seal.json') ||
    input.approvalFile !== join(input.sealDir, 'approval.json') || input.verificationFile !== join(input.sealDir, 'verification.json'))) fail('PROMOTION_ARTIFACT_PATH_MISMATCH')
  const closureText = await deps.readText(input.closureFile)
  const closure = JSON.parse(closureText)
  await checkClosure(closure, input.currentHead, deps, contract)
  if (!input.sealFile) return Object.freeze({ gateCommit: closure.gateCommit, squashCommit: closure.squashCommit, bootstrapCommit: closure.bootstrapCommit, currentHead: input.currentHead, closureSha256: hashText(closureText, deps), bootstrapTree: closure.bootstrapTree })
  if (!input.sealFile) fail('MISSING_PROMOTION_SEAL')
  await checkSeal(input, closureText, closure, deps)
  return Object.freeze({ gateCommit: closure.gateCommit, squashCommit: closure.squashCommit, bootstrapCommit: closure.bootstrapCommit, currentHead: input.currentHead, closureSha256: hashText(closureText, deps), bootstrapTree: closure.bootstrapTree })
}
