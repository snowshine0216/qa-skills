import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'

export const JOURNAL_SEGMENT_SCHEMA = 'customer-defect-triage/journal-segment/v1'

export const encodeJournalRecord = ({ writerId, sequence, recordedAt, event }) => {
  const unsigned = {
    schemaVersion: JOURNAL_SEGMENT_SCHEMA,
    writerId,
    sequence,
    recordedAt,
    event,
  }
  return { ...unsigned, checksum: sha256(canonicalJson(unsigned)) }
}

const parseObject = (line) => {
  let record
  try {
    record = JSON.parse(line)
  } catch {
    throw new Error('Journal segment line must be a single JSON object')
  }
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Journal segment line must be a single JSON object')
  }
  return record
}

export const parseJournalLine = (line) => {
  if (line.includes('\n')) throw new Error('Journal segment line must be a single JSON object')
  const record = parseObject(line)
  if (record.schemaVersion !== JOURNAL_SEGMENT_SCHEMA) {
    throw new Error('Journal segment schema version is invalid')
  }
  const { checksum, ...unsigned } = record
  if (checksum !== sha256(canonicalJson(unsigned))) {
    throw new Error('Journal segment checksum mismatch')
  }
  return record
}

export const parseJournalRecords = (text) => {
  if (!text) return []
  if (!text.endsWith('\n')) throw new Error('Journal segment line must be a single JSON object')
  return text.split('\n').filter(Boolean).map(parseJournalLine)
}

export const assertExclusiveWriter = (records, writerId) => {
  if (records.some((record) => record.writerId !== writerId)) {
    throw new Error('Segment is owned by a different writer')
  }
}
