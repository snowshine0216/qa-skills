import { expect, test } from 'vitest'
import * as recovery from '../../recovery/import.mjs'
import { failedCloseout, request, instant } from './fixtures/fc.mjs'

test('failed FC closeout imports its original revision and exact source-bound bytes after independent readback', async () => {
  const fixture = await failedCloseout()
  try {
    const before = await fixture.store.read('work-recovery')
    expect(fixture.result.save).toMatchObject({ status: 'unsaved', verified: false })
    expect(typeof recovery.importEvidence).toBe('function')
    const result = await recovery.importEvidence(request(fixture.bundle), { store: fixture.store })
    expect(result).toMatchObject({ exitCode: 0, status: 'imported', id: 'work-recovery',
      revisionId: fixture.bundle.revision.revisionId, save: { status: 'saved', verified: true },
      capture: { savedContribution: 1, pendingImport: false } })
    const saved = await fixture.store.read(result.id)
    expect(saved.history.slice(0, -1)).toEqual(before.history)
    expect(saved.history).toHaveLength(before.history.length + 1)
    expect(saved.snapshot).toEqual(fixture.bundle.snapshot)
    expect(saved.recordedAt).toBe(instant)
    expect(saved.snapshot.eventTime.state).toBe('unknown')
    expect(saved.snapshot.usage.state).toBe('unknown')
    expect(saved.receipt.bytesDigest).toBe(result.save.bytesDigest)
  } finally { fixture.cleanup() }
})

test('exact replay is a no-op and changed source payload is a typed conflict without altering saved work', async () => {
  const fixture = await failedCloseout()
  try {
    await recovery.importEvidence(request(fixture.bundle), { store: fixture.store })
    const before = await fixture.store.read(fixture.bundle.id)
    expect(await recovery.importEvidence(request(fixture.bundle), { store: fixture.store }))
      .toMatchObject({ exitCode: 0, status: 'replay', revisionId: before.revisionId,
        capture: { savedContribution: 0, pendingImport: false } })
    const changed = { ...fixture.bundle, snapshot: { ...fixture.bundle.snapshot, scope: 'Different supplied scope' } }
    expect(await recovery.importEvidence(request(changed), { store: fixture.store }))
      .toMatchObject({ exitCode: 1, status: 'conflict', error: 'SOURCE_CONFLICT', save: { verified: false },
        capture: { savedContribution: 0, pendingImport: true } })
    expect((await fixture.store.read(fixture.bundle.id)).history).toEqual(before.history)
  } finally { fixture.cleanup() }
})

test('altered revision identity is rejected before any append or saved-work contribution', async () => {
  const fixture = await failedCloseout()
  try {
    const before = await fixture.store.read(fixture.bundle.id)
    const changed = { ...fixture.bundle, revision: { ...fixture.bundle.revision, revisionId: 'revision-forged' } }
    expect(await recovery.importEvidence(request(changed), { store: fixture.store }))
      .toMatchObject({ exitCode: 1, error: 'INTEGRITY_FAILURE', capture: { savedContribution: 0, pendingImport: true } })
    expect((await fixture.store.read(fixture.bundle.id)).history).toEqual(before.history)
  } finally { fixture.cleanup() }
})

test('import requires explicit permission and supported contract before reading or writing', async () => {
  const fixture = await failedCloseout()
  try {
    const before = await fixture.store.read(fixture.bundle.id)
    for (const supplied of [{ ...request(fixture.bundle), permitted: false },
      { ...request(fixture.bundle), apiVersion: 'q4-workflow/v2' },
      request({ ...fixture.bundle, schema: 'q4-workflow-evidence/v2' })]) {
      const result = await recovery.importEvidence(supplied, { store: fixture.store })
      expect(result.exitCode).toBe(1)
      expect(result.save.verified).toBe(false)
      expect((await fixture.store.read(fixture.bundle.id)).history).toEqual(before.history)
    }
  } finally { fixture.cleanup() }
})

test('a mismatched independent readback cannot acknowledge or count an import as saved', async () => {
  const fixture = await failedCloseout()
  try {
    const store = { ...fixture.store, read: async (...args) => {
      const saved = await fixture.store.read(...args)
      return saved && args[1]?.revision ? { ...saved, snapshot: { ...saved.snapshot, scope: 'Readback drift' } } : saved
    } }
    expect(await recovery.importEvidence(request(fixture.bundle), { store }))
      .toMatchObject({ exitCode: 3, error: 'READBACK_FAILURE', save: { status: 'unsaved', verified: false },
        capture: { savedContribution: 0, pendingImport: true } })
  } finally { fixture.cleanup() }
})

test('readback must match the original envelope actor and source, not just a claimed snapshot digest', async () => {
  const fixture = await failedCloseout()
  try {
    const store = { ...fixture.store, read: async (...args) => {
      const record = await fixture.store.read(...args)
      return record && args[1]?.revision ? { ...record, actor: 'forged-readback-actor' } : record
    } }
    expect(await recovery.importEvidence(request(fixture.bundle), { store }))
      .toMatchObject({ exitCode: 3, error: 'READBACK_FAILURE', save: { verified: false } })
  } finally { fixture.cleanup() }
})

test('denied and unavailable store reads have distinct safe receipts and never become saved', async () => {
  const fixture = await failedCloseout()
  try {
    for (const [code, error, status] of [['EACCES', 'STORE_DENIED', 'denied'], ['ECONNREFUSED', 'STORE_UNAVAILABLE', 'unavailable']]) {
      const store = { ...fixture.store, read: async () => { throw Object.assign(new Error('password=synthetic-sensitive'), { code }) } }
      const result = await recovery.importEvidence(request(fixture.bundle), { store })
      expect(result).toMatchObject({ exitCode: 3, error, storeRead: { status }, save: { verified: false },
        capture: { savedContribution: 0, pendingImport: true } })
      expect(JSON.stringify(result)).not.toContain('synthetic-sensitive')
      expect((await fixture.store.read(fixture.bundle.id)).snapshot.lifecycle).toBe('running')
    }
  } finally { fixture.cleanup() }
})

test.each(['beforeCommit', 'readback'])('real store %s fault retains prior history and leaves recovery pending', async point => {
  const fixture = await failedCloseout()
  try {
    const { createEvidenceStore } = await import('../../evidence/store.mjs')
    const { join } = await import('node:path')
    const before = await fixture.store.read(fixture.bundle.id)
    const store = createEvidenceStore({ fixtureRoot: join(fixture.root, 'records'), fault: stage => {
      if (stage === point) throw new Error('Synthetic atomic fault')
    } })
    expect(await recovery.importEvidence(request(fixture.bundle), { store }))
      .toMatchObject({ exitCode: 3, save: { status: 'unsaved', verified: false }, capture: { savedContribution: 0, pendingImport: true } })
    expect((await fixture.store.read(fixture.bundle.id)).history).toEqual(before.history)
  } finally { fixture.cleanup() }
})

test('competing exact imports share one original revision and preserve every earlier checkpoint', async () => {
  const fixture = await failedCloseout()
  try {
    const before = await fixture.store.read(fixture.bundle.id)
    const results = await Promise.all([recovery.importEvidence(request(fixture.bundle), { store: fixture.store }),
      recovery.importEvidence(request(fixture.bundle), { store: fixture.store })])
    expect(results.map(result => result.exitCode)).toEqual([0, 0])
    expect(results.map(result => result.status).sort()).toEqual(['imported', 'replay'])
    const after = await fixture.store.read(fixture.bundle.id)
    expect(after.history.slice(0, -1)).toEqual(before.history)
    expect(after.history).toHaveLength(before.history.length + 1)
    expect(after.revisionId).toBe(fixture.bundle.revision.revisionId)
  } finally { fixture.cleanup() }
})

test('external append adapter mutation cannot rewrite the supplied bundle or intended readback', async () => {
  const fixture = await failedCloseout()
  try {
    const original = structuredClone(fixture.bundle)
    const store = { ...fixture.store, append: async append => {
      const saved = await fixture.store.append(append)
      append.payload.scope = 'External adapter mutation'
      return saved
    } }
    const result = await recovery.importEvidence(request(fixture.bundle), { store })
    expect(result).toMatchObject({ exitCode: 0, status: 'imported' })
    expect(fixture.bundle).toEqual(original)
    expect((await fixture.store.read(fixture.bundle.id)).snapshot).toEqual(original.snapshot)
  } finally { fixture.cleanup() }
})

test('failed import returns the validated complete pending bundle for another explicit recovery attempt', async () => {
  const fixture = await failedCloseout()
  try {
    const result = await recovery.importEvidence(request(fixture.bundle), { store: { ...fixture.store,
      append: async () => { throw Object.assign(new Error('Synthetic denied append'), { code: 'EACCES' }) } } })
    expect(result).toMatchObject({ exitCode: 3, error: 'STORE_DENIED', save: { status: 'unsaved', verified: false } })
    expect(result.export).toEqual(fixture.bundle)
    expect((await fixture.store.read(fixture.bundle.id)).snapshot.lifecycle).toBe('running')
  } finally { fixture.cleanup() }
})
