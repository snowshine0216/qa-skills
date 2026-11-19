// The owner's note on a unit (SPEC-unit-details §2.1): a corrections.jsonl line with field `note`.
// It is kept apart from the answers, so it never changes a fact, a verdict, `corrected` or a number.
import { describe, expect, it } from 'vitest'
import { applyCorrections, validateCorrection } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { SKILL_METRICS } from '../../lib/metrics/skills.mjs'

const note = (over = {}) => ({ id: 'n-1', rowId: 'verify:BCIN-1', field: 'note', note: 'Blocked by the VPN, not the product', actor: 'owner', at: '2026-11-18T10:00:00.000Z', ...over })
const verify = { id: 'verify:BCIN-1', lane: 'verify', date: '2026-11-12', facts: { label: 'block', eligible: true, featureKeys: [] } }

describe('validateCorrection for a note', () => {
  it('a note needs its text (no reason), at most 2,000 characters', () => {
    expect(validateCorrection(note()).ok).toBe(true)
    expect(validateCorrection(note({ note: '  ' })).errors).toEqual([{ field: 'note', code: 'REQUIRED' }])
    expect(validateCorrection(note({ note: 'x'.repeat(2001) })).errors).toEqual([{ field: 'note', code: 'TOO_LONG' }])
    expect(validateCorrection(note({ note: undefined })).ok).toBe(false)
  })
})

describe('applyCorrections with notes', () => {
  it('a note lands on row.notes (oldest first) and never in row.corrections or the facts', () => {
    const [row] = applyCorrections([verify], [note({ id: 'n-2', note: 'second', at: '2026-11-18T11:00:00.000Z' }), note()])
    expect(row.notes).toEqual([{ id: 'n-1', note: 'Blocked by the VPN, not the product', at: '2026-11-18T10:00:00.000Z' }, { id: 'n-2', note: 'second', at: '2026-11-18T11:00:00.000Z' }])
    expect(row.corrections).toBeUndefined()
    expect(row.facts).toEqual(verify.facts)
  })
  it('a row with an answer and a note keeps both apart, and the row before corrections stays reachable', () => {
    const answer = { id: 'c-1', rowId: 'verify:BCIN-1', field: 'facts.label', from: null, to: 'pass', reason: 'x', actor: 'owner', at: '2026-11-18T09:00:00.000Z' }
    const [row] = applyCorrections([verify], [answer, note()])
    expect(row.corrections.map((c) => c.id)).toEqual(['c-1'])
    expect(row.notes.map((n) => n.id)).toEqual(['n-1'])
    expect(row.facts.label).toBe('pass')
    expect(row.base).toBe(verify)
  })
  it('a note never moves a number: k, n, pending and corrected are the same with or without it', () => {
    const ctx = { sources: new Map([['jira', { status: 'ok' }]]), asOf: '2026-11-18' }
    const pick = (r) => [r.k, r.n, r.pending, r.corrected]
    expect(pick(SKILL_METRICS['verify.fallback'](applyCorrections([verify], [note()]), ctx))).toEqual(pick(SKILL_METRICS['verify.fallback']([verify], ctx)))
    expect(SKILL_METRICS['verify.fallback'](applyCorrections([verify], [note()]), ctx).corrected).toBe(0)
  })
})
