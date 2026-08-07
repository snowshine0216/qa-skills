import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, readFile, rename } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { preflightDurableJsonl } from './durableJsonl.mjs'
import { validateJourneyEvents } from './journeyJournal.mjs'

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

export const repairJournal = async ({ journalPath, quarantineRoot, now = () => Date.now() }) => {
  const bytes = await readFile(journalPath)
  const hasTail = tailOffset(bytes) < bytes.length
  try {
    inspectCommitted(bytes)
  } catch (error) {
    const quarantinePath = await quarantine({
      quarantineRoot, name: `${now()}-invalid.jsonl`, bytes,
    })
    throw new JournalIntegrityError(error.message, {
      cause: error.cause ?? error,
      diagnostics: error.diagnostics,
      quarantinePath,
    })
  }
  const originalQuarantinePath = hasTail
    ? await quarantine({ quarantineRoot, name: `${now()}-original.jsonl`, bytes })
    : null
  const suffixQuarantinePath = hasTail
    ? await quarantine({ quarantineRoot, name: `${now()}-suffix.jsonl`, bytes: bytes.subarray(tailOffset(bytes)) })
    : null
  if (hasTail) await replaceWithValidatedPrefix({ journalPath, bytes: bytes.subarray(0, tailOffset(bytes)) })
  const journal = await preflightDurableJsonl(journalPath, { safeRoot: dirname(journalPath) })
  return {
    mode: hasTail ? 'quarantined-tail' : 'clean',
    restoredPath: journalPath,
    quarantinePath: suffixQuarantinePath,
    original_quarantine_path: originalQuarantinePath,
    suffix_quarantine_path: suffixQuarantinePath,
    diagnostics: { records: journal.length, ...(hasTail ? tailDiagnostics(bytes) : {}) },
  }
}
