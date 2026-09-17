import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { afterEach, describe, expect, test } from 'vitest'
import { inspectPersistedState, startPersistedServer } from './persisted-server.mjs'

const roots = []
const tempRoot = async () => {
  const root = await mkdtemp(join(tmpdir(), 'cdt-recovery-browser-'))
  roots.push(root)
  return root
}
const reservePort = () => new Promise((resolve, reject) => {
  const server = createServer(); server.once('error', reject)
  server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }))
})
const closeServer = server => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('persisted recovery server', () => {
  test('binds the exact requested isolated localhost port or fails when occupied', async () => {
    const reserved = await reservePort(); const port = reserved.port
    await closeServer(reserved.server)
    const harness = await startPersistedServer({ outputRoot: await tempRoot(), host: '127.0.0.1', port })
    try {
      expect(new URL(harness.url)).toMatchObject({ hostname: '127.0.0.1', port: String(port) })
    } finally { await harness.close() }

    const occupied = await reservePort()
    try {
      await expect(startPersistedServer({ outputRoot: await tempRoot(), host: '127.0.0.1', port: occupied.port }))
        .rejects.toMatchObject({ code: 'EADDRINUSE' })
    } finally { await closeServer(occupied.server) }
  })

  test('publishes a committed sanitized fixture through real writers and normal HTTP/static readers', async () => {
    const harness = await startPersistedServer({ outputRoot: await tempRoot() })
    try {
      const manager = await fetch(`${harness.url}/api/manager?release=25.12`)
      const body = await manager.json()
      const page = await fetch(harness.url)
      expect(manager.status).toBe(200)
      expect(page.status).toBe(200)
      expect(await page.text()).toContain('Customer Defect Trends')
      expect(body).toMatchObject({
        snapshotId: harness.identity.snapshotId,
        reviewRevision: harness.identity.reviewRevision,
        bundleVersion: harness.identity.bundleVersion,
        availability: 'full-inventory',
      })
      expect(harness.mode).toBe('candidate-isolated')
      expect(harness.projectionSource).toBe('persisted-reader')
    } finally {
      await harness.close()
    }
  })

  test('exposes missing CURRENT and corrupt release artifacts through production readers', async () => {
    const harness = await startPersistedServer({ outputRoot: await tempRoot() })
    await harness.close()
    await unlink(harness.paths.current)
    expect(await inspectPersistedState(harness.paths)).toMatchObject({ current: null })
    await writeFile(harness.paths.bundleArtifact, '{"corrupt":true}\n')
    expect(await inspectPersistedState(harness.paths)).toMatchObject({ bundle: { availability: 'failed' } })
  })
})
