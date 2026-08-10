import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateGateResult } from './gate.mjs'
import { validateEvidenceGroups } from './gate-contracts.mjs'
import { stage1EvidencePath, validateStage1Evidence } from './stage1-evidence.mjs'

const repoRoot = () => fileURLToPath(new URL('../../../../', import.meta.url))

const gitOutput = (args) => {
  const result = spawnSync('git', args, {
    cwd: repoRoot(), encoding: 'utf8', timeout: 10_000,
  })
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed`)
  return result.stdout.trim()
}

const defaultReadEvidence = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

const evidencePaths = (options) => options.stage === 1
  ? [...options.automatedIds, ...options.eyeballIds].map(stage1EvidencePath)
  : [
  ...options.automatedIds.map((id) => `automated/${id}.txt`),
  ...options.eyeballIds.map((id) => `eyeball/${id}.md`),
]

export const buildGateDocument = (options, runtime) => ({
  schemaVersion: 1,
  stage: options.stage,
  decision: options.decision,
  evaluatedAt: runtime.evaluatedAt,
  commit: runtime.commit,
  automatedChecks: options.automatedIds.map((id) => ({
    id, status: 'pass', evidence: options.stage === 1 ? stage1EvidencePath(id) : `automated/${id}.txt`,
  })),
  eyeballChecks: options.eyeballIds.map((id) => ({
    id, status: 'approved', evidence: options.stage === 1 ? stage1EvidencePath(id) : `eyeball/${id}.md`,
  })),
  approvedBy: options.approvedBy,
})

const requireEvidence = async (options, readEvidence, commit) => {
  for (const relativePath of evidencePaths(options)) {
    const content = await readEvidence(join(options.outputDir, relativePath))
    if (content == null) {
      throw new Error(`Required gate evidence is missing: ${relativePath}`)
    }
    if (!content.includes(`commit: ${commit}`)) {
      throw new Error(`Gate evidence is stale: ${relativePath}`)
    }
  }
}

export async function writeGateResult(options, overrides = {}) {
  const deps = {
    worktreeStatus: () => gitOutput(['status', '--porcelain']),
    dirtyRelevantPaths: () => [],
    headCommit: () => gitOutput(['rev-parse', 'HEAD']),
    readEvidence: defaultReadEvidence,
    mkdir, rename, writeFile, nonce: randomUUID,
    now: () => new Date().toISOString(),
    validateEvidenceClosure: validateStage1Evidence,
    ...overrides,
  }
  validateEvidenceGroups(options.stage, options.automatedIds, options.eyeballIds)
  if (deps.worktreeStatus() || deps.dirtyRelevantPaths().length > 0) {
    throw new Error('Gate writer refuses uncommitted changes in the candidate worktree')
  }
  const commit = deps.headCommit()
  if (options.stage !== 1) await requireEvidence(options, deps.readEvidence, commit)
  const closure = options.stage === 1
    ? await deps.validateEvidenceClosure(options.outputDir, commit)
    : { artifactHashes: {}, bindings: {} }
  const document = { ...buildGateDocument(options, {
    commit, evaluatedAt: deps.now(),
  }), ...(options.stage === 1 ? { artifactHashes: closure.artifactHashes, evidenceBindings: closure.bindings } : {}) }
  validateGateResult(document, options.stage, [
    ...options.automatedIds, ...options.eyeballIds,
  ])
  await deps.mkdir(options.outputDir, { recursive: true })
  const path = join(options.outputDir, 'gate-result.json')
  const temporaryPath = join(options.outputDir, `.gate-result.${deps.nonce()}.tmp`)
  await deps.writeFile(temporaryPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8')
  await deps.rename(temporaryPath, path)
  return { document, path }
}
