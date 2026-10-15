import { expect, test } from 'vitest'
import { exportEvidence } from '../../recovery/export.mjs'
import { importEvidence } from '../../recovery/import.mjs'
import { failedCloseout, request } from './fixtures/fc.mjs'

const exporting = bundle => ({ apiVersion: 'q4-workflow/v1', permitted: true, append: { id: bundle.id,
  kind: bundle.kind, expectedRevision: bundle.expectedRevision, sourceKey: bundle.sourceKey,
  actor: bundle.actor, recordedAt: bundle.recordedAt, payload: bundle.snapshot } })

test('unsanitized retained bytes never appear in an export or enter an imported revision', async () => {
  const fixture = await failedCloseout()
  try {
    const raw = 'Synthetic unsanitized content'
    const snapshot = { ...fixture.bundle.snapshot, observations: [{ checkId: 'repro', evidence: [{ content: raw, sanitized: false }] }] }
    const unsafe = { ...fixture.bundle, snapshot }
    const exported = exportEvidence(exporting(unsafe))
    expect(exported).toMatchObject({ exitCode: 1, error: 'UNSAFE_CONTENT' })
    expect(JSON.stringify(exported)).not.toContain(raw)
    expect(await importEvidence(request(unsafe), { store: fixture.store })).toMatchObject({ exitCode: 1, error: 'UNSAFE_CONTENT' })
    expect((await fixture.store.read(fixture.bundle.id)).snapshot.lifecycle).toBe('running')
  } finally { fixture.cleanup() }
})

test('explicit aggregate identity cannot conflict with the contained work identity', async () => {
  const fixture = await failedCloseout()
  try {
    const changed = { ...fixture.bundle, id: 'work-other' }
    expect(exportEvidence(exporting(changed))).toMatchObject({ exitCode: 1, error: 'IDENTITY_CONFLICT' })
    expect(await importEvidence(request(changed), { store: fixture.store })).toMatchObject({ exitCode: 1, error: 'IDENTITY_CONFLICT' })
    expect(await fixture.store.read('work-other')).toBeNull()
  } finally { fixture.cleanup() }
})

test('export detects retained evidence byte/hash drift instead of creating a fresh trusted revision', async () => {
  const fixture = await failedCloseout()
  try {
    const observation = fixture.bundle.snapshot.observations[0]
    const changed = { ...fixture.bundle, snapshot: { ...fixture.bundle.snapshot, observations: [{ ...observation,
      evidence: [{ ...observation.evidence[0], content: 'Different sanitized bytes' }] }] } }
    expect(exportEvidence(exporting(changed))).toMatchObject({ exitCode: 1, error: 'INTEGRITY_FAILURE' })
    expect((await fixture.store.read(fixture.bundle.id)).snapshot.lifecycle).toBe('running')
  } finally { fixture.cleanup() }
})

test.each([{ token: 'synthetic-secret' }, { restricted: true, content: 'synthetic-restricted' },
  { note: 'password=synthetic-secret' }])('credentials and restricted payload never enter draft exports or imported records', async unsafe => {
  const fixture = await failedCloseout()
  try {
    const bundle = { ...fixture.bundle, snapshot: { ...fixture.bundle.snapshot, unsafe } }
    const exported = exportEvidence(exporting(bundle))
    const imported = await importEvidence(request(bundle), { store: fixture.store })
    for (const result of [exported, imported]) {
      expect(result).toMatchObject({ exitCode: 1, error: 'UNSAFE_CONTENT', save: { verified: false } })
      expect(JSON.stringify(result)).not.toContain('synthetic-secret')
      expect(JSON.stringify(result)).not.toContain('synthetic-restricted')
    }
    expect((await fixture.store.read(bundle.id)).snapshot.lifecycle).toBe('running')
  } finally { fixture.cleanup() }
})

test('unsupported source-read status is a contract error rather than fabricated source authority', async () => {
  const fixture = await failedCloseout()
  try {
    const bundle = { ...fixture.bundle, snapshot: { ...fixture.bundle.snapshot,
      sources: [{ sourceId: 'external-source', status: 'trusted', coverage: 'Unsupported read claim' }] } }
    expect(exportEvidence(exporting(bundle))).toMatchObject({ exitCode: 1, error: 'INVALID_SOURCE_RECEIPT' })
    expect(await importEvidence(request(bundle), { store: fixture.store })).toMatchObject({ exitCode: 1, error: 'INVALID_SOURCE_RECEIPT' })
  } finally { fixture.cleanup() }
})
