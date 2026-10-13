import { expect, test } from 'vitest'
import { exportEvidence } from '../../recovery/export.mjs'
import { importEvidence } from '../../recovery/import.mjs'
import { createEvidenceReader } from '../../review/integrity.mjs'
import { failedCloseout, request } from './fixtures/fc.mjs'

const exporting = (bundle, payload) => exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true,
  append: { id: bundle.id, kind: bundle.kind, expectedRevision: bundle.expectedRevision, sourceKey: bundle.sourceKey,
    actor: bundle.actor, recordedAt: bundle.recordedAt, payload } }).export

test('missing owning evidence remains an explicit limitation after saved import and creates no reviewed confirmation', async () => {
  const fixture = await failedCloseout()
  try {
    const payload = { ...fixture.bundle.snapshot, verdict: 'inconclusive', observations: [{ checkId: 'repro',
      evidence: [{ path: 'missing.txt', sha256: 'a'.repeat(64), sanitized: true, accessible: false, integrity: false }] }] }
    const bundle = exporting(fixture.bundle, payload)
    const result = await importEvidence(request(bundle), { store: fixture.store, evidenceReader: createEvidenceReader({ root: fixture.root }) })
    expect(result).toMatchObject({ exitCode: 0, status: 'imported', verifiedConfirmation: false,
      integrity: { valid: false, issues: [{ status: 'missing' }] } })
    expect((await fixture.store.read(bundle.id)).snapshot.review.state).toBe('pending')
    expect((await fixture.store.read(bundle.id)).snapshot).toEqual(payload)
  } finally { fixture.cleanup() }
})

test('an escaping owning evidence reference is rejected rather than copied or acknowledged', async () => {
  const fixture = await failedCloseout()
  try {
    const payload = { ...fixture.bundle.snapshot, observations: [{ checkId: 'repro',
      evidence: [{ path: '../foreign.txt', sha256: 'a'.repeat(64), sanitized: true }] }] }
    const bundle = exporting(fixture.bundle, payload)
    expect(await importEvidence(request(bundle), { store: fixture.store, evidenceReader: createEvidenceReader({ root: fixture.root }) }))
      .toMatchObject({ exitCode: 1, error: 'UNSAFE_EVIDENCE', capture: { savedContribution: 0, pendingImport: true } })
    expect((await fixture.store.read(bundle.id)).snapshot.lifecycle).toBe('running')
  } finally { fixture.cleanup() }
})
