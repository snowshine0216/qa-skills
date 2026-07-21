import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TAXONOMY_AXES } from '../../lib/spine/coverageSpine.mjs'
import {
  TAXONOMY_DISPOSITION_VALUES,
  parseTaxonomyAxisValues,
  buildValuePool,
  buildPlatformLegPool,
  computeAxisCoverage,
  taxonomyErrors,
} from '../../lib/spine/spineTaxonomyCoverage.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const TAXONOMY = readFileSync(resolve(SKILL_ROOT, 'references', 'interrogation-taxonomy.md'), 'utf8')

// Focused pin of the physical-home import surface (spineCompletenessContract.test.mjs
// already exercises the full behavior via the facade re-export).
describe('spineTaxonomyCoverage (leaf module)', () => {
  it('exports the disposition enum', () => {
    expect(TAXONOMY_DISPOSITION_VALUES).toEqual(['covered', 'not-applicable', 'deferred'])
  })

  it('parseTaxonomyAxisValues resolves every TAXONOMY_AXES id against the real reference', () => {
    const axisValues = parseTaxonomyAxisValues(TAXONOMY)
    expect(Object.keys(axisValues).sort()).toEqual([...TAXONOMY_AXES].sort())
  })

  it('buildValuePool/buildPlatformLegPool/computeAxisCoverage compose the mechanical coverage check', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: ['Integer'] }], platform_matrix: [{ token: 'Library-Report' }] }
    expect(buildValuePool(spine).has('integer')).toBe(true)
    expect(buildPlatformLegPool(spine).has('library')).toBe(true)
    const cov = computeAxisCoverage(spine, parseTaxonomyAxisValues(TAXONOMY))
    expect(cov['data-type']).toBe(true)
  })

  it('taxonomyErrors reports an unresolved axis by name', () => {
    const spine = { dimensions: [], platform_matrix: [] }
    const errors = taxonomyErrors(spine, { taxonomyAxisValues: parseTaxonomyAxisValues(TAXONOMY) })
    expect(errors.some((e) => /render-mode/.test(e))).toBe(true)
  })
})
