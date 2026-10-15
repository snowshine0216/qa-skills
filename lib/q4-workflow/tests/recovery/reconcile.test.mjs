import { expect, test } from 'vitest'
import { exportEvidence } from '../../recovery/export.mjs'
import { reconcileEvidence } from '../../recovery/reconcile.mjs'
import { importEvidence } from '../../recovery/import.mjs'
import { failedCloseout, instant } from './fixtures/fc.mjs'

export function separateRequest(fixture) {
  const payload = { ...fixture.bundle.snapshot, workId: 'work-ad-hoc', sourceKey: 'manual:ad-hoc' }
  const exported = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append: { id: 'work-ad-hoc', kind: 'fc-work',
    expectedRevision: null, sourceKey: 'manual:ad-hoc', actor: 'fixture-operator', recordedAt: instant, payload } })
  return { apiVersion: 'q4-workflow/v1', permitted: true, bundle: exported.export,
    candidates: [{ id: 'work-recovery', source: 'Independent supplied inventory', reason: 'Possibly the same task; identity uncertain' }] }
}

test('uncertain duplicate candidates wait for explicit reconciliation without saved-work inflation', async () => {
  const fixture = await failedCloseout()
  try {
    expect(await importEvidence(separateRequest(fixture), { store: fixture.store }))
      .toMatchObject({ exitCode: 1, status: 'reconciliation-required', error: 'AMBIGUOUS_DUPLICATE',
        capture: { savedContribution: 0, pendingImport: true } })
    expect(await fixture.store.read('work-ad-hoc')).toBeNull()
  } finally { fixture.cleanup() }
})

test('explicit keep-separate reconciliation binds the exact bundle and candidate census without rewriting original identities', async () => {
  const fixture = await failedCloseout()
  try {
    const pending = separateRequest(fixture)
    const preview = await reconcileEvidence(pending, { store: fixture.store })
    expect(preview.reconciliation?.binding).toMatch(/^[a-f0-9]{64}$/)
    const resolved = { ...pending, resolution: { action: 'keep-separate', binding: preview.reconciliation.binding,
      actor: 'fixture-operator', recordedAt: instant, source: 'Explicit operator decision', reason: 'Separate agreed verification task' } }
    const result = await importEvidence(resolved, { store: fixture.store })
    expect(result).toMatchObject({ exitCode: 0, status: 'imported', id: 'work-ad-hoc',
      reconciliation: { action: 'keep-separate', actor: 'fixture-operator' } })
    expect((await fixture.store.read('work-ad-hoc')).revisionId).toBe(pending.bundle.revision.revisionId)
    expect((await fixture.store.read('work-recovery')).snapshot.lifecycle).toBe('running')
  } finally { fixture.cleanup() }
})

test('stale lineage and absent predecessor are typed conflicts before recovery can become ready', async () => {
  const fixture = await failedCloseout()
  try {
    await fixture.store.append({ id: fixture.bundle.id, kind: fixture.bundle.kind, expectedRevision: fixture.bundle.expectedRevision,
      sourceKey: 'competing:revision', actor: 'fixture-operator', recordedAt: instant, payload: fixture.bundle.snapshot })
    expect(await reconcileEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: fixture.bundle }, { store: fixture.store }))
      .toMatchObject({ exitCode: 1, error: 'STALE_REVISION', capture: { savedContribution: 0, pendingImport: true } })
    const absentStore = { read: async () => null }
    expect(await reconcileEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: fixture.bundle }, { store: absentStore }))
      .toMatchObject({ exitCode: 1, error: 'MISSING_PREDECESSOR' })
  } finally { fixture.cleanup() }
})

test('changed target or material scope cannot be imported as another revision of the same explicit FC work', async () => {
  const fixture = await failedCloseout()
  try {
    const current = await fixture.store.read(fixture.bundle.id)
    const exported = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append: { id: fixture.bundle.id, kind: 'fc-work',
      expectedRevision: current.revisionId, sourceKey: 'manual:changed-target', actor: 'fixture-operator', recordedAt: instant,
      payload: { ...current.snapshot, target: { ...current.snapshot.target, artifact: 'another-build' } } } })
    expect(await importEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: exported.export }, { store: fixture.store }))
      .toMatchObject({ exitCode: 1, error: 'RELATED_WORK_REQUIRED', capture: { savedContribution: 0, pendingImport: true } })
    expect((await fixture.store.read(fixture.bundle.id)).history).toEqual(current.history)
  } finally { fixture.cleanup() }
})

test('reconciliation binds candidate changes and keeps explicit source collisions visible', async () => {
  const fixture = await failedCloseout()
  try {
    const pending = separateRequest(fixture)
    const preview = await reconcileEvidence(pending, { store: fixture.store })
    const resolved = { ...pending, candidates: [...pending.candidates, { id: 'work-third', source: 'Inventory', reason: 'New possible duplicate' }],
      resolution: { action: 'keep-separate', binding: preview.reconciliation.binding,
        actor: 'fixture-operator', recordedAt: instant, source: 'Explicit choice', reason: 'Separate task' } }
    expect(await importEvidence(resolved, { store: fixture.store })).toMatchObject({ exitCode: 1, error: 'STALE_RECONCILIATION' })
    const collision = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append: { id: 'work-collision', kind: 'fc-work',
      expectedRevision: null, sourceKey: 'recovery:fc:intake', actor: 'fixture-operator', recordedAt: instant,
      payload: { ...fixture.bundle.snapshot, workId: 'work-collision' } } })
    expect(await importEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: collision.export }, { store: fixture.store }))
      .toMatchObject({ exitCode: 1, error: 'IDENTITY_CONFLICT' })
    expect(await fixture.store.read('work-collision')).toBeNull()
  } finally { fixture.cleanup() }
})
