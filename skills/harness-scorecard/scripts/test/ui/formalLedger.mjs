// Test helper: an in-memory ledger of the formal fixture records (readFormal over a temp copy) with their
// receipts and an ok usage receipt.
import { rmSync } from 'node:fs'
import { readFormal } from '../../lib/readers/formal/index.mjs'
import { READ_AT, formalRoot, outputOf, registryDirOf } from '../readers/formal/fixtureRoot.mjs'

export const formalLedger = (extraRows = []) => {
  const root = formalRoot()
  try {
    const out = readFormal({ outputRoot: outputOf(root), registryDir: registryDirOf(root), readAt: READ_AT })
    const usage = { sourceId: 'usage', status: 'ok', startedAt: READ_AT, finishedAt: READ_AT, itemsRead: 0, itemsExpected: null, quarantined: [], warnings: [], error: null }
    const rows = [...out.rows, ...extraRows].map((r) => ({ ...r, corrections: [], verdictOverride: null }))
    return { rows, receipts: [...out.receipts, usage] }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
