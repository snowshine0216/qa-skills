import { describe, it, expect } from 'vitest'
import { backfillFindingIds } from '../findingBackfill.mjs'

describe('backfillFindingIds (pure)', () => {
  it('stamps finding_id on records lacking one, leaving existing ids intact', () => {
    const records = [
      { captured_at: '2026-04-23T10:00:00Z', finding: 'a' },                       // no id
      { captured_at: '2026-04-23T10:00:00Z', finding: 'b', finding_id: 'kept:1:0' }, // keep
    ]
    const out = backfillFindingIds(records, { runId: 'R' })
    expect(out[0].finding_id).toBe('backfill-R:0:0')
    expect(out[1].finding_id).toBe('kept:1:0')
  })

  it('gives two id-less records sharing a captured_at distinct ids', () => {
    const records = [
      { captured_at: '2026-04-23T10:00:00Z', finding: 'a' },
      { captured_at: '2026-04-23T10:00:00Z', finding: 'b' },
    ]
    const out = backfillFindingIds(records, { runId: 'R' })
    expect(out[0].finding_id).not.toBe(out[1].finding_id)
  })

  it('namespaces back-filled ids distinctly from QPO AF-*', () => {
    const out = backfillFindingIds([{ captured_at: 't', finding: 'a' }], { runId: 'R' })
    expect(out[0].finding_id.startsWith('AF-')).toBe(false)
    expect(out[0].finding_id.startsWith('backfill-')).toBe(true)
  })

  it('does not mutate the input array or its records', () => {
    const records = [{ captured_at: 't', finding: 'a' }]
    const out = backfillFindingIds(records, { runId: 'R' })
    expect(records[0].finding_id).toBeUndefined()
    expect(out).not.toBe(records)
  })
})
