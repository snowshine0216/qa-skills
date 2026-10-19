import { describe, expect, it } from 'vitest'
import { enrichParityError } from '../../../lib/progress-tracking/planSync/candidate.mjs'
import { renderUnitScaffold } from '../../../lib/test-plan/progressScaffold.mjs'

it('enriches a frozen parity error without changing its identity/context/cause', () => {
  const unit = { id: 'scenario-01--Library-Report--authoring', source_scenario_id: 'scenario-01', kind: 'browser', surface: 'Library-Report', mode: 'authoring' }
  const manifest = { execution_units: [unit], checks: [], dependencies: [] }
  const originalCause = Error('synthetic cause')
  const original = Object.freeze(Object.assign(new Error('synthetic parity', { cause: originalCause }), {
    code: 'PROGRESS_UNIT_PARITY_VIOLATION', unitId: unit.id, violations: [{ kind: 'oracle' }], context: { synthetic: true },
  }))
  const shards = [{ file: 'library-01.md', unit_ids: [unit.id], bytes: Buffer.from(renderUnitScaffold(unit, manifest)) }]
  let caught
  try { enrichParityError(original, shards, manifest) } catch (error) { caught = error }
  expect(caught).not.toBe(original)
  expect(caught).toMatchObject({ code: original.code, unitId: unit.id, context: { synthetic: true },
    shardFile: 'library-01.md', lineNumber: expect.any(Number), sha256: expect.any(String), violationKind: 'oracle' })
  expect(caught.message).toBe(original.message)
  expect(caught.cause).toBe(original)
  expect(original.cause).toBe(originalCause)
  expect(original).not.toHaveProperty('shardFile')
})
