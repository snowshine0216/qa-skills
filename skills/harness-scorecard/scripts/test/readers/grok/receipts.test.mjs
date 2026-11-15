import { describe, expect, it } from 'vitest'
import { buildReceipts } from '../../../lib/readers/grok/receipts.mjs'

const summaryReceipt = (warnings) =>
  buildReceipts({ parsed: [], quarantine: [], warnings, dayCounts: [], startedAt: 't0', finishedAt: 't1' })
    .find((r) => r.sourceId === 'grok-summary-json')

describe('buildReceipts (pure)', () => {
  it('keeps handled notes (page revisions, wildcard TC ids) as warnings without marking the source partial', () => {
    const r = summaryReceipt([
      { ref: 'a.html', reason: 'TRIAGE_REVISED_ON_PAGE', detail: 'TC1' },
      { ref: 'b.html', reason: 'WILDCARD_TC_ID', value: 'TC9_*' },
    ])
    expect(r.status).toBe('ok')
    expect(r.warnings).toHaveLength(2)
  })

  it('a real inconsistency (job-count mismatch, conflicting duplicate) still marks it partial', () => {
    expect(summaryReceipt([{ ref: 'a.json', reason: 'DISTINCT_FAILED_JOBS_MISMATCH', expected: 2, actual: 1 }]).status).toBe('partial')
    expect(summaryReceipt([{ ref: 'a.html', reason: 'DUPLICATE_TC_CONFLICT', value: 'TC1' }]).status).toBe('partial')
  })

  it('a hand file without verdicts is listed on the hand-report receipt and does not mark it partial', () => {
    const receipts = buildReceipts({ parsed: [], quarantine: [], warnings: [{ ref: 'a/HAND-REPORT.md', reason: 'NO_HAND_VERDICTS' }], dayCounts: [], startedAt: 't0', finishedAt: 't1' })
    const hand = receipts.find((r) => r.sourceId === 'grok-hand-report')
    expect(hand).toMatchObject({ status: 'ok', warnings: [{ ref: 'a/HAND-REPORT.md', reason: 'NO_HAND_VERDICTS' }] })
    expect(receipts.find((r) => r.sourceId === 'grok-summary-json').warnings).toEqual([])
  })
})
