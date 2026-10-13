import { expect, test } from 'vitest'
import { recordReadiness, readReadiness, importReadiness, exportReadiness } from '../../../readiness/workflow/api.mjs'
import { request, setup } from './fixtures/register.mjs'
import { createEvidenceStore } from '../../../evidence/store.mjs'

test('failed save exports unsaved source-bound bytes; fresh store import and replay never multiply work', async () => {
  const deps = setup()
  try {
    const failing = { ...deps, store: { read: deps.store.read, append: async () => { throw Object.assign(new Error('Denied'), { code: 'EACCES' }) } } }
    const unsaved = await recordReadiness(request(), failing)
    expect(unsaved).toMatchObject({ exitCode: 3, save: { verified: false }, export: { disposition: 'pending-import' } })
    const input = { apiVersion: 'q4-workflow/v1', permitted: true, bundle: unsaved.export }
    const recovered = await importReadiness(input, { ...deps, store: createEvidenceStore({ fixtureRoot: deps.root }) })
    expect(recovered).toMatchObject({ exitCode: 0, save: { verified: true }, actualActivation: { state: 'unverified' } })
    expect(await importReadiness(input, deps)).toMatchObject({ exitCode: 0, save: { replay: true } })
    const changed = request(); changed.append.payload.gates[0].gaps = ['Changed source']
    expect(await importReadiness(changed, deps)).toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT' })
    const stale = request(); stale.append.sourceKey = 'new-source'
    expect(await importReadiness(stale, deps)).toMatchObject({ exitCode: 1, error: 'STALE_REVISION' })
    expect((await readReadiness({ id: recovered.id }, deps)).digest).toBe(recovered.digest)
    expect(exportReadiness(request())).toMatchObject({ exitCode: 0, save: { verified: false } })
  } finally { deps.cleanup() }
})

test('tampered cutoff snapshot cannot enter through explicit public import', async () => {
  const { started, eventRequest, admission } = await import('./fixtures/observation.mjs')
  const { recordObservationEvent } = await import('../../../readiness/workflow/api.mjs')
  const deps = setup()
  try {
    let detail = await started(deps)
    for (let i = 1; i <= 5; i++) detail = await recordObservationEvent(eventRequest(detail, admission('unit-' + i, i), i + 1), deps)
    const payload = structuredClone(detail.snapshot); payload.cutoffSnapshot.census = []
    const input = request(payload, 'observation-register', 'malicious-cutoff'); input.append.expectedRevision = detail.headRevisionId
    expect(await importReadiness(input, deps)).toMatchObject({ exitCode: 1 })
  } finally { deps.cleanup() }
})

test('post-publication readback failure rolls back a partial write and retains an unsaved export', async () => {
  const deps = setup()
  try {
    const first = await recordReadiness(request(), deps)
    const input = request(); input.append.sourceKey = 'fixture:partial'; input.append.expectedRevision = first.headRevisionId
    input.append.payload.gates[0].status = 'blocked'
    const failing = createEvidenceStore({ fixtureRoot: deps.root, fault: phase => { if (phase === 'readback') throw new Error('READBACK_FAILURE') } })
    expect(await recordReadiness(input, { ...deps, store: failing })).toMatchObject({ exitCode: 3, save: { verified: false }, export: { disposition: 'pending-import' } })
    expect((await readReadiness({ id: first.id }, deps)).digest).toBe(first.digest)
  } finally { deps.cleanup() }
})

test('malformed explicit export is a usage error with no durability claim', () => {
  expect(exportReadiness({ apiVersion: 'q4-workflow/v1', permitted: true, append: { id: 'bad', kind: 'readiness-register', payload: null } }))
    .toMatchObject({ exitCode: 1, save: { verified: false } })
})
