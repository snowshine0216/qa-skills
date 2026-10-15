import { expect, test } from 'vitest'
import * as api from '../../goals/api.mjs'
import { exportEvidence } from '../../recovery/export.mjs'
import { request, setup, snapshot } from './fixtures/inventory.mjs'

test('own public importer accepts a verified same-contract pending export and replays it exactly once', async () => {
  const { store, cleanup } = setup()
  try {
    const exported = exportEvidence(request())
    const input = { apiVersion: 'q4-workflow/v1', permitted: true, bundle: exported.export }
    expect(await api.importGoalEvidence(input, { store })).toMatchObject({ exitCode: 0, status: 'imported' })
    expect(await api.importGoalEvidence(input, { store })).toMatchObject({ exitCode: 0, status: 'replay' })
    expect((await api.readGoalEvidence({ id: 'goals-fixture' }, { store })).snapshot).toEqual(snapshot())
    expect((await store.read('goals-fixture')).history).toHaveLength(1)
    const changed = request(); changed.append.payload.goals[0].limitations.push('Changed source declaration')
    expect(await api.importGoalEvidence(changed, { store })).toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT' })
  } finally { cleanup() }
})

test('denied save retains sanitized pending import and later public recovery makes durability explicit', async () => {
  const { store, cleanup } = setup()
  try {
    const unavailable = { read: store.read, append: async () => { const error = new Error('Store denied'); error.code = 'EACCES'; throw error } }
    const failed = await api.importGoalEvidence(request(), { store: unavailable })
    expect(failed).toMatchObject({ exitCode: 3, save: { verified: false }, capture: { savedContribution: 0 } })
    expect(failed.export).toMatchObject({ disposition: 'pending-import', snapshot: snapshot() })
    expect(await store.read('goals-fixture')).toBeNull()
    expect(await api.importGoalEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: failed.export }, { store }))
      .toMatchObject({ exitCode: 0, save: { verified: true } })
  } finally { cleanup() }
})

test('stale same-source correction needs explicit reread and cannot overwrite an accepted revision', async () => {
  const { store, cleanup } = setup()
  try {
    await api.importGoalEvidence(request(), { store })
    const updated = request(); updated.append.sourceKey = 'fixture:new-source'; updated.append.expectedRevision = null
    updated.append.payload.goals[0].limitations.push('Concurrent correction')
    expect(await api.importGoalEvidence(updated, { store })).toMatchObject({ exitCode: 1, status: 'reconciliation-required', error: 'STALE_REVISION' })
    expect((await store.read('goals-fixture')).history).toHaveLength(1)
  } finally { cleanup() }
})

test('read cannot reinterpret a foreign aggregate kind as a goal inventory', async () => {
  const { store, cleanup } = setup()
  try {
    const input = request().append; await store.append({ ...input, kind: 'foreign-evidence' })
    expect(await api.readGoalEvidence({ id: input.id }, { store })).toMatchObject({ exitCode: 1, error: 'INVALID_GOAL_KIND' })
  } finally { cleanup() }
})

test('safe explicit boundary rejects restricted material and inherited request fields before persistence', async () => {
  const { store, cleanup } = setup()
  try {
    const restricted = request(); restricted.append.payload.goals[0].units[0].customerSensitive = true
    expect(await api.importGoalEvidence(restricted, { store })).toMatchObject({ exitCode: 1, error: 'UNSAFE_CONTENT' })
    const inherited = Object.create(request())
    expect(await api.importGoalEvidence(inherited, { store })).toMatchObject({ exitCode: 1 })
    expect(await store.read('goals-fixture')).toBeNull()
  } finally { cleanup() }
})

test('owning resource canonical source/unit identity survives six-goal overlap without multiplying its expense', async () => {
  const { store, cleanup } = setup()
  try {
    const { importResources, readResources } = await import('../../resources/workflow.mjs')
    const { identityOf, RESOURCE_SCHEMA } = await import('../../resources/contract.mjs')
    const unit = { sourceId: 'fixture-cost', id: 'shared-unit', attemptId: 'failed-attempt', purpose: 'operational',
      provider: { state: 'unknown', reason: 'Fixture supplies no actual provider' },
      model: { state: 'unknown', reason: 'Fixture supplies no actual model' },
      version: { state: 'unknown', reason: 'No actual version' },
      amount: { state: 'known', value: 10, currency: 'USD', basis: 'calculated', provenance: 'fixture-rated', source: 'curated-source' } }
    const resources = { schema: RESOURCE_SCHEMA, sourceId: 'fixture-resource-import',
      coverage: { status: 'complete', expectedUsage: [identityOf(unit)], expectedEffort: [], omissions: [] },
      effort: [], meters: [], usage: [unit, structuredClone(unit)], intervals: [], allocations: [] }
    const resourceRequest = { apiVersion: 'q4-workflow/v1', permitted: true, id: 'resource-work', kind: 'resource-work',
      sourceKey: 'fixture:shared-resource', expectedRevision: null, actor: 'fixture-steward', recordedAt: request().append.recordedAt, resources }
    const owning = await importResources(resourceRequest, { store })
    expect(owning).toMatchObject({ exitCode: 0, resources: { cost: { totals: [{ currency: 'USD', value: 10 }] } } })
    const input = request()
    input.append.payload.goals.forEach(goal => {
      goal.units[0].underlyingWorkId = owning.id
      goal.units[0].resourceRefs = [{ ...goal.units[0].resourceRefs[0], identity: identityOf(unit), kind: 'expense',
        resourceUnit: { sourceId: unit.sourceId, id: unit.id }, resourceSchema: RESOURCE_SCHEMA,
        owningRevision: { id: owning.id, revisionId: owning.revisionId, digest: owning.snapshotDigest } }]
    })
    expect(await api.importGoalEvidence(input, { store })).toMatchObject({ exitCode: 0 })
    const goals = await api.readGoalEvidence({ id: input.append.id }, { store })
    expect(goals.identities).toMatchObject({ workIds: ['resource-work'], resourceIds: ['fixture-cost/shared-unit'] })
    expect(goals.identities.resources[0].links).toHaveLength(6)
    expect(goals.identities.resources[0]).not.toHaveProperty('total')
    expect(await importResources(resourceRequest, { store })).toMatchObject({ exitCode: 0, save: { replay: true } })
    expect((await readResources(owning.id, { store })).resources.cost.totals).toEqual([{ currency: 'USD', value: 10 }])
    expect(goals.attainment.state).toBe('not-evaluated')
  } finally { cleanup() }
})
