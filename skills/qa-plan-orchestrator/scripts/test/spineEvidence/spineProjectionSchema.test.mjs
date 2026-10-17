import { it, expect } from 'vitest'
import { projectionShapeFailures } from '../../lib/spineEvidence/spineProjectionSchema.mjs'
import { projectionFixture } from './fixtures/projectionFixture.mjs'

it('rejects forbidden oracle-specific properties and malformed source bridge types', () => {
  const x = projectionFixture().bindings.execution_projection
  expect(projectionShapeFailures(x)).toEqual([])
  x.rows[0].contract.witnesses[0].oracle.comparison_target = 'original filter'
  expect(projectionShapeFailures(x).length).toBe(1)
  delete x.rows[0].contract.witnesses[0].oracle.comparison_target
  x.rows[0].source_bridges[0].source_refs[0].sha256 = 4
  expect(projectionShapeFailures(x).length).toBe(1)
})
