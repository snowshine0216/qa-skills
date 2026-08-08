import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, readFile, rename } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { preflightDurableJsonl } from './durableJsonl.mjs'
import { createJourneyJournal, validateJourneyEvents } from './journeyJournal.mjs'
import { writeDurableAtomic } from './durableAtomic.mjs'
import {
  assertTrustedPrefix,
  completeRepairOperation,
  prepareRepairOperation,
  readPendingRepairOperation,
  selectJournalForResume,
} from './reviewJournalRepairOperation.mjs'
const committedRows = bytes => {
  const rows = []
  let start = 0
  for (let end = bytes.indexOf(0x0a, start); end >= 0; end = bytes.indexOf(0x0a, start)) {
    rows.push({ bytes: bytes.subarray(start, end), offset: start })
    start = end + 1
  }
  return rows
}
const tailOffset = bytes => bytes.lastIndexOf(0x0a) + 1
const tailDiagnostics = bytes => ({
  code: 'JOURNAL_TORN_TAIL',
  type: 'unterminated-tail',
  first_invalid_record: committedRows(bytes).length,
  byte_offset: tailOffset(bytes),
  boundary: 'unterminated-tail',
})
export class JournalIntegrityError extends Error {
  constructor(message, { cause, diagnostics, quarantinePath } = {}) {
    super(message, { cause })
    this.name = 'JournalIntegrityError'
    this.code = 'JOURNAL_INTEGRITY_ERROR'
    this.diagnostics = diagnostics
    this.quarantinePath = quarantinePath
  }
}
const committedError = (cause, index, byteOffset) => new JournalIntegrityError(
  `Journal repair failed closed: ${cause.message}`,
  { cause, diagnostics: {
    code: 'JOURNAL_COMMITTED_RECORD', type: 'committed-record',
    first_invalid_record: index, record_index: index, byte_offset: byteOffset, boundary: 'committed-record',
  } },
)
const inspectCommitted = bytes => committedRows(bytes).reduce((events, row, index) => {
  let event
  try { event = JSON.parse(row.bytes.toString('utf8')) } catch { throw committedError(new Error('Invalid committed JSON'), index, row.offset) }
  try { validateJourneyEvents([...events, event]) } catch (error) { throw committedError(error, error.record_index ?? index, row.offset) }
  return [...events, event]
}, [])
const syncDirectory = async path => {
  const handle = await open(path, 'r')
  try { await handle.sync() } finally { await handle.close() }
}
const writeDurableBytes = async (path, bytes) => {
  await mkdir(dirname(path), { recursive: true })
  const handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
  try {
    await handle.writeFile(bytes)
    await handle.sync()
  } finally {
    await handle.close()
  }
  await syncDirectory(dirname(path))
  const persisted = await readFile(path)
  if (!persisted.equals(bytes)) throw new Error(`Durable write validation failed for ${path}`)
}
const quarantine = async ({ quarantineRoot, name, bytes }) => {
  const quarantinePath = join(quarantineRoot, name)
  await writeDurableBytes(quarantinePath, bytes)
  return quarantinePath
}
const replaceWithValidatedPrefix = async ({ journalPath, bytes }) => {
  const temporaryPath = join(dirname(journalPath), `.${basename(journalPath)}.repair-${randomUUID()}.tmp`)
  await writeDurableBytes(temporaryPath, bytes)
  await rename(temporaryPath, journalPath)
  await syncDirectory(dirname(journalPath))
  const restored = await readFile(journalPath)
  if (!restored.equals(bytes)) throw new Error(`Journal replacement validation failed for ${journalPath}`)
}
const runReconciliation = async ({ result, reconcileReservations, reconcileFeedback, rebuildProjection, appendRecovery }) => {
  const reservations = await reconcileReservations?.(result) ?? { recovered: 0 }
  const feedback = await reconcileFeedback?.(result) ?? { recovered: 0 }
  const projection = await rebuildProjection?.(result) ?? null
  const recoveryEvent = await appendRecovery?.(result) ?? null
  return { ...result, reconciliation: { reservations, feedback }, projection, recovery_event: recoveryEvent }
}
const writeReport = async (path, result) => {
  if (!path) return
  const report = { schema_version: 1, mode: result.mode, repaired_path: result.restoredPath,
    original_quarantine_path: result.original_quarantine_path, suffix_quarantine_path: result.suffix_quarantine_path,
    diagnostics: result.diagnostics, reconciliation: result.reconciliation,
    recovery_event_id: result.recovery_event?.event_id ?? null }
  await writeDurableAtomic(path, `${JSON.stringify(report, null, 2)}\n`)
}
const pendingOperation = async ({ operationPath, journalPath }) => {
  try {
    return await readPendingRepairOperation({ operationPath, journalPath, validateCandidate: candidate => {
      if (tailOffset(candidate) < candidate.length) throw new Error('Journal repair candidate has a torn tail')
      inspectCommitted(candidate)
    } })
  } catch (error) {
    if (error instanceof JournalIntegrityError) throw error
    throw new JournalIntegrityError(error.message, { cause: error })
  }
}
const prepareOperation = async ({ operationPath, journalPath, quarantineRoot, now, mode, candidate,
  originalQuarantinePath, suffixQuarantinePath, diagnostics }) => {
  return prepareRepairOperation({
    operationPath, journalPath, mode, candidate, originalQuarantinePath, suffixQuarantinePath, diagnostics,
    persistCandidate: bytes => quarantine({ quarantineRoot, name: `${now()}-candidate.jsonl`, bytes }),
  })
}
const baseForOperation = (operation, journal) => ({
  mode: operation.mode,
  recovery_event_id: operation.recovery_event_id,
  restoredPath: operation.journal_path,
  quarantinePath: operation.suffix_quarantine_path,
  original_quarantine_path: operation.original_quarantine_path,
  suffix_quarantine_path: operation.suffix_quarantine_path,
  diagnostics: { ...operation.diagnostics, records: journal.length },
})
const resumeOperation = async ({ pending, journalPath, afterJournalRestored }) => {
  const selected = await selectJournalForResume(pending)
  if (selected.restore) {
    await replaceWithValidatedPrefix({ journalPath, bytes: selected.bytes })
    await afterJournalRestored?.()
  }
  const journal = await preflightDurableJsonl(journalPath, { safeRoot: dirname(journalPath) })
  validateJourneyEvents(journal)
  return { base: baseForOperation(pending.operation, journal), operation: pending.operation }
}

const prepareRepair = async ({ journalPath, quarantineRoot, replacementPath, operationPath, now, afterJournalRestored }) => {
  const bytes = await readFile(journalPath)
  const hasTail = tailOffset(bytes) < bytes.length
  let replacement = null
  let originalQuarantinePath = null
  try {
    inspectCommitted(bytes)
  } catch (error) {
    const quarantinePath = await quarantine({ quarantineRoot, name: `${now()}-invalid.jsonl`, bytes })
    if (replacementPath) {
      replacement = await readFile(replacementPath)
      if (tailOffset(replacement) < replacement.length) throw new JournalIntegrityError('Validated replacement has a torn tail', { quarantinePath })
      inspectCommitted(replacement)
      assertTrustedPrefix(replacement, bytes.subarray(0, error.diagnostics?.byte_offset ?? 0))
      originalQuarantinePath = quarantinePath
    } else {
    throw new JournalIntegrityError(error.message, {
      cause: error.cause ?? error,
      diagnostics: error.diagnostics,
      quarantinePath,
    })
    }
  }
  originalQuarantinePath ??= hasTail
    ? await quarantine({ quarantineRoot, name: `${now()}-original.jsonl`, bytes })
    : null
  const suffixQuarantinePath = hasTail
    ? await quarantine({ quarantineRoot, name: `${now()}-suffix.jsonl`, bytes: bytes.subarray(tailOffset(bytes)) })
    : null
  const candidate = replacement ?? bytes.subarray(0, hasTail ? tailOffset(bytes) : bytes.length)
  const mode = replacement ? 'validated-replacement' : hasTail ? 'quarantined-tail' : 'clean'
  const diagnostics = { ...(hasTail && !replacement ? tailDiagnostics(bytes) : {}) }
  const operation = mode === 'clean' ? null : await prepareOperation({
    operationPath, journalPath, quarantineRoot, now, mode, candidate,
    originalQuarantinePath, suffixQuarantinePath, diagnostics,
  })
  if (operation) {
    await replaceWithValidatedPrefix({ journalPath, bytes: candidate })
    await afterJournalRestored?.()
  }
  const journal = await preflightDurableJsonl(journalPath, { safeRoot: dirname(journalPath) })
  validateJourneyEvents(journal)
  return { operation, base: {
    mode,
    recovery_event_id: operation?.recovery_event_id ?? null,
    restoredPath: journalPath,
    quarantinePath: suffixQuarantinePath,
    original_quarantine_path: originalQuarantinePath,
    suffix_quarantine_path: suffixQuarantinePath,
    diagnostics: { records: journal.length, ...diagnostics },
  } }
}

export const repairJournal = async ({ journal, journalPath, quarantineRoot, replacementPath, reportPath, operationPath,
  afterJournalRestored, now = () => Date.now(), reconcileReservations, reconcileFeedback, rebuildProjection, appendRecovery }) => {
  const exclusiveJournal = journal ?? createJourneyJournal(dirname(journalPath))
  const { base, operation } = await exclusiveJournal.withExclusiveAccess(async () => {
    const pending = await pendingOperation({ operationPath, journalPath })
    return pending
      ? resumeOperation({ pending, journalPath, afterJournalRestored })
      : prepareRepair({ journalPath, quarantineRoot, replacementPath, operationPath, now, afterJournalRestored })
  })
  const result = await runReconciliation({ result: base, reconcileReservations, reconcileFeedback, rebuildProjection, appendRecovery })
  await writeReport(reportPath, result)
  await completeRepairOperation({ operationPath, operation })
  return result
}
