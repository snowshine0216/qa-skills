import { readFile } from 'node:fs/promises'
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { walkArtifactClosure } from './artifact-reference-registry.mjs'
import { fail } from './fail.mjs'

export const TRAILER_GATE = 'Customer-Defect-Triage-Stage-4-Gate'
export const TRAILER_PREFLIGHT = 'Customer-Defect-Triage-Stage-4-Preflight-SHA256'

export const loadPredecessor = async (predecessorFile) => {
  try {
    const bytes = await readFile(predecessorFile, 'utf8')
    return { bytes, value: JSON.parse(bytes), sha256: sha256(bytes) }
  } catch {
    fail('MISSING_BOUND_ARTIFACT')
  }
}

export const firstParentChild = async (parent, head, git) => {
  const history = await git.firstParentHistory(head)
  for (const commit of history) {
    if (commit === parent) return null
    const parents = await git.commitParents(commit)
    if (parents[0] === parent) return commit
  }
  return null
}

export const revalidateClosure = async (predecessor) => {
  const closure = await walkArtifactClosure({
    roots: predecessor.gates.map((gate) => gate.path),
    gateRoot: predecessor.gateRoot,
  })
  const byId = new Map(predecessor.evidenceClosure.map((item) => [item.logicalId, item]))
  for (const record of closure.records) {
    const expected = byId.get(record.logicalId)
    if (!expected) fail('UNREGISTERED_REFERENCE')
    if (expected.sha256 !== record.sha256) fail('BOUND_HASH_MISMATCH')
  }
}

const unquotePorcelain = (value) => {
  if (value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value) } catch { return value }
  }
  return value
}

export const porcelainPaths = (status) => {
  if (!status) return []
  return status.split('\n').filter(Boolean).flatMap((line) => {
    const body = /^.{2} /.test(line) ? line.slice(3) : line.replace(/^[^\s]{1,2} /, '')
    const parts = body.includes(' -> ') ? body.split(' -> ') : [body]
    return parts.map(unquotePorcelain)
  })
}

export const revalidateContracts = async (predecessor, currentHead, git) => {
  const dirty = new Set(porcelainPaths(await git.worktreeStatus()))
  for (const contract of predecessor.repositoryContracts) {
    if (dirty.has(contract.path)) fail('DIRTY_BOUND_PATH')
    const headEntry = await git.entryAtCommit(currentHead, contract.path)
    if (!headEntry) fail('MISSING_BOUND_ARTIFACT')
    if (headEntry.oid !== contract.oid) fail('BOUND_BLOB_MISMATCH')
    const stage4Entry = await git.entryAtCommit(predecessor.stage4Commit, contract.path)
    if (!stage4Entry || stage4Entry.oid !== contract.oid) fail('BOUND_BLOB_MISMATCH')
  }
}

export const assertSealedAnchor = async (seal, predecessor, currentHead, git) => {
  if (!(await git.objectExists(seal.anchorCommit))) fail('SEALED_ANCHOR_MISSING')
  if (await git.commitTree(seal.anchorCommit) !== seal.anchorTree) fail('ANCHOR_OBJECT_MISMATCH')
  const entry = await firstParentChild(predecessor.stage4Commit, currentHead, git)
  if (entry && entry !== seal.anchorCommit) fail('ANCHOR_OBJECT_MISMATCH')
  if (!(await git.isFirstParentAncestor(seal.anchorCommit, currentHead))) {
    fail('SEALED_ANCHOR_NOT_FIRST_PARENT_ANCESTOR')
  }
}

export const assertTrailers = async (anchor, predecessor, digest, git) => {
  if (!(await git.objectExists(anchor))) fail('SEALED_ANCHOR_MISSING')
  if (await git.commitParent(anchor) !== predecessor.stage4Commit) fail('ANCHOR_OBJECT_MISMATCH')
  const lines = (await git.commitMessage(anchor)).split('\n')
  const expected = [
    `${TRAILER_GATE}: ${predecessor.stage4Commit}`,
    `${TRAILER_PREFLIGHT}: ${digest}`,
  ]
  if (expected.some((line) => lines.filter((item) => item === line).length !== 1)) {
    fail('ANCHOR_OBJECT_MISMATCH')
  }
}

export const hashUnsigned = (value) => {
  const { contentHash: _ignored, ...unsigned } = value
  return sha256(canonicalJson(unsigned))
}
