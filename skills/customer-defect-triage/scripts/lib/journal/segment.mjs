import { dirname } from 'node:path'
import { sha256 } from '../sha256.mjs'
import { guardedResolve, readText, withFsDeps } from './io.mjs'
import { assertExclusiveWriter, encodeJournalRecord, parseJournalRecords } from './record.mjs'

export const toHighWaterMark = ({ path, writerId, byteLength, lineCount, checksum }) => ({
  path, writerId, byteLength, lineCount, checksum,
})

export const snapshotSegment = async (path, deps) => {
  const resolved = guardedResolve(path)
  const text = await readText(resolved, deps) ?? ''
  const records = parseJournalRecords(text)
  return {
    path,
    writerId: records[0]?.writerId ?? null,
    byteLength: Buffer.byteLength(text, 'utf8'),
    lineCount: records.length,
    checksum: sha256(text),
    records,
  }
}

export async function appendJournalSegment({ path, writerId, event, deps } = {}) {
  const io = withFsDeps(deps)
  const resolved = guardedResolve(path)
  await io.mkdir(dirname(resolved), { recursive: true })
  const existing = await snapshotSegment(path, io)
  assertExclusiveWriter(existing.records, writerId)
  const record = encodeJournalRecord({
    writerId,
    sequence: existing.lineCount + 1,
    recordedAt: io.now(),
    event,
  })
  const handle = await io.open(resolved, 'a')
  try {
    await handle.write(`${JSON.stringify(record)}\n`)
    await io.fsync(handle)
  } finally {
    await handle.close()
  }
  return { record, highWaterMark: toHighWaterMark(await snapshotSegment(path, io)) }
}
