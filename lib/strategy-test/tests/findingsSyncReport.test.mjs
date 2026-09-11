import { describe, it, expect } from 'vitest'
import {
  distinctPromotedFindingIds,
  skippedByReasonExcluding,
  buildSyncReport,
} from '../findingsSyncReport.mjs'

describe('distinctPromotedFindingIds', () => {
  it('counts distinct finding_ids with promoted_at and does not double-count', () => {
    const ids = distinctPromotedFindingIds([
      { finding_id: 'f-1', promoted_at: 't' },
      { finding_id: 'f-1', promoted_at: 't' },
      { finding_id: 'f-2' },
      { finding_id: 'f-3', promoted_at: 't' },
    ], ['f-3', 'f-4'])
    expect([...ids].sort()).toEqual(['f-1', 'f-3', 'f-4'])
  })
})

describe('skippedByReasonExcluding', () => {
  it('does not relabel already-promoted ids as skipped novelty failures', () => {
    const skipped = skippedByReasonExcluding([
      { finding_id: 'f-1', reason: 'not_non_obvious' },
      { finding_id: 'f-2', reason: 'not_non_obvious' },
      { finding_id: 'f-3', reason: 'not_durable' },
    ], new Set(['f-1']))
    expect(skipped).toEqual({
      not_non_obvious: ['f-2'],
      not_durable: ['f-3'],
    })
  })
})

describe('buildSyncReport', () => {
  it('keeps promoted_count as this-call latest-sync and cumulative as the union', () => {
    const report = buildSyncReport({
      plan: {
        promotedFindings: ['f-2'],
        skippedFindings: [
          { finding_id: 'f-1', reason: 'not_non_obvious' },
          { finding_id: 'f-3', reason: 'not_durable' },
        ],
        forcePromoted: [],
      },
      all: [
        { finding_id: 'f-1', promoted_at: 't', proposed_destination: 'a.md', synced_at: 't' },
        { finding_id: 'f-2', proposed_destination: 'b.md' },
        { finding_id: 'f-3', proposed_destination: 'c.md' },
      ],
    })
    expect(report.promoted_count).toBe(1)
    expect(report.latest_sync_promoted_count).toBe(1)
    expect(report.cumulative_promoted_count).toBe(2)
    expect(report.already_promoted).toEqual(['f-1'])
    expect(report.skipped_by_reason).toEqual({ not_durable: ['f-3'] })
    expect(report.skipped_count).toBe(1)
  })
})
