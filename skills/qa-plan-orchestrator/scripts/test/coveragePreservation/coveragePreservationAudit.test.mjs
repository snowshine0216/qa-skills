import { describe, it, expect } from 'vitest'
import { validateAuditSidecar, auditedRemovals, AUDIT_DISPOSITIONS, formatMergesThisRoundSection } from '../../lib/coveragePreservation/coveragePreservationAudit.mjs'

describe('validateAuditSidecar', () => {
  it('accepts a well-formed merged-into entry', () => {
    const s = { round: 2, removed: [{ removed_title: 'A', disposition: 'merged-into', target_title: 'B', reason: 'union of steps' }] }
    expect(validateAuditSidecar(s)).toEqual({ ok: true, failures: [] })
  })
  it('requires target_title null for out-of-scope', () => {
    const s = { round: 2, removed: [{ removed_title: 'A', disposition: 'out-of-scope', target_title: 'B', reason: 'REJECT' }] }
    const r = validateAuditSidecar(s)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/out-of-scope.*target_title.*null/)
  })
  it('rejects an unknown disposition', () => {
    const s = { round: 1, removed: [{ removed_title: 'A', disposition: 'dropped', target_title: null, reason: 'x' }] }
    expect(validateAuditSidecar(s).ok).toBe(false)
  })
  it('auditedRemovals indexes by removed_title', () => {
    const s = { round: 1, removed: [{ removed_title: 'A', disposition: 'superseded-by', target_title: 'C', reason: 'r' }] }
    expect(auditedRemovals(s).get('A').target_title).toBe('C')
  })

  it('auditedRemovals ignores a null row instead of throwing', () => {
    expect(() => auditedRemovals({ round: 1, removed: [null] })).not.toThrow()
    expect(auditedRemovals({ round: 1, removed: [null] }).size).toBe(0)
  })

  it('auditedRemovals ignores rows missing removed_title', () => {
    const s = { round: 1, removed: [{ disposition: 'merged-into', target_title: 'B', reason: 'r' }] }
    expect(auditedRemovals(s).size).toBe(0)
  })

  it('auditedRemovals returns an empty map for an empty removed array', () => {
    expect(auditedRemovals({ round: 1, removed: [] }).size).toBe(0)
  })

  it('auditedRemovals returns an empty map when removed key is absent', () => {
    expect(auditedRemovals({ round: 1 }).size).toBe(0)
  })

  it('auditedRemovals still indexes well-formed rows alongside malformed ones', () => {
    const s = { round: 1, removed: [null, { removed_title: 'A', disposition: 'merged-into', target_title: 'B', reason: 'r' }, {}] }
    const result = auditedRemovals(s)
    expect(result.size).toBe(1)
    expect(result.get('A').target_title).toBe('B')
  })
})

// Task 3.4b: phase 5b reconciliation surfaces the round's merges to the
// operator (spec §4 / CONTEXT.md). Pure renderer — no fs, no console.
describe('formatMergesThisRoundSection', () => {
  it('renders one "removed_title → disposition → target_title" line per row, under a "Merges this round" heading', () => {
    const sidecar = {
      round: 2,
      removed: [
        { removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: 'Sort ascending on metric', reason: 'union of steps' },
        { removed_title: 'Legacy export dialog', disposition: 'superseded-by', target_title: 'Export via toolbar', reason: 'redesigned flow' },
      ],
    }
    const section = formatMergesThisRoundSection(sidecar)
    expect(section).toMatch(/^## Merges this round$/m)
    expect(section).toContain('Sort descending on metric → merged-into → Sort ascending on metric')
    expect(section).toContain('Legacy export dialog → superseded-by → Export via toolbar')
  })

  it('renders "(none)" for an out-of-scope row\'s null target_title', () => {
    const sidecar = { round: 1, removed: [{ removed_title: 'Deprecated filter chip', disposition: 'out-of-scope', target_title: null, reason: 'Case-B REJECT' }] }
    expect(formatMergesThisRoundSection(sidecar)).toContain('Deprecated filter chip → out-of-scope → (none)')
  })

  it('returns an empty string for an empty removed array', () => {
    expect(formatMergesThisRoundSection({ round: 1, removed: [] })).toBe('')
  })

  it('returns an empty string when removed is absent', () => {
    expect(formatMergesThisRoundSection({ round: 1 })).toBe('')
  })

  it('returns an empty string for a null/undefined sidecar (loadAuditSidecar default {})', () => {
    expect(formatMergesThisRoundSection(undefined)).toBe('')
    expect(formatMergesThisRoundSection(null)).toBe('')
    expect(formatMergesThisRoundSection({})).toBe('')
  })

  it('skips malformed rows (no removed_title) the same way auditedRemovals does', () => {
    const sidecar = { round: 1, removed: [null, {}, { removed_title: 'A', disposition: 'merged-into', target_title: 'B', reason: 'r' }] }
    const section = formatMergesThisRoundSection(sidecar)
    expect(section).toContain('A → merged-into → B')
    expect(section.match(/→/g).length).toBe(2)
  })
})
