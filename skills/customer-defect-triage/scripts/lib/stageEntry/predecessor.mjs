import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { walkArtifactClosure } from './artifact-reference-registry.mjs'
import { resolveBoundRelative } from './boundPaths.mjs'
import { fail } from './fail.mjs'
import { createStageEntryGit } from './git.mjs'
import { writeExclusiveFile } from './persist.mjs'

const loadGate = async (gateRoot, stage) => {
  const path = join(gateRoot, `stage-${stage}`, 'gate-result.json')
  try {
    const bytes = await readFile(path, 'utf8')
    return { path, value: JSON.parse(bytes), sha256: sha256(bytes) }
  } catch {
    fail('MISSING_BOUND_ARTIFACT')
  }
}

const bindContracts = async (paths, repositoryRoot, commit, git) => {
  const contracts = []
  for (const path of paths) {
    await resolveBoundRelative(repositoryRoot, path)
    const entry = await git.entryAtCommit(commit, path)
    if (!entry) fail('MISSING_BOUND_ARTIFACT')
    const bytes = await readFile(join(repositoryRoot, path), 'utf8')
    contracts.push({ path, oid: entry.oid, sha256: sha256(bytes) })
  }
  return contracts
}

const assertRecordableHead = async (exactHead, git) => {
  if (await git.currentHead() !== exactHead) fail('STAGE4_HEAD_MISMATCH')
  if (await git.worktreeStatus()) fail('DIRTY_BOUND_PATH')
}

const toGateEntry = ({ path, value, sha256: digest }) => ({
  stage: value.stage, path, sha256: digest, commit: value.commit,
  decision: value.decision, approvedBy: value.approvedBy,
  automated: value.automated, eyeball: value.eyeball,
  predecessorGatePath: value.predecessorGatePath,
  predecessorStage: value.stage === 1 ? null : value.stage - 1,
})

export const recordStage5Predecessor = async ({
  repositoryRoot, gateRoot, exactHead, predecessorFile,
}, deps = {}) => {
  const git = { ...createStageEntryGit(repositoryRoot), ...deps }
  await assertRecordableHead(exactHead, git)
  const loaded = []
  for (const stage of [1, 2, 3, 4]) loaded.push(await loadGate(gateRoot, stage))
  const closure = await walkArtifactClosure({ roots: loaded.map((item) => item.path), gateRoot })
  const repositoryContracts = await bindContracts(closure.contracts, repositoryRoot, exactHead, git)
  const document = {
    schemaVersion: 'customer-defect-triage/stage-5-predecessor/v1',
    stage4Commit: exactHead, repositoryRoot, gateRoot,
    gates: loaded.map(toGateEntry),
    evidenceClosure: closure.records,
    repositoryContracts,
  }
  if (predecessorFile) await writeExclusiveFile(predecessorFile, `${canonicalJson(document)}\n`)
  return document
}
