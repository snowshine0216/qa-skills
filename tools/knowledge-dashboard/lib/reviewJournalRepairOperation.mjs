import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { writeDurableAtomic } from './durableAtomic.mjs'

const bytesDigest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const recoveryEventId = ({ mode, journalPath, candidateDigest, originalDigest, suffixQuarantinePath }) => (
  `journal:repair:${createHash('sha256').update([
    mode, resolve(journalPath), candidateDigest, originalDigest ?? '', suffixQuarantinePath ?? '',
  ].join('\n')).digest('hex')}`
)

export const assertTrustedPrefix = (candidate, trustedPrefix) => {
  if (!candidate.length) throw new Error('Validated replacement cannot be an empty replacement')
  if (!candidate.subarray(0, trustedPrefix.length).equals(trustedPrefix)) {
    throw new Error('Validated replacement must preserve the trusted prefix')
  }
  return candidate
}

const readOperation = async operationPath => {
  if (!operationPath) return null
  try { return JSON.parse(await readFile(operationPath, 'utf8')) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw new Error(`Cannot read journal repair operation: ${error.message}`, { cause: error })
  }
}

export const readPendingRepairOperation = async ({ operationPath, journalPath, validateCandidate }) => {
  const operation = await readOperation(operationPath)
  if (!operation || operation.status === 'completed') return null
  if (operation.schema_version !== 1 || operation.status !== 'prepared'
    || !/^journal:repair:[a-f0-9]{64}$/.test(operation.recovery_event_id ?? '')
    || !/^sha256:[a-f0-9]{64}$/.test(operation.candidate_digest ?? '')
    || (operation.original_quarantine_path && !/^sha256:[a-f0-9]{64}$/.test(operation.original_journal_digest ?? ''))
    || resolve(operation.journal_path) !== resolve(journalPath)) {
    throw new Error('Journal repair operation is invalid or targets another journal')
  }
  const candidate = await readFile(operation.candidate_path)
  if (bytesDigest(candidate) !== operation.candidate_digest) throw new Error('Journal repair candidate digest does not match the prepared operation')
  if (operation.original_quarantine_path
    && bytesDigest(await readFile(operation.original_quarantine_path)) !== operation.original_journal_digest) {
    throw new Error('Journal repair original quarantine digest does not match the prepared operation')
  }
  validateCandidate(candidate)
  return { operation, candidate }
}

export const prepareRepairOperation = async ({ operationPath, journalPath, mode, candidate,
  originalQuarantinePath, suffixQuarantinePath, diagnostics, persistCandidate }) => {
  const candidatePath = await persistCandidate(candidate)
  const candidateDigest = bytesDigest(candidate)
  const originalDigest = originalQuarantinePath ? bytesDigest(await readFile(originalQuarantinePath)) : null
  const operation = {
    schema_version: 1, status: 'prepared', mode, journal_path: resolve(journalPath), candidate_path: candidatePath,
    original_quarantine_path: originalQuarantinePath, suffix_quarantine_path: suffixQuarantinePath, diagnostics,
    candidate_digest: candidateDigest, original_journal_digest: originalDigest,
    recovery_event_id: recoveryEventId({ mode, journalPath, candidateDigest, originalDigest, suffixQuarantinePath }),
  }
  if (operationPath) await writeDurableAtomic(operationPath, `${JSON.stringify(operation, null, 2)}\n`)
  return operation
}

export const selectJournalForResume = async ({ operation, candidate }) => {
  const live = await readFile(operation.journal_path)
  const extendsCandidate = live.length >= candidate.length && live.subarray(0, candidate.length).equals(candidate)
  if (extendsCandidate) return Object.freeze({ bytes: live, restore: false })
  if (bytesDigest(live) === operation.original_journal_digest) return Object.freeze({ bytes: candidate, restore: true })
  throw new Error('Live journal is neither the prepared candidate nor the hash-bound original journal')
}

export const completeRepairOperation = async ({ operationPath, operation }) => {
  if (!operationPath || !operation) return
  await writeDurableAtomic(operationPath, `${JSON.stringify({
    ...operation, status: 'completed',
  }, null, 2)}\n`)
}
