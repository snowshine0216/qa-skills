// Grok bot receipts → session stamps and readings for the usage source (SPEC-stage-2-receipts §4.4).
// A receipt stands in for a stamp: skill `grok-<bot>-bot`, run dir = its report folder, and the
// folder's report day instead of times. The scorecard never runs `grok usage` itself, so a Grok
// session with no receipt and no cached reading has no reader (NO_READER).
import { settleReading } from './cache.mjs'
import { readGrokUsage } from './grok.mjs'

// The bot text writes `<bot>-unknown.json` when GROK_SESSION_ID was unset: no session to read.
const UNKNOWN_SESSION = 'unknown'

export const receiptStamps = (receipts) => receipts
  .filter((r) => r.sessionId !== UNKNOWN_SESSION)
  .map((r) => ({ skill: `grok-${r.bot}-bot`, runtime: 'grok', sessionId: r.sessionId, startedAt: null, endedAt: null, runDir: r.folderRef, reportDay: r.reportDay, receipt: r }))

export const unknownSessionFolders = (receipts) =>
  [...new Set(receipts.filter((r) => r.sessionId === UNKNOWN_SESSION).map((r) => r.folderRef))].sort()

const readingOf = (receipt, readAt) =>
  readGrokUsage({ sessionId: receipt.sessionId, ...(receipt.isError ? { error: receipt.error } : { json: receipt.json }), readAt })

const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
// Undated folders sort before every dated one.
const byReportDayThenPath = (a, b) => compareText(a.reportDay ?? '', b.reportDay ?? '') || compareText(a.ref, b.ref)

// Several receipts for one session (a resumed session read again): receipts never change, so the
// newest one (by report day, then path) wins outright, whatever its status (Stage 2 notes, re-read rules).
const receiptReading = (stamps, readAt) => {
  const newest = stamps.map((s) => s.receipt).filter(Boolean).sort(byReportDayThenPath).at(-1)
  return newest ? readingOf(newest, readAt) : null
}

// → { reading | null, from: 'receipt' | 'cache' | 'none' }
export const readGrokSession = ({ sessionId, stamps }, { cacheDir, readAt }) => {
  const { reading, from } = settleReading({ cacheDir, runtime: 'grok', sessionId, fresh: receiptReading(stamps, readAt) })
  return { reading, from: from === 'log' ? 'receipt' : from }
}
