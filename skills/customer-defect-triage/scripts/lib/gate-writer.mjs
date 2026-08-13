import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateGateResult } from './gate.mjs'
import { validateEvidenceGroups } from './gate-contracts.mjs'
import { stage1EvidencePath, validateStage1Evidence } from './stage1-evidence.mjs'
import { STAGE_2_CONTRACT, validateCanonicalGateResult } from './stageTrust/contract.mjs'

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

const evidencePaths = (options) => options.stage === 2
  ? Object.values(STAGE_2_CONTRACT.evidence).flatMap(({ paths }) => paths
    .filter((path) => !path.startsWith('@repository/')).map((path) => path.replace('attempts/v6/', '')))
  : options.stage === 1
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

const stage2GateDocument = (options, runtime) => ({
  schemaVersion: 'customer-defect-triage/stage-gate-result/v1', status: 'green', candidateCommit: runtime.commit,
  candidateTree: runtime.tree, residualFindingCount: 0, metrics: {},
  evidence: Object.fromEntries([...options.automatedIds, ...options.eyeballIds].map((id) => [id, {}])),
})

const requireEvidence = async (options, readEvidence, commit) => {
  for (const relativePath of evidencePaths(options)) {
    const content = await readEvidence(join(options.outputDir, relativePath))
    if (content == null) {
      throw new Error(`Required gate evidence is missing: ${relativePath}`)
    }
    if (options.stage === 2) continue
    const candidateCommit = (() => { try { return JSON.parse(content).candidateCommit } catch { return null } })()
    if (!content.includes(`commit: ${commit}`) && !content.includes(`candidateCommit: ${commit}`) && candidateCommit !== commit) {
      throw new Error(`Gate evidence is stale: ${relativePath}`)
    }
  }
}

export async function writeGateResult(options, overrides = {}) {
  const deps = {
    worktreeStatus: () => gitOutput(['status', '--porcelain']),
    dirtyRelevantPaths: () => [],
    headCommit: () => gitOutput(['rev-parse', 'HEAD']), headTree: () => gitOutput(['rev-parse', 'HEAD^{tree}']),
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
  const document = options.stage === 2
    ? stage2GateDocument(options, { commit, tree: deps.headTree() })
    : { ...buildGateDocument(options, { commit, evaluatedAt: deps.now() }), ...(options.stage === 1 ? { artifactHashes: closure.artifactHashes, evidenceBindings: closure.bindings } : {}) }
  if (options.stage === 2) {
    if (!validateCanonicalGateResult(document, STAGE_2_CONTRACT)) throw new Error('Stage 2 active gate result is invalid')
  } else validateGateResult(document, options.stage, [...options.automatedIds, ...options.eyeballIds])
  await deps.mkdir(options.outputDir, { recursive: true })
  const path = join(options.outputDir, 'gate-result.json')
  if (options.stage === 2) {
    try {
      await deps.writeFile(path, `${JSON.stringify(document, null, 2)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o400 })
    } catch (error) {
      if (error?.code === 'EEXIST') throw new Error('Stage 2 gate result already exists')
      throw error
    }
    return { document, path }
  }
  const temporaryPath = join(options.outputDir, `.gate-result.${deps.nonce()}.tmp`)
  await deps.writeFile(temporaryPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8')
  await deps.rename(temporaryPath, path)
  return { document, path }
}
