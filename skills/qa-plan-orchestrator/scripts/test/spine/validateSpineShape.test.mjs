import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateSpineShape } from '../../lib/runPhase2_5.mjs'
import { parseTaxonomyAxisValues } from '../../lib/spine/spineCompletenessContract.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const AXIS_VALUES = parseTaxonomyAxisValues(readFileSync(resolve(SKILL_ROOT, 'references', 'interrogation-taxonomy.md'), 'utf8'))

describe('validateSpineShape — Iterates ";"-in-value lint (v1, byte-preserved)', () => {
  it('rejects a dimension value containing ";", naming the dimension id and the value', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'A; B'] }], platform_matrix: [] }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/object-type/)
    expect(r.errors.join(' ')).toMatch(/A; B/)
  })

  it('passes a clean pre-002 spine (ok:true, errors:[]) — additive warnings do not affect ok/errors', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute'] }], platform_matrix: [] }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(true)
    expect(r.errors).toEqual([])
  })
})

describe('validateSpineShape — value-metadata entries (Task 4B, tolerant extension)', () => {
  it('accepts object value entries with grounded role metadata alongside legacy strings', () => {
    const spine = {
      dimensions: [{
        id: 'metric-data-type',
        values: [
          { value: 'Integer', role: 'representative', authorable: true, observability: { status: 'verified' } },
          {
            value: 'Long', role: 'collapsed', collapsed_into: 'Integer', evidence_ids: ['CHG-7'],
            collapse_supports: 'shared-path',
            collapse_mechanism: {
              kind: 'shared-path', evidence_id: 'CHG-7',
              locator: 'src/shared#branch', quote: 'Integer and Long enter this branch',
            },
          },
          { value: 'DateTime', role: 'promoted', promotion_reasons: ['R1'], evidence_ids: ['github-diff#nan-guard'] },
          'HTML',
        ],
      }],
      platform_matrix: [],
    }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(true)
    expect(r.errors).toEqual([])
  })

  it('applies the ";"-in-value lint to object entries too', () => {
    const spine = {
      dimensions: [{ id: 'object-type', values: [{ value: 'A; B', role: 'promoted', promotion_reasons: ['R1'], evidence_ids: ['CHG-1'] }] }],
      platform_matrix: [],
    }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/A; B/)
  })

  it('accepts a dimension carrying a valid P0-P3 priority stamp (Finding 1, tolerant extension)', () => {
    const spine = {
      dimensions: [{ id: 'metric-data-type', priority: 'P1', values: ['Integer', 'HTML'] }],
      platform_matrix: [],
    }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(true)
    expect(r.errors).toEqual([])
  })

  it('rejects a dimension priority stamp that is not P0-P3', () => {
    const spine = {
      dimensions: [{ id: 'metric-data-type', priority: 'urgent', values: ['Integer', 'HTML'] }],
      platform_matrix: [],
    }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/metric-data-type/)
    expect(r.errors.join(' ')).toMatch(/priority/i)
  })

  it('a dimension with no priority field at all remains valid (the stamp is optional at the structural level)', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute'] }], platform_matrix: [] }
    expect(validateSpineShape(spine).ok).toBe(true)
  })

  it('rejects an ungrounded promotion and an evidence-free collapse', () => {
    const spine = {
      dimensions: [{
        id: 'd',
        values: [
          { value: 'X', role: 'promoted', promotion_reasons: [] },
          { value: 'Y', role: 'collapsed', collapsed_into: 'X', evidence_ids: [] },
        ],
      }],
      platform_matrix: [],
    }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/promotion reason/i)
    expect(r.errors.join(' ')).toMatch(/collapse evidence/i)
  })
})

describe('validateSpineShape — pre-002 grandfathering (criteria 12/13)', () => {
  const pre002 = {
    feature_key: 'X',
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
    unconfirmed: [{ id: 'a:b', reason: 'r' }],
  }

  it('a spine with no spine_contract_version validates ok:true — the exact call refine.mjs:515 makes (no context)', () => {
    expect(validateSpineShape(pre002).ok).toBe(true)
  })

  it('emits a SPINE_CONTRACT_PRE_002 warning without failing', () => {
    const r = validateSpineShape(pre002)
    expect(r.warnings.join(' ')).toMatch(/SPINE_CONTRACT_PRE_002/)
    expect(r.errors).toEqual([])
  })
})

describe('validateSpineShape — v2 enforcement is gated on the stamp (criterion 11)', () => {
  const v2Base = {
    spine_contract_version: 2,
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }],
    source_accounting: [
      { source: 'capability_matrix', outcome: 'not-applicable', evidence: 'p', reason: 'r' },
      { source: 'sibling_plans', outcome: 'empty', evidence: 'm', reason: 'r' },
      { source: 'taxonomy_backstop', outcome: 'used', evidence: 't' },
    ],
    taxonomy_dispositions: [
      { axis: 'object-type', disposition: 'not-applicable', reason: 'n' },
      { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'n' },
      { axis: 'render-mode', disposition: 'not-applicable', reason: 'n' },
      { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'n' },
    ],
  }
  const ctx = { featureType: 'enhancement', taxonomyAxisValues: AXIS_VALUES }

  it('a well-formed v2 spine passes and carries no SPINE_CONTRACT_PRE_002 warning', () => {
    const r = validateSpineShape(v2Base, ctx)
    expect(r.ok).toBe(true)
    expect(r.warnings.join(' ')).not.toMatch(/SPINE_CONTRACT_PRE_002/)
  })

  it('a v2 spine missing source_accounting fails ok:false', () => {
    const { source_accounting, ...noSa } = v2Base
    expect(validateSpineShape(noSa, ctx).ok).toBe(false)
  })
})
