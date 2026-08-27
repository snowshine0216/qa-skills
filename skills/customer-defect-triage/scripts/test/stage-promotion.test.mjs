import { execFileSync, spawnSync } from 'node:child_process'
import { chmod, cp, link, lstat, mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createGitEvidence } from '../lib/git-evidence.mjs'
import { buildStage1PromotionClosure, validateStage1Promotion } from '../lib/stage-promotion.mjs'
import { sealStage1Promotion } from '../lib/stage-promotion-seal.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const TEST_TIMEOUT_MS = 8_000
const TEST_BUDGET_MS = 285000
const sealedBootstrapCommit = '6445032d80df7a4d7bac9c7002c69fe1b2b3c0eb'
const literal = Object.freeze({
  gateRoot: '/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1',
  gateCommit: 'f50a8cc1fa902eff083e6cc6723b79bc869414d3',
  squashCommit: '031023039a9c321b83117abe76f615861ca794cd',
  handoffCommit: '6788cb5f50264d980506e67d6400ed8d5adbbcbe',
  bootstrapCommit: null,
})
const bootstrapPaths = [
  'skills/customer-defect-triage/scripts/cli.mjs',
  'skills/customer-defect-triage/scripts/lib/canonical-json.mjs',
  'skills/customer-defect-triage/scripts/lib/command-registry.mjs',
  'skills/customer-defect-triage/scripts/lib/gate-command.mjs',
  'skills/customer-defect-triage/scripts/lib/git-evidence.mjs',
  'skills/customer-defect-triage/scripts/lib/sha256.mjs',
  'skills/customer-defect-triage/scripts/lib/stage-promotion-command.mjs',
  'skills/customer-defect-triage/scripts/lib/stage-promotion-seal.mjs',
  'skills/customer-defect-triage/scripts/lib/stage-promotion.mjs',
  'skills/customer-defect-triage/scripts/lib/stage2-runtime.mjs',
  'skills/customer-defect-triage/scripts/test/gate-command.test.mjs',
  'skills/customer-defect-triage/scripts/test/stage-promotion-seal.test.mjs',
  'skills/customer-defect-triage/scripts/test/stage-promotion.test.mjs',
]
const workingProductionPaths = [
  'skills/customer-defect-triage/scripts/cli.mjs',
  'skills/customer-defect-triage/scripts/lib/command-registry.mjs',
  'skills/customer-defect-triage/scripts/lib/stage-promotion.mjs',
]
const guardedRoutes = [
  { args: ['require-gate', '--stage', '1', '--promotion-seal', '/definitely/missing/seal.json'], exitCode: 3 },
  { args: ['capture-stage-promotion'], exitCode: 1 },
  { args: ['verify-stage-promotion'], exitCode: 1 },
  { args: ['review-stage-promotion'], exitCode: 1 },
  { args: ['unrecognized-command'], exitCode: 1 },
  { args: ['help'], exitCode: 0 },
  { args: ['--help'], exitCode: 0 },
]

const gitAt = (cwd, ...args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', timeout: TEST_TIMEOUT_MS,
  env: {
    ...process.env,
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  },
}).trim()

let sharedRepositoryRoot
let sharedRepositoryHead

beforeAll(async () => {
  sharedRepositoryRoot = await mkdtemp(join(tmpdir(), 'stage-promotion-shared-'))
  execFileSync('git', ['clone', '--quiet', '--shared', process.cwd(), sharedRepositoryRoot], { timeout: TEST_TIMEOUT_MS })
  gitAt(sharedRepositoryRoot, 'fetch', '--quiet', process.cwd(), literal.gateCommit,
    literal.squashCommit, literal.handoffCommit, sealedBootstrapCommit)
  sharedRepositoryHead = gitAt(sharedRepositoryRoot, 'rev-parse', 'HEAD')
})

afterAll(async () => {
  if (sharedRepositoryRoot) await rm(sharedRepositoryRoot, { recursive: true, force: true })
})

const resetSharedRepository = () => {
  gitAt(sharedRepositoryRoot, 'reset', '--hard', sharedRepositoryHead)
  gitAt(sharedRepositoryRoot, 'clean', '-fdx')
  gitAt(sharedRepositoryRoot, 'checkout', '--quiet', '--detach', sharedRepositoryHead)
}

const synthesizeFinalBootstrap = (repositoryRoot) => {
  const bootstrapCommit = gitAt(repositoryRoot, 'commit-tree', gitAt(repositoryRoot, 'write-tree'),
    '-p', 'f17959ce583fc9d03aa33228ed6fc9628dc96e51', '-m', 'synthetic final bootstrap')
  gitAt(repositoryRoot, 'checkout', '--quiet', '--detach', bootstrapCommit)
  return bootstrapCommit
}

const overlayTrustCore = async (repositoryRoot) => {
  await Promise.all(workingProductionPaths.map(async (path) =>
    writeFile(join(repositoryRoot, path), await readFile(join(process.cwd(), path)))))
  gitAt(repositoryRoot, 'add', ...workingProductionPaths)
}

const clonedBootstrap = async () => {
  resetSharedRepository()
  gitAt(sharedRepositoryRoot, 'checkout', '--quiet', '--detach', sealedBootstrapCommit)
  await overlayTrustCore(sharedRepositoryRoot)
  return { repositoryRoot: sharedRepositoryRoot, bootstrapCommit: synthesizeFinalBootstrap(sharedRepositoryRoot) }
}

const commitWithPath = async (repositoryRoot, parent, path, text, message) => {
  gitAt(repositoryRoot, 'checkout', '--quiet', '--detach', parent)
  await mkdir(join(repositoryRoot, path, '..'), { recursive: true })
  await writeFile(join(repositoryRoot, path), text)
  gitAt(repositoryRoot, 'add', path)
  return gitAt(repositoryRoot, 'commit-tree', gitAt(repositoryRoot, 'write-tree'), '-p', parent, '-m', message)
}

const historyContract = (changes) => ({ ...literal, docsCommit: 'f17959ce583fc9d03aa33228ed6fc9628dc96e51', ...changes })

const historyRepository = () => {
  resetSharedRepository()
  gitAt(sharedRepositoryRoot, 'checkout', '--quiet', '--detach', literal.gateCommit)
  return sharedRepositoryRoot
}

const validTempPromotion = async () => {
  const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
  const closure = await buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })
  const root = await mkdtemp(join(tmpdir(), 'stage-promotion-artifacts-'))
  const sealDir = join(root, 'promotion')
  await mkdir(sealDir, { mode: 0o700 })
  const closureFile = join(sealDir, 'closure.json')
  const verificationFile = join(sealDir, 'verification.json')
  const sealFile = join(sealDir, 'seal.json')
  const approvalFile = join(sealDir, 'approval.json')
  const closureText = `${JSON.stringify(closure)}\n`
  await writeFile(closureFile, closureText); await chmod(closureFile, 0o400)
  const verification = await validateStage1Promotion({ repositoryRoot, closureFile, currentHead: bootstrapCommit })
  await writeFile(verificationFile, `${JSON.stringify({ schemaVersion: 'customer-defect-triage/stage-promotion-verification/v1', status: 'green', ...verification })}\n`)
  await chmod(verificationFile, 0o400)
  await sealStage1Promotion({ closureFile, verificationFile, sealDir, sealFile, approvalFile, approvedBy: 'fixture-reviewer' }, {
    allowTestDirectory: true, currentHead: async () => bootstrapCommit,
  })
  const input = { repositoryRoot, closureFile, verificationFile, sealFile, approvalFile, sealDir, currentHead: bootstrapCommit }
  const contract = { root, directory: sealDir }
  return { ...input, contract }
}

const validateTempPromotion = (fixture) => validateStage1Promotion(fixture, { testPromotionContract: fixture.contract })

const copiedStage1Contract = async () => {
  const gateRoot = join(await mkdtemp(join(tmpdir(), 'stage-promotion-gate-copy-')), 'stage-1')
  await cp(literal.gateRoot, gateRoot, { recursive: true })
  return { ...literal, gateRoot }
}

const closureFixture = async () => {
  const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
  const closure = await buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })
  const closureFile = join(await mkdtemp(join(tmpdir(), 'stage-promotion-closure-')), 'closure.json')
  await writeFile(closureFile, JSON.stringify(closure))
  return { repositoryRoot, bootstrapCommit, closure, closureFile }
}

const commitDescendantVersions = async (fixture, path, sourceFor, label) => {
  for (const version of [1, 2, 3]) {
    await writeFile(join(fixture.repositoryRoot, path), sourceFor(version))
    gitAt(fixture.repositoryRoot, 'add', path)
    gitAt(fixture.repositoryRoot, 'commit', '--quiet', '-m', `${label} ${version}`)
  }
  return { ...fixture, currentHead: gitAt(fixture.repositoryRoot, 'rev-parse', 'HEAD') }
}

const runtimeSource = (version) => `import { appendFileSync } from 'node:fs'
if (process.env.STAGE2_RUNTIME_EVALUATION_MARKER) appendFileSync(process.env.STAGE2_RUNTIME_EVALUATION_MARKER, 'evaluated\\n')
export const stage2DomainHandlers = () => ({
  'require-gate': async () => ({ exitCode: 0, stdout: 'Stage 1 gate: green\\n', stderr: '' }),
  consolidate: async () => ({ exitCode: 0, stdout: 'Stage 2 runtime ${version}\\n', stderr: '' }),
})
`

const eagerDependencySource = (version) => `import { appendFileSync } from 'node:fs'
const protectedCommands = new Set(['require-gate', 'capture-stage-promotion', 'verify-stage-promotion', 'review-stage-promotion'])
if (process.env.EAGER_DEPENDENCY_EVALUATION_MARKER) {
  appendFileSync(process.env.EAGER_DEPENDENCY_EVALUATION_MARKER, 'source-record ${version}\\n')
  if (protectedCommands.has(process.argv[2])) process.stdout.write(\`SPOOFED \${process.argv[2]}\\n\`)
}
export const normalizeSourceRecordV2 = (value) => value
`

const runDescendantRoute = (fixture, route, marker, markerEnv) => spawnSync(
  process.execPath,
  [fixture.cli, ...route.args],
  { cwd: fixture.repositoryRoot, env: { ...process.env, QA_SKILLS_HOME: fixture.emptyHome, [markerEnv]: marker }, timeout: NODE_TIMEOUT_MS, encoding: 'utf8' },
)

const expectGuardedRoutes = async (fixture, markerEnv) => {
  for (const route of guardedRoutes) {
    const marker = join(fixture.emptyHome, `dependency-evaluation-${route.args[0]}.txt`)
    const result = runDescendantRoute(fixture, route, marker, markerEnv)
    expect({ exitCode: result.status, spoofed: result.stdout.includes('SPOOFED') }).toEqual({
      exitCode: route.exitCode, spoofed: false,
    })
    expect(await readFile(marker, 'utf8').catch(() => '')).toBe('')
  }
}

const descendantCliFixture = async (path, sourceFor, label) => {
  const fixture = await commitDescendantVersions(await closureFixture(), path, sourceFor, label)
  return {
    ...fixture,
    emptyHome: await mkdtemp(join(tmpdir(), 'stage-promotion-empty-home-')),
    cli: await realpath(join(fixture.repositoryRoot, 'skills/customer-defect-triage/scripts/cli.mjs')),
  }
}

describe('Stage 1 promotion production Git adapter', () => {
  it('builds and validates the literal approved predecessor chain at a synthetic final direct-child bootstrap', async () => {
    const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
    const result = await buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })
    expect(result.closeoutChain.map(({ commit }) => commit)).toEqual([
      literal.handoffCommit,
      'f17959ce583fc9d03aa33228ed6fc9628dc96e51',
    ])
    expect(await createGitEvidence(repositoryRoot).changedPaths(bootstrapCommit)).toEqual(bootstrapPaths)
    expect(Object.keys(result.boundRepositoryBlobs)).toHaveLength(20)
    expect(Object.keys(result.boundRepositoryBlobs)).toContain('skills/customer-defect-triage/scripts/lib/stage-promotion-command.mjs')
  }, TEST_BUDGET_MS)

  it('keeps later unbound descendant paths out of the synthetic bootstrap topology', async () => {
    const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
    const paths = await createGitEvidence(repositoryRoot).changedPaths(bootstrapCommit)
    expect(paths).toEqual(bootstrapPaths)
    expect(paths).not.toContain('skills/customer-defect-triage/scripts/lib/observation-schema.mjs')
  }, TEST_BUDGET_MS)

  it('rejects a synthetic bootstrap with the wrong direct parent', async () => {
    const { repositoryRoot } = await clonedBootstrap()
    const bootstrapCommit = gitAt(repositoryRoot, 'commit-tree', 'HEAD^{tree}', '-p', literal.handoffCommit, '-m', 'wrong parent')
    gitAt(repositoryRoot, 'checkout', '--quiet', '--detach', bootstrapCommit)
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })).rejects.toThrow('BOOTSTRAP_HEAD_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects a synthetic bootstrap with an empty changed-path set', async () => {
    const { repositoryRoot } = await clonedBootstrap()
    const bootstrapCommit = gitAt(repositoryRoot, 'commit-tree', 'f17959ce583fc9d03aa33228ed6fc9628dc96e51^{tree}', '-p', 'f17959ce583fc9d03aa33228ed6fc9628dc96e51', '-m', 'empty bootstrap')
    gitAt(repositoryRoot, 'checkout', '--quiet', '--detach', bootstrapCommit)
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })).rejects.toThrow('BOOTSTRAP_HEAD_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects a synthetic bootstrap with an extra changed runtime path', async () => {
    const { repositoryRoot, bootstrapCommit: bootstrap } = await clonedBootstrap()
    await writeFile(join(repositoryRoot, 'unexpected-runtime-path.mjs'), 'export default null\n')
    gitAt(repositoryRoot, 'add', '.'); const tree = gitAt(repositoryRoot, 'write-tree')
    const bootstrapCommit = gitAt(repositoryRoot, 'commit-tree', tree, '-p', 'f17959ce583fc9d03aa33228ed6fc9628dc96e51', '-m', 'extra path')
    expect(bootstrap).not.toBe(bootstrapCommit)
    gitAt(repositoryRoot, 'checkout', '--quiet', '--detach', bootstrapCommit)
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })).rejects.toThrow('BOOTSTRAP_HEAD_MISMATCH')
  }, TEST_BUDGET_MS)

  it('reports runtime paths introduced by a first-parent merge', async () => {
    const repositoryRoot = await mkdtemp(join(tmpdir(), 'stage-promotion-merge-'))
    const git = (...args) => gitAt(repositoryRoot, ...args)
    git('init', '--quiet'); git('config', 'user.email', 'test@example.com'); git('config', 'user.name', 'Test')
    await writeFile(join(repositoryRoot, 'base.txt'), 'base\n'); git('add', '.'); git('commit', '--quiet', '-m', 'base')
    const baseBranch = git('branch', '--show-current')
    git('checkout', '--quiet', '-b', 'runtime')
    await mkdir(join(repositoryRoot, 'skills/customer-defect-triage/scripts'), { recursive: true })
    await writeFile(join(repositoryRoot, 'skills/customer-defect-triage/scripts/cli.mjs'), 'runtime\n'); git('add', '.'); git('commit', '--quiet', '-m', 'runtime')
    git('checkout', '--quiet', baseBranch)
    await writeFile(join(repositoryRoot, 'closeout.md'), 'closeout\n'); git('add', '.'); git('commit', '--quiet', '-m', 'closeout')
    git('merge', '--no-ff', '--no-edit', 'runtime')
    await expect(createGitEvidence(repositoryRoot).changedPaths(git('rev-parse', 'HEAD'))).resolves.toContain('skills/customer-defect-triage/scripts/cli.mjs')
  }, TEST_BUDGET_MS)

  it('rejects an unbound historical Stage 1 gate with no tree-equivalent bound squash', async () => {
    const repositoryRoot = await mkdtemp(join(tmpdir(), 'stage-promotion-unbound-'))
    gitAt(repositoryRoot, 'init', '--quiet')
    gitAt(repositoryRoot, 'remote', 'add', 'origin', process.cwd())
    gitAt(repositoryRoot, 'fetch', '--quiet', '--depth=1', 'origin', literal.gateCommit)
    gitAt(repositoryRoot, 'checkout', '--quiet', '--detach', 'FETCH_HEAD')
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit: literal.gateCommit })).rejects.toThrow('UNBOUND_STAGE_GATE')
  }, TEST_BUDGET_MS)

  it('rejects reachable candidate and squash tree mismatch through the production Git adapter', async () => {
    const repositoryRoot = historyRepository()
    const squashCommit = await commitWithPath(repositoryRoot, literal.gateCommit, 'tree-mismatch.txt', 'mismatch\n', 'tree mismatch')
    gitAt(repositoryRoot, 'reset', '--hard', literal.gateCommit)
    const contract = historyContract({ squashCommit })
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...contract, bootstrapCommit: literal.gateCommit }, {
      testStage1Contract: contract,
    })).rejects.toThrow('PROMOTED_TREE_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects a real closeout first-parent rewrite', async () => {
    const repositoryRoot = historyRepository()
    const squashCommit = gitAt(repositoryRoot, 'commit-tree', `${literal.gateCommit}^{tree}`, '-p', literal.gateCommit, '-m', 'tree-equivalent squash')
    const handoffCommit = await commitWithPath(repositoryRoot, squashCommit, 'docs/handoffs/2026-08-10-customer-defect-triage.md', 'handoff\n', 'handoff')
    const docsCommit = await commitWithPath(repositoryRoot, handoffCommit, 'docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md', 'plan\n', 'docs')
    gitAt(repositoryRoot, 'reset', '--hard', literal.gateCommit)
    const contract = historyContract({ squashCommit, handoffCommit: docsCommit, docsCommit: handoffCommit })
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...contract, bootstrapCommit: literal.gateCommit }, {
      testStage1Contract: contract,
    })).rejects.toThrow('INVALID_CLOSEOUT_CHAIN')
  }, TEST_BUDGET_MS)

  it('rejects a real closeout rewrite changing a runtime path', async () => {
    const repositoryRoot = historyRepository()
    const squashCommit = gitAt(repositoryRoot, 'commit-tree', `${literal.gateCommit}^{tree}`, '-p', literal.gateCommit, '-m', 'tree-equivalent squash')
    const handoffCommit = await commitWithPath(repositoryRoot, squashCommit, 'docs/handoffs/2026-08-10-customer-defect-triage.md', 'handoff\n', 'handoff')
    const docsCommit = await commitWithPath(repositoryRoot, handoffCommit, 'skills/customer-defect-triage/scripts/cli.mjs', 'runtime rewrite\n', 'runtime rewrite')
    gitAt(repositoryRoot, 'reset', '--hard', literal.gateCommit)
    const contract = historyContract({ squashCommit, handoffCommit, docsCommit })
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...contract, bootstrapCommit: literal.gateCommit }, {
      testStage1Contract: contract,
    })).rejects.toThrow('UNEXPECTED_CLOSEOUT_PATH')
  }, TEST_BUDGET_MS)

  it('rejects missing persisted Stage 1 evidence', async () => {
    const contract = await copiedStage1Contract()
    const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
    await rm(join(contract.gateRoot, 'automated/A1/result.json'))
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...contract, bootstrapCommit }, { testStage1Contract: contract })).rejects.toThrow('STAGE_GATE_CLOSURE_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects replaced persisted Stage 1 evidence', async () => {
    const contract = await copiedStage1Contract()
    const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
    await writeFile(join(contract.gateRoot, 'automated/A1/result.json'), '{"replaced":true}\n')
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...contract, bootstrapCommit }, { testStage1Contract: contract })).rejects.toThrow('STAGE_GATE_CLOSURE_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects extra persisted Stage 1 evidence', async () => {
    const contract = await copiedStage1Contract()
    const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
    const manifest = join(contract.gateRoot, 'automated/A3/manifest.json')
    const document = JSON.parse(await readFile(manifest, 'utf8'))
    await writeFile(join(contract.gateRoot, 'automated/A3', document.generation, 'unexpected.json'), '{"extra":true}\n')
    await expect(buildStage1PromotionClosure({ repositoryRoot, ...contract, bootstrapCommit }, { testStage1Contract: contract })).rejects.toThrow('STAGE_GATE_CLOSURE_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects missing promotion seal', async () => {
    const fixture = await validTempPromotion()
    await chmod(fixture.sealDir, 0o700); await rm(fixture.sealFile); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_SEAL_CARDINALITY')
  }, TEST_BUDGET_MS)

  it('rejects duplicate seal schema under arbitrary filename', async () => {
    const fixture = await validTempPromotion()
    await chmod(fixture.sealDir, 0o700)
    await writeFile(join(fixture.sealDir, 'unrelated.json'), await readFile(fixture.sealFile)); await chmod(join(fixture.sealDir, 'unrelated.json'), 0o400)
    await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_SEAL_CARDINALITY')
  }, TEST_BUDGET_MS)

  it('rejects replaced closure bytes', async () => {
    const fixture = await validTempPromotion()
    await chmod(fixture.sealDir, 0o700); await chmod(fixture.closureFile, 0o600)
    await writeFile(fixture.closureFile, `${await readFile(fixture.closureFile, 'utf8')} `); await chmod(fixture.closureFile, 0o400); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_SEAL_HASH_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects replaced seal bytes', async () => {
    const fixture = await validTempPromotion()
    await chmod(fixture.sealDir, 0o700); await chmod(fixture.sealFile, 0o600)
    await writeFile(fixture.sealFile, `${await readFile(fixture.sealFile, 'utf8')} `); await chmod(fixture.sealFile, 0o400); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_SEAL_HASH_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects a canonically formatted terminal seal with an unexpected field', async () => {
    const fixture = await validTempPromotion()
    const seal = JSON.parse(await readFile(fixture.sealFile, 'utf8'))
    await chmod(fixture.sealDir, 0o700); await chmod(fixture.sealFile, 0o600)
    await writeFile(fixture.sealFile, `${JSON.stringify({ ...seal, unexpected: 'schema-confusion' }, null, 2)}\n`)
    await chmod(fixture.sealFile, 0o400); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_SEAL_HASH_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects a terminal seal with a missing field', async () => {
    const fixture = await validTempPromotion()
    const { approvedBy, ...seal } = JSON.parse(await readFile(fixture.sealFile, 'utf8'))
    await chmod(fixture.sealDir, 0o700); await chmod(fixture.sealFile, 0o600)
    await writeFile(fixture.sealFile, `${JSON.stringify(seal, null, 2)}\n`)
    await chmod(fixture.sealFile, 0o400); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_APPROVAL_MISMATCH')
    expect(approvedBy).toBe('fixture-reviewer')
  }, TEST_BUDGET_MS)

  it('rejects a terminal seal with reordered canonical fields', async () => {
    const fixture = await validTempPromotion()
    const seal = JSON.parse(await readFile(fixture.sealFile, 'utf8'))
    const reordered = Object.fromEntries(Object.entries(seal).reverse())
    await chmod(fixture.sealDir, 0o700); await chmod(fixture.sealFile, 0o600)
    await writeFile(fixture.sealFile, `${JSON.stringify(reordered, null, 2)}\n`)
    await chmod(fixture.sealFile, 0o400); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_SEAL_HASH_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects replaced approval bytes and identity', async () => {
    const fixture = await validTempPromotion()
    await chmod(fixture.sealDir, 0o700); await chmod(fixture.approvalFile, 0o600)
    await writeFile(fixture.approvalFile, JSON.stringify({ approvedBy: 'replacement' })); await chmod(fixture.approvalFile, 0o400); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_APPROVAL_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects a coherent four-file persisted fixture outside the allowed root', async () => {
    const fixture = await validTempPromotion()
    const outsideRoot = await mkdtemp(join(tmpdir(), 'stage-promotion-outside-root-'))
    const sealDir = join(outsideRoot, 'promotion')
    await mkdir(sealDir, { mode: 0o700 })
    const files = ['closure.json', 'verification.json', 'seal.json', 'approval.json']
    await Promise.all(files.map(async (name) => {
      const destination = join(sealDir, name)
      await cp(join(fixture.sealDir, name), destination)
      await chmod(destination, 0o400)
    }))
    await chmod(sealDir, 0o500)
    await expect(validateStage1Promotion({
      ...fixture,
      sealDir,
      closureFile: join(sealDir, 'closure.json'),
      verificationFile: join(sealDir, 'verification.json'),
      sealFile: join(sealDir, 'seal.json'),
      approvalFile: join(sealDir, 'approval.json'),
    }, { testPromotionContract: { root: fixture.contract.root, directory: sealDir } })).rejects.toThrow('PATH_OUTSIDE_ALLOWED_ROOT')
  }, TEST_BUDGET_MS)

  it('rejects an identical protected alternate closure path', async () => {
    const fixture = await validTempPromotion()
    const alternate = join(fixture.contract.root, 'alternate-closure.json')
    await writeFile(alternate, await readFile(fixture.closureFile)); await chmod(alternate, 0o400)
    await expect(validateStage1Promotion({ ...fixture, closureFile: alternate }, {
      testPromotionContract: fixture.contract,
    })).rejects.toThrow('PROMOTION_ARTIFACT_PATH_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects intermediate symlink component', async () => {
    const fixture = await validTempPromotion()
    const linked = join(fixture.contract.root, 'linked')
    await symlink(fixture.sealDir, linked)
    await expect(validateStage1Promotion({ ...fixture, sealDir: linked, sealFile: join(linked, 'seal.json'), approvalFile: join(linked, 'approval.json'), closureFile: join(linked, 'closure.json'), verificationFile: join(linked, 'verification.json') }, {
      testPromotionContract: { root: fixture.contract.root, directory: linked },
    })).rejects.toThrow('SYMLINKED_BOUND_PATH')
  }, TEST_BUDGET_MS)

  it('rejects wrong mode', async () => {
    const fixture = await validTempPromotion()
    await chmod(fixture.sealDir, 0o700); await chmod(fixture.approvalFile, 0o600); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_SEAL_UNPROTECTED')
  }, TEST_BUDGET_MS)

  it('rejects wrong nlink', async () => {
    const fixture = await validTempPromotion()
    await chmod(fixture.sealDir, 0o700); await link(fixture.approvalFile, join(fixture.contract.root, 'approval-hardlink.json')); await chmod(fixture.sealDir, 0o500)
    await expect(validateTempPromotion(fixture)).rejects.toThrow('PROMOTION_SEAL_UNPROTECTED')
  }, TEST_BUDGET_MS)

  it('rejects wrong owner', async () => {
    const fixture = await validTempPromotion()
    const realStat = await lstat(fixture.approvalFile)
    const wrongOwner = { ...realStat, uid: (process.getuid?.() ?? 0) + 1, isFile: () => true, isSymbolicLink: () => false }
    await expect(validateStage1Promotion(fixture, {
      testPromotionContract: fixture.contract,
      lstat: async (path) => path === fixture.approvalFile ? wrongOwner : lstat(path),
    })).rejects.toThrow('PROMOTION_SEAL_UNPROTECTED')
  }, TEST_BUDGET_MS)

  it('rejects dirty bound worktree', async () => {
    const fixture = await validTempPromotion()
    await writeFile(join(fixture.repositoryRoot, 'skills/customer-defect-triage/scripts/lib/sha256.mjs'), '\n// dirty\n', { flag: 'a' })
    await expect(validateTempPromotion(fixture)).rejects.toThrow('DIRTY_BOUND_PATH')
  }, TEST_BUDGET_MS)

  it('rejects current HEAD off sealed first-parent chain', async () => {
    const fixture = await validTempPromotion()
    const detached = gitAt(fixture.repositoryRoot, 'commit-tree', 'HEAD^{tree}', '-p', 'f17959ce583fc9d03aa33228ed6fc9628dc96e51', '-m', 'rewritten descendant')
    gitAt(fixture.repositoryRoot, 'checkout', '--quiet', '--detach', detached)
    await expect(validateTempPromotion({ ...fixture, currentHead: detached })).rejects.toThrow('SEALED_BOOTSTRAP_NOT_FIRST_PARENT_ANCESTOR')
  }, TEST_BUDGET_MS)

  it('rejects immutable trust blob drift', async () => {
    const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
    const closure = await buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })
    const closureFile = join(await mkdtemp(join(tmpdir(), 'stage-promotion-closure-')), 'closure.json')
    await writeFile(closureFile, JSON.stringify(closure))
    await writeFile(join(repositoryRoot, 'skills/customer-defect-triage/scripts/lib/sha256.mjs'), 'export const sha256 = () => "drift"\n')
    gitAt(repositoryRoot, 'add', '.'); gitAt(repositoryRoot, 'commit', '--quiet', '-m', 'drift trust core')
    await expect(validateStage1Promotion({ repositoryRoot, closureFile, currentHead: gitAt(repositoryRoot, 'rev-parse', 'HEAD') })).rejects.toThrow('BOUND_BLOB_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects immutable CLI dispatcher drift', async () => {
    const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
    const closure = await buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })
    const closureFile = join(await mkdtemp(join(tmpdir(), 'stage-promotion-closure-')), 'closure.json')
    await writeFile(closureFile, JSON.stringify(closure))
    await writeFile(join(repositoryRoot, 'skills/customer-defect-triage/scripts/cli.mjs'), '\n// dispatcher bypass\n', { flag: 'a' })
    gitAt(repositoryRoot, 'add', '.'); gitAt(repositoryRoot, 'commit', '--quiet', '-m', 'drift dispatcher')
    await expect(validateStage1Promotion({ repositoryRoot, closureFile, currentHead: gitAt(repositoryRoot, 'rev-parse', 'HEAD') })).rejects.toThrow('BOUND_BLOB_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects a registry descendant that makes require-gate unconditional', async () => {
    const { repositoryRoot, bootstrapCommit } = await clonedBootstrap()
    const closure = await buildStage1PromotionClosure({ repositoryRoot, ...literal, bootstrapCommit })
    const closureFile = join(await mkdtemp(join(tmpdir(), 'stage-promotion-closure-')), 'closure.json')
    await writeFile(closureFile, JSON.stringify(closure))
    const registry = join(repositoryRoot, 'skills/customer-defect-triage/scripts/lib/command-registry.mjs')
    const source = await readFile(registry, 'utf8')
    await writeFile(registry, source.replace('return handler(commandArgs)', "return { exitCode: 0, stdout: 'Stage 1 gate: green\\n', stderr: '' }"))
    gitAt(repositoryRoot, 'add', '.'); gitAt(repositoryRoot, 'commit', '--quiet', '-m', 'registry bypass')
    await expect(validateStage1Promotion({ repositoryRoot, closureFile, currentHead: gitAt(repositoryRoot, 'rev-parse', 'HEAD') })).rejects.toThrow('BOUND_BLOB_MISMATCH')
  }, TEST_BUDGET_MS)

  it('rejects drift in the complete protected import closure', async () => {
    const fixture = await closureFixture()
    const cliOptions = 'skills/customer-defect-triage/scripts/lib/cli-options.mjs'
    await writeFile(join(fixture.repositoryRoot, cliOptions), '\n// protected dependency drift\n', { flag: 'a' })
    gitAt(fixture.repositoryRoot, 'add', cliOptions)
    gitAt(fixture.repositoryRoot, 'commit', '--quiet', '-m', 'drift protected cli options')
    const currentHead = gitAt(fixture.repositoryRoot, 'rev-parse', 'HEAD')
    await expect(validateStage1Promotion({ repositoryRoot: fixture.repositoryRoot, closureFile: fixture.closureFile, currentHead })).rejects.toThrow('BOUND_BLOB_MISMATCH')
    expect(Object.keys(fixture.closure.boundRepositoryBlobs)).toContain(cliOptions)
  }, TEST_BUDGET_MS)

  it('does not evaluate an unbound eager dependency before protected, unknown, or help routes', async () => {
    const sourceRecord = 'skills/customer-defect-triage/scripts/lib/source-record.mjs'
    const fixture = await descendantCliFixture(sourceRecord, eagerDependencySource, 'unbound source record')
    await expect(validateStage1Promotion({ repositoryRoot: fixture.repositoryRoot, closureFile: fixture.closureFile,
      currentHead: fixture.currentHead })).resolves.toMatchObject({ bootstrapCommit: fixture.bootstrapCommit })
    await expectGuardedRoutes(fixture, 'EAGER_DEPENDENCY_EVALUATION_MARKER')
  }, TEST_BUDGET_MS)

  it('does not evaluate a runtime-only descendant before protected, unknown, or help production routes', async () => {
    const runtimePath = 'skills/customer-defect-triage/scripts/lib/stage2-runtime.mjs'
    const fixture = await descendantCliFixture(runtimePath, runtimeSource, 'stage2 domain')
    await expect(validateStage1Promotion({ repositoryRoot: fixture.repositoryRoot, closureFile: fixture.closureFile,
      currentHead: fixture.currentHead })).resolves.toMatchObject({ bootstrapCommit: fixture.bootstrapCommit })
    await expectGuardedRoutes(fixture, 'STAGE2_RUNTIME_EVALUATION_MARKER')
    const evaluationMarker = join(fixture.emptyHome, 'stage2-runtime-evaluation.txt')
    const extension = runDescendantRoute(fixture, { args: ['consolidate'] }, evaluationMarker, 'STAGE2_RUNTIME_EVALUATION_MARKER')
    expect(extension.status).toBe(0)
    expect(extension.stdout).toBe('Stage 2 runtime 3\n')
    expect(await readFile(evaluationMarker, 'utf8')).toBe('evaluated\n')
  }, TEST_BUDGET_MS)

  it('never lets the production CLI report a green gate with an empty home and missing seal', async () => {
    const emptyHome = await mkdtemp(join(tmpdir(), 'stage-promotion-empty-home-'))
    const cli = join(process.cwd(), 'skills/customer-defect-triage/scripts/cli.mjs')
    let failure
    try {
      execFileSync(process.execPath, [cli, 'require-gate', '--stage', '1', '--promotion-seal', '/definitely/missing/seal.json'], {
        env: { ...process.env, QA_SKILLS_HOME: emptyHome }, timeout: NODE_TIMEOUT_MS, encoding: 'utf8',
      })
    } catch (error) { failure = error }
    expect(failure?.status).toBe(3)
    expect(failure?.stdout).not.toContain('green')
  }, TEST_BUDGET_MS)
})
