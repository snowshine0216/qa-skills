import { afterEach, expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createSnapshotStore } from '../../lib/snapshot/store.mjs'
import { createNoProgressSnapshot, snapshotId, validSnapshot } from '../../lib/snapshot/schema.mjs'
import { createTriageServer } from '../../lib/http/server.mjs'
import { projection, OWNER } from './fixtures.mjs'

const roots = [], servers = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r))))
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

it('reads immutable persisted bytes, fails closed on corruption, and refuses to report a corrupt publication saved', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-snapshot-store-'))
  roots.push(outputDir)
  const snapshot = createNoProgressSnapshot({ projection: projection(), kind: 'reminder' })
  const store = createSnapshotStore({ outputDir })
  expect(await store.write(snapshot)).toEqual({ id: snapshot.id, asOf: snapshot.asOf })
  await store.write(snapshot)
  const server = createTriageServer({ snapshotStore: createSnapshotStore({ outputDir }),
    readProjection: async () => { throw new Error('pinned reads are independent of live') } })
  servers.push(server)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${server.address().port}/api/triage?view=no-progress&snapshot=${snapshot.id}&responsibleQe=${encodeURIComponent(OWNER)}`
  expect((await (await fetch(url)).json()).rows[0].issueKey).toBe('BCVE-1')
  await writeFile(join(outputDir, 'snapshots/no-progress/v1', `${snapshot.id}.json`), '{broken')
  expect((await fetch(url)).status).toBe(404)
  await expect(store.write(snapshot)).rejects.toThrow('snapshot_conflict')
  expect(await store.read('../../outside')).toBeNull()
})

it('rejects a correctly hashed snapshot whose rows do not satisfy the v1 read contract', async () => {
  const snapshot = createNoProgressSnapshot({ projection: projection() })
  const invalidRows = [[{}], snapshot.rows.map((row) => ({ ...row, latestComment: { excerpt: 'private' } }))]
  for (const rows of invalidRows) {
    const { id, ...body } = { ...snapshot, rows }
    const resigned = { ...body, id: snapshotId(body) }
    expect(validSnapshot(resigned)).toBe(false)
    await expect(createSnapshotStore({ outputDir: join(tmpdir(), 'cdt-snapshot-schema-unused') })
      .write(resigned)).rejects.toThrow('invalid_snapshot')
  }
})
