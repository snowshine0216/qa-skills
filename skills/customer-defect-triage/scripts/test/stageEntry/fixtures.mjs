import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { git } from '../stageTrust/gitFixtures.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { recordStage5Predecessor } from '../../lib/stageEntry/predecessor.mjs'
import { sealStageEntry } from '../../lib/stageEntry/entrySeal.mjs'

export const CONTRACTS = Object.freeze([
  'docs/spec.md', 'docs/readme.md', 'docs/stage-1.md',
  'docs/stage-2.md', 'docs/stage-3.md', 'docs/stage-4.md',
])

const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
}

const initRepo = (root) => {
  git(root, ['init'])
  git(root, ['config', 'user.email', 'test@example.com'])
  git(root, ['config', 'user.name', 'test'])
  git(root, ['config', 'commit.gpgsign', 'false'])
}

export const evidencePath = (gateRoot, stage, id) => join(
  gateRoot, `stage-${stage}`,
  id.startsWith('A') ? `automated/${id}/result.json` : `eyeball/${id}/review.json`,
)

const writeEvidence = async (path, logicalId, status) => writeJson(path, {
  schemaVersion: 'customer-defect-triage/stage-5-evidence/v1',
  logicalId, status,
})

const writeStage = async (gateRoot, stage, commit) => {
  const a1 = evidencePath(gateRoot, stage, 'A1')
  const e1 = evidencePath(gateRoot, stage, 'E1')
  await writeEvidence(a1, `stage-${stage}:A1`, 'pass')
  await writeEvidence(e1, `stage-${stage}:E1`, 'approved')
  await writeJson(join(gateRoot, `stage-${stage}`, 'gate-result.json'), {
    schemaVersion: 'customer-defect-triage/stage-5-predecessor-gate/v1',
    logicalId: `stage-${stage}:gate-result`,
    stage, decision: 'green', commit, approvedBy: 'reviewer',
    automated: ['A1'], eyeball: ['E1'], evidenceIds: ['A1', 'E1'],
    evidencePaths: [a1, e1],
    predecessorGatePath: stage === 1 ? null : join(gateRoot, `stage-${stage - 1}`, 'gate-result.json'),
    ...(stage === 4 ? { repositoryContractPaths: [...CONTRACTS] } : {}),
  })
}

export const makeStage4Workspace = async () => {
  const home = await mkdtemp(join(tmpdir(), 'stage-entry-'))
  const repositoryRoot = join(home, 'repo')
  const gateRoot = join(home, 'output/customer-defect-triage/gates')
  await mkdir(repositoryRoot, { recursive: true })
  initRepo(repositoryRoot)
  await Promise.all(CONTRACTS.map(async (path) => {
    await mkdir(dirname(join(repositoryRoot, path)), { recursive: true })
    await writeFile(join(repositoryRoot, path), `${path}\n`)
  }))
  git(repositoryRoot, ['add', '.'])
  git(repositoryRoot, ['commit', '-m', 'stage-4 contracts'])
  const stage4Commit = git(repositoryRoot, ['rev-parse', 'HEAD'])
  await Promise.all([1, 2, 3, 4].map((stage) => writeStage(gateRoot, stage, stage4Commit)))
  return {
    home, repositoryRoot, gateRoot, stage4Commit,
    predecessorFile: join(gateRoot, 'stage-5/preflight/stage-4-predecessor.json'),
    sealDir: join(gateRoot, 'promotion-seals/stage-5'),
    deps: {},
  }
}

const commitStage5 = async (workspace, index, digest) => {
  const name = `stage5-${index + 1}.txt`
  await writeFile(join(workspace.repositoryRoot, name), `stage5 ${index + 1}\n`)
  git(workspace.repositoryRoot, ['add', name])
  const trailers = index === 0
    ? `\n\nCustomer-Defect-Triage-Stage-4-Gate: ${workspace.stage4Commit}\nCustomer-Defect-Triage-Stage-4-Preflight-SHA256: ${digest}`
    : ''
  git(workspace.repositoryRoot, ['commit', '-m', `stage 5 commit ${index + 1}${trailers}`])
  return git(workspace.repositoryRoot, ['rev-parse', 'HEAD'])
}

export const makeStage5History = async ({
  stage5CommitCount = 3, validSeal = true, beforeRecord,
} = {}) => {
  const workspace = await makeStage4Workspace()
  if (beforeRecord) await beforeRecord(workspace)
  await recordStage5Predecessor({
    repositoryRoot: workspace.repositoryRoot, gateRoot: workspace.gateRoot,
    exactHead: workspace.stage4Commit, predecessorFile: workspace.predecessorFile,
  }, workspace.deps)
  const digest = sha256(await readFile(workspace.predecessorFile, 'utf8'))
  const stage5Commits = []
  for (let index = 0; index < stage5CommitCount; index += 1) {
    stage5Commits.push(await commitStage5(workspace, index, digest))
  }
  const firstStage5Commit = stage5Commits[0]
  if (validSeal) {
    await mkdir(workspace.sealDir, { recursive: true, mode: 0o700 })
    await sealStageEntry({
      predecessorFile: workspace.predecessorFile, anchorCommit: firstStage5Commit,
      sealDir: workspace.sealDir, approvedBy: 'reviewer',
    }, { ...workspace.deps, repositoryRoot: workspace.repositoryRoot })
  }
  const currentHead = stage5Commits.at(-1)
  return {
    ...workspace, firstStage5Commit, thirdStage5Commit: stage5Commits[2], stage5Commits,
    inputs: {
      predecessorFile: workspace.predecessorFile, sealDir: workspace.sealDir,
      currentHead, repositoryRoot: workspace.repositoryRoot, gateRoot: workspace.gateRoot,
    },
    deps: { repositoryRoot: workspace.repositoryRoot, gateRoot: workspace.gateRoot },
  }
}
