import { expect, test } from 'vitest'
import * as supplied from '../../../lib/domains/recovery/supplied.mjs'

const input = () => ({ apiVersion: 'q4-workflow/v1', permitted: true, sourceKey: 'manual:unknown',
  actor: 'fixture-operator', checks: [], scope: 'Explicit permitted manual task', questions: ['Original symptom still needed'] })
const clock = () => '2026-10-12T10:00:00+08:00'

test('explicit supplied intake exports identities, questions and historical unknowns without assuming unavailable store is empty', async () => {
  const result = await supplied.exportSuppliedInput(input(), { clock })
  expect(result).toMatchObject({ exitCode: 0, status: 'pending-import', save: { status: 'unsaved', verified: false },
    export: { schema: 'q4-workflow-evidence/v1', disposition: 'pending-import',
      expectedRevision: { state: 'unknown' }, revision: { state: 'unknown' },
      snapshot: { sourceKind: 'imported-manual', lifecycle: 'running', verdict: null, review: { state: 'pending' },
        questions: ['Original symptom still needed'], eventTime: { state: 'unknown' },
        effort: { state: 'unknown' }, usage: { state: 'unknown' } } } })
  expect(result.export.id).toMatch(/^work-/)
  expect(result.export.snapshot.attemptId).toMatch(/^attempt-/)
  expect(result.export.snapshot.sources).toMatchObject([{ status: 'partial', fieldAuthority: 'Supplied contained facts' }])
  expect(result.export.snapshot.runId).toBeUndefined()
  expect(result.export.snapshot.skillId).toBeUndefined()
})

test('unknown lineage waits for a fresh read and explicit new-work decision before import', async () => {
  const { importEvidence } = await import('../../../../../../lib/q4-workflow/recovery/import.mjs')
  const { reconcileEvidence } = await import('../../../../../../lib/q4-workflow/recovery/reconcile.mjs')
  const { failedCloseout } = await import('../../../../../../lib/q4-workflow/tests/recovery/fixtures/fc.mjs')
  const fixture = await failedCloseout()
  try {
    const pending = await supplied.exportSuppliedInput(input(), { clock })
    const request = { apiVersion: 'q4-workflow/v1', permitted: true, bundle: pending.export }
    expect(await importEvidence(request, { store: fixture.store })).toMatchObject({ exitCode: 1, error: 'LINEAGE_UNVERIFIED' })
    const preview = await reconcileEvidence(request, { store: fixture.store })
    expect(preview).toMatchObject({ exitCode: 1, status: 'reconciliation-required', error: 'LINEAGE_UNVERIFIED' })
    const resolved = await reconcileEvidence({ ...request, resolution: { action: 'new-work', binding: preview.reconciliation.binding,
      actor: 'fixture-operator', recordedAt: clock(), source: 'Explicit new-work instruction', reason: 'Verified absent identity' } }, { store: fixture.store })
    expect(resolved.export.expectedRevision).toBeNull()
    const imported = await importEvidence({ ...request, bundle: resolved.export }, { store: fixture.store })
    expect(imported.exitCode).toBe(0)
    const saved = await fixture.store.read(pending.export.id)
    expect(saved.snapshot).toEqual(pending.export.snapshot)
    expect(saved.recordedAt).toBe(clock())
    expect(saved.snapshot.eventTime.state).toBe('unknown')
  } finally { fixture.cleanup() }
})

test.each(['denied', 'unavailable'])('supplied facts remain bounded by a distinct %s source receipt', async status => {
  const receipt = { sourceId: 'external-source', kind: 'supplied-snapshot', status,
    coverage: 'Requested permitted source', presence: 'unknown', version: 'source-v1',
    asOf: null, omissions: ['Historical source facts unavailable'] }
  const result = await supplied.exportSuppliedInput(input(), { clock, source: { read: async () => ({ receipt }) } })
  expect(result.export.snapshot.sources).toEqual([receipt])
  expect(result.export.snapshot.symptom).toBeNull()
  expect(result.export.snapshot.eventTime.state).toBe('unknown')
  expect(result.export.snapshot.review.state).toBe('pending')
})

test('unsanitized source content cannot leak into a supplied-input recovery export', async () => {
  const receipt = { sourceId: 'external-source', status: 'partial', coverage: 'Supplied fields',
    content: 'synthetic-unsanitized-source', sanitized: false }
  const result = await supplied.exportSuppliedInput(input(), { clock, source: { read: async () => ({ receipt }) } })
  expect(result).toMatchObject({ exitCode: 1, error: 'UNSAFE_CONTENT' })
  expect(JSON.stringify(result)).not.toContain('synthetic-unsanitized-source')
})

test('unknown-lineage reconciliation validates candidate identity before issuing a decision binding', async () => {
  const { reconcileEvidence } = await import('../../../../../../lib/q4-workflow/recovery/reconcile.mjs')
  const pending = await supplied.exportSuppliedInput(input(), { clock })
  expect(await reconcileEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: pending.export,
    candidates: [{ id: '../foreign', source: 'Inventory', reason: 'Invalid candidate identity' }] }, { store: { read: async () => null } }))
    .toMatchObject({ exitCode: 1, error: 'UNSAFE_ID' })
})
