import { describe, it, expect } from 'vitest'
import { validateAuditShape } from '../../lib/xfAudit/xfAuditTransformer.mjs'

const RESERVOIR = [
  { pattern_id: 'xf_a', tier: 'mandatory' },
  { pattern_id: 'xf_b', tier: 'recommended' },
]

const VALID_AUDIT = {
  schema_version: 1,
  feature_key: 'BCDA-9155',
  reservoir_size: 2,
  verdicts: [
    {
      pattern_id: 'xf_a', verdict: 'APPLIED',
      target_category: 'Regression / Known Risks',
      reasoning: ['applies_when matched: "feature mutates state"'],
      placeholders_filled: [], scenarios: [{ priority: 'P1', title: '[XF-xf_a] Re-enter', body: 'b', acceptance_invariants: [] }],
      cross_cut_attachments: null, already_covered_at: null, reason: null,
    },
    {
      pattern_id: 'xf_b', verdict: 'SKIPPED',
      target_category: 'Compatibility', reasoning: [],
      placeholders_filled: [], scenarios: [],
      cross_cut_attachments: null, already_covered_at: null,
      reason: 'skip_if matched: "feature is mobile-only"',
    },
  ],
}

describe('validateAuditShape — AC-TRANSFORM-2 .. 6', () => {
  it('valid audit + reservoir → ok', () => {
    expect(validateAuditShape(VALID_AUDIT, RESERVOIR)).toEqual({ ok: true })
  })
  it('schema_version != 1 → error', () => {
    const a = { ...VALID_AUDIT, schema_version: 2 }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /schema_version/.test(e))).toBe(true)
  })
  it('verdicts length mismatch → error (catches silent drop)', () => {
    const a = { ...VALID_AUDIT, verdicts: [VALID_AUDIT.verdicts[0]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /length/.test(e))).toBe(true)
  })
  it('reservoir_size mismatch → error', () => {
    const a = { ...VALID_AUDIT, reservoir_size: 99 }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
  })
  it('pattern_id order mismatch → error', () => {
    const a = { ...VALID_AUDIT, verdicts: [VALID_AUDIT.verdicts[1], VALID_AUDIT.verdicts[0]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /pattern_id/.test(e))).toBe(true)
  })
  it('duplicate pattern_id → error', () => {
    const a = { ...VALID_AUDIT, verdicts: [VALID_AUDIT.verdicts[0], { ...VALID_AUDIT.verdicts[0] }] }
    const r2 = [{ pattern_id: 'xf_a' }, { pattern_id: 'xf_a' }]
    const r = validateAuditShape(a, r2)
    expect(r.ok).toBe(false)
  })
  it('invalid verdict enum → error (AC-TRANSFORM-3)', () => {
    const a = { ...VALID_AUDIT, verdicts: [{ ...VALID_AUDIT.verdicts[0], verdict: 'MAYBE' }, VALID_AUDIT.verdicts[1]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
  })
  it('invalid target_category → error (AC-TRANSFORM-4)', () => {
    const a = { ...VALID_AUDIT, verdicts: [{ ...VALID_AUDIT.verdicts[0], target_category: 'Foo' }, VALID_AUDIT.verdicts[1]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
  })
  it('target_category "X-Func" accepted (ADR 0037)', () => {
    const a = { ...VALID_AUDIT, verdicts: [{ ...VALID_AUDIT.verdicts[0], target_category: 'X-Func' }, VALID_AUDIT.verdicts[1]] }
    expect(validateAuditShape(a, RESERVOIR).ok).toBe(true)
  })
  it('target_category "cross-cut AC" accepted', () => {
    const a = { ...VALID_AUDIT, verdicts: [{ ...VALID_AUDIT.verdicts[0], target_category: 'cross-cut AC' }, VALID_AUDIT.verdicts[1]] }
    expect(validateAuditShape(a, RESERVOIR).ok).toBe(true)
  })
  it('SKIPPED with bad reason prefix → error (AC-TRANSFORM-5)', () => {
    const a = { ...VALID_AUDIT, verdicts: [VALID_AUDIT.verdicts[0], { ...VALID_AUDIT.verdicts[1], reason: 'random text' }] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /reason/i.test(e))).toBe(true)
  })
  it('operation_class as string (not array) on a verdict → error (A3)', () => {
    const bad = { ...VALID_AUDIT.verdicts[0], operation_class: 'copy' }
    const a = { ...VALID_AUDIT, verdicts: [bad, VALID_AUDIT.verdicts[1]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /operation_class/.test(e))).toBe(true)
  })
  it('operation_class as array of strings on a verdict → ok (A3)', () => {
    const good = { ...VALID_AUDIT.verdicts[0], operation_class: ['copy'] }
    const a = { ...VALID_AUDIT, verdicts: [good, VALID_AUDIT.verdicts[1]] }
    expect(validateAuditShape(a, RESERVOIR)).toEqual({ ok: true })
  })
  it('operation_class absent from a verdict → ok (A3 back-compat)', () => {
    // Existing fixtures have no operation_class — must stay valid
    expect(validateAuditShape(VALID_AUDIT, RESERVOIR)).toEqual({ ok: true })
  })
  it('malformed XF tag in scenario title → error (AC-TRANSFORM-6)', () => {
    const bad = {
      ...VALID_AUDIT.verdicts[0],
      scenarios: [{ priority: 'P1', title: '[XF-MIXED-Case_Slug] Bad', body: '', acceptance_invariants: [] }],
    }
    const a = { ...VALID_AUDIT, verdicts: [bad, VALID_AUDIT.verdicts[1]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /XF/.test(e))).toBe(true)
  })
})
