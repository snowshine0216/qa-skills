import { expect, test } from 'vitest'
import { draftRiskCommunication, importCommunicationBundle, readCommunication, recordConcernDecision } from '../../communication/workflow.mjs'
import { scenario, draftInput, sourced, input, reference, later } from './fixtures/bundle.mjs'
import { exportEvidence } from '../../recovery/export.mjs'

test('failed persistence exposes an unsaved same-contract draft for identity-safe import and replay', async () => {
  const state = await scenario()
  try {
    const failing = { ...state.dependencies, store: { read: state.store.read, append: async () => { throw new Error('EACCES') } } }
    const unsaved = await draftRiskCommunication(draftInput(state.concern), failing)
    expect(unsaved).toMatchObject({ exitCode: 3, save: { status: 'unsaved', verified: false },
      export: { disposition: 'pending-import', id: 'draft-11', kind: 'risk-communication' } })
    expect((await readCommunication('draft-11', state.dependencies)).error).toBe('RECORD_NOT_FOUND')
    const request = { apiVersion: 'q4-workflow/v1', permitted: true, bundle: unsaved.export }
    const imported = await importCommunicationBundle(request, state.dependencies)
    expect(imported).toMatchObject({ exitCode: 0, save: { verified: true } })
    expect(imported.snapshot.draft).toEqual(unsaved.export.snapshot.draft)
    expect((await importCommunicationBundle(request, state.dependencies)).save.replay).toBe(true)
  } finally { state.dispose() }
})
test('a valid generic bundle cannot import draft wording invented beyond its source projection', async () => {
  const state = await scenario()
  try {
    const unsaved = await draftRiskCommunication(draftInput(state.concern), { ...state.dependencies,
      store: { read: state.store.read, append: async () => { throw new Error('EACCES') } } })
    const payload = { ...unsaved.export.snapshot, draft: { ...unsaved.export.snapshot.draft, text: 'Confirmed customer recovery' } }
    const bundle = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true,
      append: { id: unsaved.export.id, kind: unsaved.export.kind, expectedRevision: null,
        sourceKey: 'fabricated:draft', actor: 'steward', recordedAt: later, payload } }).export
    expect((await importCommunicationBundle({ apiVersion: 'q4-workflow/v1', permitted: true, bundle }, state.dependencies)).error)
      .toBe('INVALID_COMMUNICATION')
    expect((await readCommunication('draft-11', state.dependencies)).error).toBe('RECORD_NOT_FOUND')
  } finally { state.dispose() }
})
test('a failed concern append retains its sourced decision and predecessor in a pending-import export', async () => {
  const state = await scenario()
  try {
    const facts = { decisionId: 'pending-decision', type: 'containment', concern: reference(state.concern),
      actor: 'human-owner', actualAt: later, description: 'Verified specific containment' }
    const request = input({ id: state.concern.id, expectedRevision: state.concern.headRevisionId,
      concern: reference(state.concern), sourceKey: 'pending:decision', recordedAt: later,
      decision: { ...facts, source: sourced(facts, 'containment-evidence') } })
    const failing = { ...state.dependencies, store: { read: state.store.read, append: async () => { throw new Error('EACCES') } } }
    const unsaved = await recordConcernDecision(request, failing)
    expect(unsaved).toMatchObject({ exitCode: 3, save: { status: 'unsaved', verified: false },
      export: { expectedRevision: state.concern.headRevisionId, kind: 'risk-concern' } })
    const imported = await importCommunicationBundle({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: unsaved.export }, state.dependencies)
    expect(imported).toMatchObject({ exitCode: 0, concernState: 'active', review: { state: 'pending' } })
    expect(imported.snapshot.facts.communication.decisions[0].decision.actualAt).toBe(later)
    expect(imported.snapshot.facts.gaps).toEqual(state.concern.snapshot.facts.gaps)
  } finally { state.dispose() }
})
