import { lstat, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import {
  TRAILER_GATE, TRAILER_PREFLIGHT, assertSealedAnchor, assertTrailers,
  hashUnsigned, loadPredecessor, revalidateClosure, revalidateContracts,
} from './entryValidate.mjs'
import { fail } from './fail.mjs'
import { createStageEntryGit } from './git.mjs'
import { syncDirectory, writeExclusiveFile } from './persist.mjs'

const listSeals = async (sealDir) => {
  try {
    return (await readdir(sealDir)).filter((name) => name.endsWith('.json'))
  } catch {
    return []
  }
}

const persistSeal = async (sealDir, document) => {
  if ((await listSeals(sealDir)).length !== 0) fail('ENTRY_SEAL_CARDINALITY')
  const path = join(sealDir, `${document.contentHash}.json`)
  await writeExclusiveFile(path, `${canonicalJson(document)}\n`)
  await syncDirectory(sealDir)
  const info = await lstat(path)
  if ((info.mode & 0o777) !== 0o400) fail('ENTRY_SEAL_CARDINALITY')
  if (typeof process.getuid === 'function' && info.uid !== process.getuid()) fail('ENTRY_SEAL_CARDINALITY')
  return document
}

const loadExactSeal = async (sealDir) => {
  const files = await listSeals(sealDir)
  if (files.length === 0) fail('MISSING_ENTRY_SEAL')
  if (files.length !== 1) fail('ENTRY_SEAL_CARDINALITY')
  const value = JSON.parse(await readFile(join(sealDir, files[0]), 'utf8'))
  if (value.contentHash !== hashUnsigned(value) || files[0] !== `${value.contentHash}.json`) {
    fail('ENTRY_SEAL_HASH_MISMATCH')
  }
  return value
}

export const sealStageEntry = async ({
  predecessorFile, anchorCommit, sealDir, approvedBy,
}, deps = {}) => {
  const predecessor = await loadPredecessor(predecessorFile)
  const repositoryRoot = deps.repositoryRoot ?? predecessor.value.repositoryRoot
  const git = { ...createStageEntryGit(repositoryRoot), ...deps }
  const anchor = anchorCommit === 'HEAD' ? await git.currentHead() : anchorCommit
  await assertTrailers(anchor, predecessor.value, predecessor.sha256, git)
  const changed = await git.changedPaths(anchor)
  if (predecessor.value.repositoryContracts.some((item) => changed.includes(item.path))) {
    fail('BOUND_BLOB_MISMATCH')
  }
  const unsigned = {
    schemaVersion: 'customer-defect-triage/stage-entry-seal/v1',
    stage4Commit: predecessor.value.stage4Commit,
    stage4GateResultSha256: predecessor.value.gates.find((gate) => gate.stage === 4).sha256,
    predecessorPath: predecessorFile,
    predecessorSha256: predecessor.sha256,
    anchorCommit: anchor,
    anchorTree: await git.commitTree(anchor),
    stage4GateTrailer: `${TRAILER_GATE}: ${predecessor.value.stage4Commit}`,
    stage4PreflightTrailer: `${TRAILER_PREFLIGHT}: ${predecessor.sha256}`,
    approvedBy,
    approvedAt: (deps.now ?? (() => new Date().toISOString()))(),
  }
  return persistSeal(sealDir, { ...unsigned, contentHash: sha256(canonicalJson(unsigned)) })
}

export const validateSealedStageEntry = async ({
  predecessorFile, sealDir, currentHead,
}, deps = {}) => {
  const predecessor = await loadPredecessor(predecessorFile)
  const repositoryRoot = deps.repositoryRoot ?? predecessor.value.repositoryRoot
  const git = { ...createStageEntryGit(repositoryRoot), ...deps }
  const head = currentHead ?? await git.currentHead()
  const seal = await loadExactSeal(sealDir)
  if (seal.predecessorSha256 !== predecessor.sha256) fail('PREDECESSOR_DIGEST_MISMATCH')
  await assertSealedAnchor(seal, predecessor.value, head, git)
  await revalidateClosure(predecessor.value)
  await revalidateContracts(predecessor.value, head, git)
  return {
    stage4Commit: predecessor.value.stage4Commit,
    anchorCommit: seal.anchorCommit,
    currentHead: head,
  }
}
