import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mintInvId, buildInvariantsJson, pruneInvariantsByPattern } from '../../lib/xfAudit/xfInvariants.mjs'
import { emitInvariantsJson } from '../../lib/xfAudit/xfInvariants.mjs'

// ──────────────────────────────────────────────────────────────
// A4: mintInvId
// ──────────────────────────────────────────────────────────────
describe('mintInvId (A4)', () => {
  it('produces the sha1 of pattern_id:invariant_index', () => {
    const expected = createHash('sha1').update('xf_pat_a:0').digest('hex')
    expect(mintInvId('xf_pat_a', 0)).toBe(expected)
  })

  it('inv_id stability — same (pattern_id, index) → same inv_id across calls', () => {
    const id1 = mintInvId('xf_pat_a', 0)
    const id2 = mintInvId('xf_pat_a', 0)
    expect(id1).toBe(id2)
  })

  it('different invariant_index → different inv_id', () => {
    const id0 = mintInvId('xf_pat_a', 0)
    const id1 = mintInvId('xf_pat_a', 1)
    expect(id0).not.toBe(id1)
  })
})

// ──────────────────────────────────────────────────────────────
// A4: buildInvariantsJson
// ──────────────────────────────────────────────────────────────
const RESERVOIR = [
  {
    slug: 'xf-assoc-remap',
    pattern_id: 'xf_association_type_parity',
    acceptance_invariants: ['assoc must equal source', 'remap must be consistent'],
    operation_class: ['copy', 'move'],
    priority_hint: 'P1',
  },
  {
    slug: 'xf-coverage',
    pattern_id: 'xf_coverage_check',
    acceptance_invariants: ['coverage must be >= 80%'],
    operation_class: ['duplicate'],
    priority_hint: 'P2',
  },
  {
    slug: 'xf-lifecycle',
    pattern_id: 'xf_lifecycle_reentry',
    acceptance_invariants: ['can re-enter after state change'],
    operation_class: [],
    priority_hint: 'P2',
  },
]

const AUDIT_JSON_MIXED = {
  schema_version: 1,
  feature_key: 'BCED-4819',
  reservoir_size: 3,
  verdicts: [
    { pattern_id: 'xf_association_type_parity', verdict: 'APPLIED', operation_class: ['copy', 'move'] },
    { pattern_id: 'xf_coverage_check', verdict: 'ALREADY_COVERED', operation_class: ['duplicate'] },
    { pattern_id: 'xf_lifecycle_reentry', verdict: 'SKIPPED', operation_class: [] },
  ],
}

describe('buildInvariantsJson — APPLIED-only filter (A4)', () => {
  it('only emits invariants from APPLIED verdicts; ALREADY_COVERED and SKIPPED are excluded', () => {
    const result = buildInvariantsJson({ auditJson: AUDIT_JSON_MIXED, reservoir: RESERVOIR })
    expect(result.schema_version).toBe(1)
    expect(result.feature_key).toBe('BCED-4819')
    const patternIds = result.invariants.map(i => i.pattern_id)
    expect(patternIds).not.toContain('xf_coverage_check')   // ALREADY_COVERED
    expect(patternIds).not.toContain('xf_lifecycle_reentry') // SKIPPED
    // only APPLIED pattern: xf_association_type_parity (2 invariants)
    expect(result.invariants).toHaveLength(2)
    expect(result.invariants.every(i => i.pattern_id === 'xf_association_type_parity')).toBe(true)
  })

  it('excludes OVERRIDDEN_BY_REVIEW verdicts too', () => {
    const audit = {
      ...AUDIT_JSON_MIXED,
      verdicts: [
        { pattern_id: 'xf_association_type_parity', verdict: 'OVERRIDDEN_BY_REVIEW', operation_class: [] },
        ...AUDIT_JSON_MIXED.verdicts.slice(1),
      ],
    }
    const result = buildInvariantsJson({ auditJson: audit, reservoir: RESERVOIR })
    expect(result.invariants).toHaveLength(0)
  })
})

describe('buildInvariantsJson — inv_id stability (A4)', () => {
  it('same (pattern_id, invariant_index) → same inv_id across two calls', () => {
    const r1 = buildInvariantsJson({ auditJson: AUDIT_JSON_MIXED, reservoir: RESERVOIR })
    const r2 = buildInvariantsJson({ auditJson: AUDIT_JSON_MIXED, reservoir: RESERVOIR })
    expect(r1.invariants[0].inv_id).toBe(r2.invariants[0].inv_id)
  })

  it('different invariant_index within same pattern → different inv_id', () => {
    const result = buildInvariantsJson({ auditJson: AUDIT_JSON_MIXED, reservoir: RESERVOIR })
    expect(result.invariants).toHaveLength(2)
    expect(result.invariants[0].inv_id).not.toBe(result.invariants[1].inv_id)
  })

  it('inv_id is minted from reservoir acceptance_invariants (not auditor text)', () => {
    // Pass a verdict whose scenarios[].acceptance_invariants differ from the reservoir's.
    // The emitted invariant_text must match the RESERVOIR, not any auditor-filled field.
    const auditWithFilledText = {
      ...AUDIT_JSON_MIXED,
      verdicts: [
        {
          pattern_id: 'xf_association_type_parity',
          verdict: 'APPLIED',
          operation_class: ['copy', 'move'],
          scenarios: [{
            acceptance_invariants: ['AUDITOR FILLED TEXT - should NOT appear in output'],
          }],
        },
        ...AUDIT_JSON_MIXED.verdicts.slice(1),
      ],
    }
    const result = buildInvariantsJson({ auditJson: auditWithFilledText, reservoir: RESERVOIR })
    expect(result.invariants).toHaveLength(2)
    expect(result.invariants[0].invariant_text).toBe('assoc must equal source')
    expect(result.invariants[1].invariant_text).toBe('remap must be consistent')
    // Confirm text does NOT contain the auditor's filled text
    for (const inv of result.invariants) {
      expect(inv.invariant_text).not.toContain('AUDITOR FILLED TEXT')
    }
  })
})

describe('buildInvariantsJson — operation_class carried from reservoir (A4)', () => {
  it('carries operation_class from the reservoir entry, not the verdict', () => {
    const result = buildInvariantsJson({ auditJson: AUDIT_JSON_MIXED, reservoir: RESERVOIR })
    for (const inv of result.invariants) {
      expect(inv.operation_class).toEqual(['copy', 'move'])
    }
  })

  it('emits correct record shape: inv_id, pattern_id, invariant_index, invariant_text, operation_class, priority_hint, source_slug', () => {
    const result = buildInvariantsJson({ auditJson: AUDIT_JSON_MIXED, reservoir: RESERVOIR })
    const inv = result.invariants[0]
    expect(typeof inv.inv_id).toBe('string')
    expect(inv.inv_id.length).toBe(40) // sha1 hex length
    expect(inv.pattern_id).toBe('xf_association_type_parity')
    expect(inv.invariant_index).toBe(0)
    expect(inv.invariant_text).toBe('assoc must equal source')
    expect(inv.operation_class).toEqual(['copy', 'move'])
    expect(inv.priority_hint).toBe('P1')
    expect(inv.source_slug).toBe('xf-assoc-remap')
  })

  it('APPLIED verdict with no matching reservoir entry contributes nothing (no throw)', () => {
    const audit = {
      ...AUDIT_JSON_MIXED,
      verdicts: [
        { pattern_id: 'xf_nonexistent', verdict: 'APPLIED', operation_class: [] },
        ...AUDIT_JSON_MIXED.verdicts.slice(1),
      ],
    }
    const result = buildInvariantsJson({ auditJson: audit, reservoir: RESERVOIR })
    const ids = result.invariants.map(i => i.pattern_id)
    expect(ids).not.toContain('xf_nonexistent')
  })

  it('APPLIED verdict with zero acceptance_invariants in reservoir contributes nothing', () => {
    const reservoirNoInvariants = [
      { ...RESERVOIR[0], acceptance_invariants: [] },
      ...RESERVOIR.slice(1),
    ]
    const result = buildInvariantsJson({ auditJson: AUDIT_JSON_MIXED, reservoir: reservoirNoInvariants })
    expect(result.invariants).toHaveLength(0)
  })
})

// ──────────────────────────────────────────────────────────────
// A5: pruneInvariantsByPattern (pure)
// ──────────────────────────────────────────────────────────────
describe('pruneInvariantsByPattern (A5)', () => {
  const INVARIANTS_JSON = {
    schema_version: 1,
    feature_key: 'BCED-4819',
    invariants: [
      { inv_id: 'aa', pattern_id: 'xf_pat_a', invariant_index: 0, invariant_text: 'a0' },
      { inv_id: 'ab', pattern_id: 'xf_pat_a', invariant_index: 1, invariant_text: 'a1' },
      { inv_id: 'ba', pattern_id: 'xf_pat_b', invariant_index: 0, invariant_text: 'b0' },
    ],
  }

  it('removes records whose pattern_id is in overriddenPatternIds', () => {
    const result = pruneInvariantsByPattern(INVARIANTS_JSON, ['xf_pat_a'])
    expect(result.invariants).toHaveLength(1)
    expect(result.invariants[0].pattern_id).toBe('xf_pat_b')
  })

  it('keeps all records when overriddenPatternIds is empty', () => {
    const result = pruneInvariantsByPattern(INVARIANTS_JSON, [])
    expect(result.invariants).toHaveLength(3)
  })

  it('returns a new object (immutable)', () => {
    const result = pruneInvariantsByPattern(INVARIANTS_JSON, ['xf_pat_a'])
    expect(result).not.toBe(INVARIANTS_JSON)
    expect(INVARIANTS_JSON.invariants).toHaveLength(3) // original unchanged
  })
})

// ──────────────────────────────────────────────────────────────
// A5: emitInvariantsJson (I/O wrapper)
// ──────────────────────────────────────────────────────────────
describe('emitInvariantsJson (A5)', () => {
  it('writes a valid invariants.json file to a temp dir and returns the built object', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xfInvariants-test-'))
    try {
      const result = await emitInvariantsJson(runDir, {
        auditJson: AUDIT_JSON_MIXED,
        reservoir: RESERVOIR,
      })
      expect(result.schema_version).toBe(1)
      expect(result.feature_key).toBe('BCED-4819')
      expect(Array.isArray(result.invariants)).toBe(true)
      // Read it back and check shape
      const written = JSON.parse(readFileSync(join(runDir, 'invariants.json'), 'utf8'))
      expect(written.schema_version).toBe(1)
      expect(written.feature_key).toBe('BCED-4819')
      expect(Array.isArray(written.invariants)).toBe(true)
      expect(written.invariants).toHaveLength(2) // only APPLIED xf_association_type_parity
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
