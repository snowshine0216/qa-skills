import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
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
  { cause, diagnostics: { record_index: index, byte_offset: byteOffset, boundary: 'committed-record' } },
)

const inspectCommitted = bytes => committedRows(bytes).reduce((events, row, index) => {
  let event
  try { event = JSON.parse(row.bytes.toString('utf8')) } catch { throw committedError(new Error('Invalid committed JSON'), index, row.offset) }
  try { validateJourneyEvents([...events, event]) } catch (error) { throw committedError(error, error.record_index ?? index, row.offset) }
  return [...events, event]
}, [])

const quarantine = async ({ quarantineRoot, name, bytes }) => {
  const quarantinePath = join(quarantineRoot, name)
  await mkdir(quarantineRoot, { recursive: true })
  await writeFile(quarantinePath, bytes)
  return quarantinePath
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
  const quarantinePath = hasTail
    ? await quarantine({ quarantineRoot, name: `${now()}-tail.jsonl`, bytes: bytes.subarray(tailOffset(bytes)) })
    : null
  const journal = await preflightDurableJsonl(journalPath, { safeRoot: dirname(journalPath) })
  return {
    mode: hasTail ? 'quarantined-tail' : 'clean',
    restoredPath: journalPath,
    quarantinePath,
    diagnostics: { records: journal.length, ...(hasTail ? tailDiagnostics(bytes) : {}) },
  }
}
