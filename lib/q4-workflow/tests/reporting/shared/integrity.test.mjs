import { test, expect } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { digestBytes } from '../../../evidence/codec.mjs'
import { createEvidenceReader } from '../../../review/integrity.mjs'
import { runWeeklyAlignment, continueWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { setup, request } from '../weekly/fixtures/accepted-preview.mjs'
import { authored } from './fixtures/source-bundle.mjs'

test('retained expected source bytes changing after checkpoint prevent adoption despite unchanged source record head', async () => {
  const f = await setup()
  try {
    const content = 'Sanitized retained inventory bytes', path = join(f.root, 'retained.txt')
    writeFileSync(path, content)
    const head = await f.store.read(f.inventoryRef.id)
    const reference = { path: 'retained.txt', content, sha256: digestBytes(content), sanitized: true }
    const sources = head.snapshot.sources.map(source => ({ ...source, sha256: reference.sha256, evidence: [reference] }))
    const saved = await f.store.append({ id: head.id, kind: head.kind, expectedRevision: head.revisionId,
      sourceKey: 'fixture:retained-file', actor: 'fixture-owner', recordedAt: '2026-10-14T10:00:00+08:00',
      payload: { ...head.snapshot, sources } })
    const deps = { store: f.store, evidenceReader: createEvidenceReader({ root: f.root }) }
    const checkpoint = await runWeeklyAlignment(request({ id: saved.id, revisionId: saved.revisionId, digest: saved.digest }), deps)
    expect(checkpoint.exitCode).toBe(0)
    writeFileSync(path, 'Changed retained bytes')
    const result = await continueWeeklyAlignment({ apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
      expectedRevision: checkpoint.revisionId, actor: 'fixture-author', sourceKey: 'fixture:changed-bytes:adopt',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: authored(checkpoint) }, deps)
    expect(result).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
    expect((await f.store.read(checkpoint.id)).snapshot.phase).toBe('awaiting-authoring')
  } finally { f.cleanup() }
})
