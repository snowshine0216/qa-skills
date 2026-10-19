import { assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { failedRead } from './project.mjs'

// The store refuses secret-looking content (UNSAFE_CONTENT). Each source is
// screened with that same scanner before anything is written, so one unsafe
// record withholds only its source, behind a visible gap and a failed receipt.
const WITHHELD_ACTION = 'Content the store scanner refuses was found; nothing from this source was saved. ' +
  'Check the listed records at the source, then re-run collect.'

function isUnsafe(value) {
  try {
    assertSafeContent(value)
    return false
  } catch (error) {
    if (error.message === 'UNSAFE_CONTENT') return true
    throw error
  }
}

// The exact shape the store scans (evidence/records.mjs appendRecord).
const storeScanShape = (record, { actor, recordedAt }) => ({ sourceKey: record.sourceKey, actor, recordedAt, payload: record.payload })

const unsafeEvents = (eventRecords, envelope) => eventRecords
  .filter(record => isUnsafe(storeScanShape(record, envelope)))
  .map(record => ({ kind: 'source-event', key: record.sourceKey }))

const unsafeMembers = read => read.observed
  .filter(member => isUnsafe({ ...member, ...read.memberUpdates[member.issueId] }))
  .map(member => ({ kind: 'inventory-member', key: member.issueId }))

export const unsafeContentOf = (eventRecords, read, envelope) => [...unsafeEvents(eventRecords, envelope), ...unsafeMembers(read)]

export const withheldRead = (read, unsafe) => failedRead(read, { code: 'unsafe-content', records: unsafe, action: WITHHELD_ACTION })
