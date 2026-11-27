// readUsage: the session stamps under output/ (SPEC-records-only, T41). Stamps are not logs: the usage source
// reads no session log and writes no row. Every cost and time number comes from the `task-metric` rows; the
// stored session-usage and run-cost rows are retired as one family (collector/families.mjs). The receipt counts
// the stamps read and quarantines the invalid ones. I/O edge: the stamps are read-only.
import { readStamps } from './stamps.mjs'

export const SOURCE_ID = 'usage'

const receiptOf = ({ startedAt, itemsRead, quarantine }) => ({
  sourceId: SOURCE_ID, status: quarantine.length ? 'partial' : 'ok', startedAt, finishedAt: new Date().toISOString(),
  itemsRead, itemsExpected: null, quarantined: quarantine, warnings: [], error: null,
})

export const readUsage = async ({ outputRoot }) => {
  const startedAt = new Date().toISOString()
  const { stamps, quarantine } = readStamps(outputRoot)
  return { rows: [], quarantine, receipts: [receiptOf({ startedAt, itemsRead: stamps.length, quarantine })], notes: { stamps: stamps.length } }
}
