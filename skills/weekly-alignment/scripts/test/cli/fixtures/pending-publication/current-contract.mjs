import { expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { digestValue } from '../../../../../../../lib/q4-workflow/evidence/codec.mjs'

export const ac8Root = fileURLToPath(new URL('./ac8/', import.meta.url))

// Frozen independent expectation: retirement changes exactly these two metadata fields.
// Never call projectGoals/protocolCoverage to construct this semantic oracle.
export function currentContract() {
  const historical = JSON.parse(readFileSync(new URL('./ac8/records/weekly-fixture.json', import.meta.url), 'utf8')).history[0].snapshot
  const prevention = { state: 'owning-contract-required', authority: 'Not assigned',
    limitation: 'Customer Defect Trends is retired; no prevention authority is assigned. Sole approver, one active trial, verification/adoption/exposure/recurrence/maturity remain owning obligations; execution and completion are not established' }
  const projection = { ...historical.projection,
    protocolCoverage: { ...historical.projection.protocolCoverage, prevention } }
  return { historical, projection }
}

export function expectPendingPublication(result, identity, manifest, context) {
  expect(result).toMatchObject({ exitCode: 0, digest: identity.digest })
  expect(result.resultRevisionId ?? result.revisionId).toBe(identity.revisionId)
  expect(result.snapshot).toEqual(JSON.parse(context))
  expect(digestValue(result.snapshot)).toBe(identity.digest)
  expect(JSON.stringify(result.manifest, null, 2) + '\n').toBe(manifest)
  expect(readFileSync(result.artifacts.manifest, 'utf8')).toBe(manifest)
  expect(readFileSync(result.artifacts.context, 'utf8')).toBe(context)
}
