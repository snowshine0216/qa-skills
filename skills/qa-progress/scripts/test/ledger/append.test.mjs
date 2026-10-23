import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { appendAccepted } from '../../lib/ledger/append.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const open = () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'qa-progress-append-'))
  roots.push(root)
  return createEvidenceStore({ fixtureRoot: root, collection: 'progress' })
}
const envelope = { actor: 'synthetic-reporter', recordedAt: '2026-10-21T07:00:00+08:00' }
const record = sourceKey => ({ id: 'synthetic-confirmation', kind: 'synthetic-confirmation', sourceKey,
  payload: { answer: sourceKey } })

test('appendAccepted preserves implicit latest-revision appends and immutable replay envelopes for existing callers', async () => {
  const store = open()
  const first = await appendAccepted(store, record('first'), envelope)
  const second = await appendAccepted(store, record('second'), envelope)
  const replay = await appendAccepted(store, record('first'), { ...envelope, recordedAt: '2026-10-22T07:00:00+08:00' })
  expect(replay).toMatchObject({ revisionId: first.revisionId, replay: true })
  expect((await store.read(first.id)).history).toHaveLength(2)
  expect((await store.read(second.id)).revisionId).toBe(second.revisionId)
})

test('appendAccepted honors explicit absent and prior-revision preconditions without advancing stale writes', async () => {
  const store = open()
  const first = await appendAccepted(store, { ...record('first'), expectedRevision: null }, envelope)
  const second = await appendAccepted(store, { ...record('second'), expectedRevision: first.revisionId }, envelope)
  for (const expectedRevision of [null, first.revisionId]) {
    await expect(appendAccepted(store, { ...record('stale'), expectedRevision }, envelope)).rejects.toThrow('STALE_REVISION')
  }
  expect((await store.read(second.id)).history).toHaveLength(2)
  expect((await store.read(second.id)).revisionId).toBe(second.revisionId)
})
