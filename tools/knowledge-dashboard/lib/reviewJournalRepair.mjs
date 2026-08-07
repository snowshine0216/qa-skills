import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { preflightDurableJsonl, readDurableJsonl } from './durableJsonl.mjs'
import { validateJourneyEvents } from './journeyJournal.mjs'

const boundary = bytes => ({ first_invalid_record: completeRows(bytes).length, byte_offset: bytes.lastIndexOf(0x0a) + 1, boundary: 'unterminated-tail' })
const completeRows = bytes => bytes.subarray(0, bytes.lastIndexOf(0x0a) + 1).toString('utf8').trimEnd().split('\n').filter(Boolean)
const inspectCommitted = bytes => {
  const rows = completeRows(bytes)
  const events = rows.map((row, index) => { try { return JSON.parse(row) } catch { throw Object.assign(new Error('Invalid committed JSON'), { record_index: index }) } })
  try { validateJourneyEvents(events) } catch (error) { throw Object.assign(error, { record_index: error.record_index ?? 0 }) }
  return events
}
const recordOffset = (bytes, index) => completeRows(bytes).slice(0, index).reduce((offset, row) => offset + Buffer.byteLength(row) + 1, 0)

export const repairJournal = async ({ journalPath, quarantineRoot, now = () => Date.now() }) => {
  const bytes = await readFile(journalPath)
  const tailOffset = bytes.lastIndexOf(0x0a) + 1
  const hasTail = tailOffset < bytes.length
  let quarantinePath = null
  if (hasTail) {
    quarantinePath = join(quarantineRoot, `${now()}-tail.jsonl`)
    await mkdir(quarantineRoot, { recursive: true })
    await writeFile(quarantinePath, bytes.subarray(tailOffset))
  }
  try {
    inspectCommitted(bytes)
    const journal = await preflightDurableJsonl(journalPath, { safeRoot: dirname(journalPath) })
    return { mode: hasTail ? 'quarantined-tail' : 'clean', restoredPath: journalPath, quarantinePath, diagnostics: { records: journal.length, ...(hasTail ? boundary(bytes) : {}) } }
  } catch (error) {
    quarantinePath ??= join(quarantineRoot, `${now()}-invalid.jsonl`)
    await mkdir(quarantineRoot, { recursive: true })
    try { await copyFile(journalPath, quarantinePath) } catch {}
    try { await readDurableJsonl(journalPath, { safeRoot: dirname(journalPath) }) } catch (readError) {
      const index = error.record_index ?? 0
      throw Object.assign(new Error(`Journal repair failed closed: ${readError.message}`), { cause: readError, quarantinePath, diagnostics: { record_index: index, byte_offset: recordOffset(bytes, index), boundary: 'committed-record' } })
    }
    return { mode: 'quarantined-tail', restoredPath: journalPath, quarantinePath, diagnostics: { error: error.message } }
  }
}
