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
