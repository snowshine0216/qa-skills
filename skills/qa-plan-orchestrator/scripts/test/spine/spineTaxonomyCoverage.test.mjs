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

  it('joins a human "Data types" disposition to the canonical data-type axis', () => {
    const spine = {
      dimensions: [],
      platform_matrix: [],
      taxonomy_dispositions: TAXONOMY_AXES.map((axis) => ({
        axis: axis === 'data-type' ? 'Data types' : axis,
        disposition: 'not-applicable',
        reason: 'fixture',
      })),
    }
    const errors = taxonomyErrors(spine, { taxonomyAxisValues: parseTaxonomyAxisValues(TAXONOMY) })
    expect(errors).toEqual([])
  })

  it('buildValuePool fails loud with the dimension and index for a malformed value entry', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: ['Integer', { value: 500 }] }] }
    expect(() => buildValuePool(spine)).toThrow(
      'MALFORMED_SPINE_VALUE: dimension "metric-data-type" value at index 1 must be a string or an object with a string "value" property',
    )
  })

  // BCIN-8194 follow-up: dimensions[].values[] entries are bare strings (legacy)
  // OR value-metadata objects (coverageSpine.mjs, Task 4B — role/equivalence
  // fields). buildValuePool fed raw entries straight into normalizeValue, and
  // normalizeValue does String(richObject) internally — which stringifies to
  // the literal "[object Object]", collapsing to "objectobject" after the
  // alnum strip. Every rich-shaped value in every dimension collided into that
  // one bogus pool entry, so a real axis value carried only as a rich object
  // was invisible to computeAxisCoverage/taxonomyErrors (the phase 2.5/6 v2
  // completeness gate).
  describe('rich value-metadata objects (Task 4B shape) — spineValueString unwrapping', () => {
    it('buildValuePool unwraps a rich-object value entry to its real normalized value, not "objectobject"', () => {
      const spine = { dimensions: [{ id: 'metric-data-type', values: [{ value: 'Integer', role: 'representative', reason: 'default' }] }] }
      const pool = buildValuePool(spine)
      expect(pool.has('integer')).toBe(true)
      expect(pool.has('objectobject')).toBe(false)
    })

    it('buildValuePool keeps distinct rich-object values from different dimensions distinct (no collision into one bucket)', () => {
      const spine = {
        dimensions: [
          { id: 'metric-data-type', values: [{ value: 'Integer', role: 'representative' }] },
          { id: 'object-type', values: [{ value: 'Report', role: 'representative' }] },
        ],
      }
      const pool = buildValuePool(spine)
      expect(pool.has('integer')).toBe(true)
      expect(pool.has('report')).toBe(true)
      expect(pool.size).toBe(2)
    })

    it('computeAxisCoverage reports an axis covered when only a rich-object dimension value proves it', () => {
      const spine = { dimensions: [{ id: 'metric-data-type', values: [{ value: 'Integer', role: 'representative' }] }], platform_matrix: [] }
      const cov = computeAxisCoverage(spine, parseTaxonomyAxisValues(TAXONOMY))
      expect(cov['data-type']).toBe(true)
    })

    it('taxonomyErrors does not falsely flag data-type as uncovered when proven only by a rich-object value', () => {
      const spine = { dimensions: [{ id: 'metric-data-type', values: [{ value: 'Integer', role: 'representative' }] }], platform_matrix: [] }
      const errors = taxonomyErrors(spine, { taxonomyAxisValues: parseTaxonomyAxisValues(TAXONOMY) })
      expect(errors.some((e) => /data-type/.test(e))).toBe(false)
    })
  })
})
