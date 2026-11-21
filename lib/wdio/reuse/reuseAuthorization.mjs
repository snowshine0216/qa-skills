import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  fileExists,
  nowIso,
  readJsonOrFailure,
  writeJsonAtomic,
} from '../../json-io.mjs'
import { readReuseEvidence } from './readReuseEvidence.mjs'
import { validateReuseChangedPaths } from './validateReuseOwnership.mjs'

const VERSION = 'wdio-reuse-preedit/v1'
const listed = (value) => Array.isArray(value) ? value : []

export function reusePreeditPath(runDir) {
  return join(runDir, 'work', 'reuse_preedit.json')
}

function identityErrors({ task = {}, contractDigest, reuseDigest }) {
  const approval = task.plan_approval
  const errors = []
  if (approval?.approved !== true) errors.push('approved page-object reuse plan is required')
  if (task.plan_digest !== contractDigest || approval?.digest !== contractDigest) {
    errors.push('approved contract digest does not match the current contract')
  }
  if (task.plan_reuse_digest !== reuseDigest || approval?.reuse_digest !== reuseDigest) {
    errors.push('approved reuse digest does not match page_object_reuse.json; plan review is required')
  }
  return errors
}

export async function verifyReusePlan({
  runDir,
  contract,
  checkoutRoot,
  changedPaths = [],
  gitIsolation,
} = {}) {
  const reuse = await readReuseEvidence({ runDir, contract, checkoutRoot, gitIsolation })
  if (!reuse.ok) return reuse
  const paths = validateReuseChangedPaths({
    evidence: reuse.evidence,
    contract,
    changedPaths,
  })
  return { ...reuse, ok: paths.ok, errors: paths.errors }
}

export async function verifyApprovedReuse({
  runDir,
  contract,
  contractDigest,
  task,
  worktreePath,
  changedPaths = [],
} = {}) {
  const verified = await verifyReusePlan({
    runDir,
    contract,
    checkoutRoot: worktreePath,
    changedPaths,
  })
  if (!verified.ok) return verified
  const errors = identityErrors({ task, contractDigest, reuseDigest: verified.digest })
  return { ...verified, ok: errors.length === 0, errors }
}

async function currentSourceErrors(worktreePath, sourceFiles) {
  const errors = []
  for (const [path, source] of Object.entries(sourceFiles ?? {})) {
    try {
      const bytes = await readFile(join(worktreePath, path))
      const digest = createHash('sha256').update(bytes).digest('hex')
      if (digest !== source.sha256) {
        errors.push(`pre-edit source ${path} changed since page-object reuse review`)
      }
    } catch (error) {
      errors.push(`pre-edit source ${path} cannot be read: ${error.message}`)
    }
  }
  return errors
}

function expectedReceipt({ verified, contractDigest }) {
  const owners = listed(verified.evidence?.operations)
    .filter((operation) => ['extend_existing', 'new_surface'].includes(operation?.decision))
    .map((operation) => operation.ownerPath)
  return {
    version: VERSION,
    source_revision: verified.evidence.sourceRevision,
    contract_digest: contractDigest,
    reuse_digest: verified.digest,
    owner_paths: [...new Set(owners)].sort(),
  }
}

function receiptErrors(receipt, expected) {
  if (!receipt || typeof receipt !== 'object') return ['reuse_preedit.json is invalid']
  const errors = []
  for (const [key, value] of Object.entries(expected)) {
    if (JSON.stringify(receipt[key]) !== JSON.stringify(value)) {
      errors.push(`reuse_preedit.json ${key} does not match approved reuse identities`)
    }
  }
  return errors
}

async function readReceipt(path) {
  if (!await fileExists(path)) return { exists: false, value: null, errors: [] }
  const loaded = await readJsonOrFailure(path)
  if (loaded.failure) return { exists: true, value: null, errors: ['reuse_preedit.json is unreadable'] }
  return { exists: true, value: loaded.value, errors: [] }
}

export async function ensureReusePreedit({
  runDir,
  contract,
  contractDigest,
  task,
  worktreePath,
  changedPaths = [],
} = {}) {
  const verified = await verifyApprovedReuse({
    runDir,
    contract,
    contractDigest,
    task,
    worktreePath,
    changedPaths,
  })
  if (!verified.ok) return verified
  const path = reusePreeditPath(runDir)
  const expected = expectedReceipt({ verified, contractDigest })
  const receipt = await readReceipt(path)
  if (receipt.errors.length > 0) return { ...verified, ok: false, errors: receipt.errors }
  if (receipt.exists) {
    const errors = receiptErrors(receipt.value, expected)
    return { ...verified, ok: errors.length === 0, errors, receipt: receipt.value }
  }
  if (listed(changedPaths).length > 0) {
    return {
      ...verified,
      ok: false,
      errors: ['reuse_preedit.json is missing with pre-existing author changes; return to plan review and recapture evidence'],
    }
  }
  const sourceErrors = await currentSourceErrors(worktreePath, verified.sourceFiles)
  if (sourceErrors.length > 0) return { ...verified, ok: false, errors: sourceErrors }
  const value = { ...expected, verified_at: nowIso() }
  await writeJsonAtomic(path, value)
  return { ...verified, ok: true, errors: [], receipt: value }
}
