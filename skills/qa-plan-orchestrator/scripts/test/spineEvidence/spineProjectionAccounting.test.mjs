import { it, expect } from 'vitest'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { projectionFixture } from './fixtures/projectionFixture.mjs'

it('accounts for interactions and non-source provenance with the same exact-ID rules', () => {
  const x = projectionFixture(); const row = structuredClone(x.row)
  row.row_id = 'copy-x-save'; row.obligation_ids = []; row.source_bridges = []; row.coordinate_requirements = []; row.required_coordinates = []
  row.spine_provenance = [{ kind: 'interaction-source', value: 'fixture#interaction' }]
  x.spine.interactions.push({ id: 'copy-x-save', source: 'fixture#interaction' })
  x.bindings.execution_projection.rows.push(row)
  expect(compileSpineExecutionProjection(x).ok).toBe(true)
  x.bindings.execution_projection.rows.pop()
  expect(compileSpineExecutionProjection(x).ok).toBe(false)
})
