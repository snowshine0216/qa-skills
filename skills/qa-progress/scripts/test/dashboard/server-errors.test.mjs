import { it, expect } from 'vitest'
import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

function readResponse(url, path, method = 'GET', headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request(url, { path, method, headers, agent: false }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString(), headers: res.headers }))
    })
    // Report only the category: URL parser errors may contain request bytes.
    req.on('error', error => reject(new Error(`CLIENT_${error.code ?? 'ERROR'}`)))
    req.setTimeout(2000, () => req.destroy(new Error('TIMEOUT')))
    req.end()
  })
}

async function syntheticIndex(root) {
  const sourcePath = join(root, 'source.json'), dbPath = join(root, 'review.sqlite')
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'synthetic', items: [] })
  writeFileSync(sourcePath, bytes)
  await rebuildIndex({ root, dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [
    { id: 'synthetic', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) }] } })
  return { sourcePath, dbPath }
}

function ready(child) {
  return new Promise((resolve, reject) => {
    child.once('message', resolve)
    child.once('error', () => reject(new Error('FIXTURE_START_FAILED')))
    child.once('exit', code => reject(new Error(`FIXTURE_EXIT_${code}`)))
  })
}

async function checkPreservedResponses(url, dbPath) {
  expect((await readResponse(url, '/api/items?period=daily&date=2026-10-26')).status).toBe(200)
  const head = await readResponse(url, '/', 'HEAD')
  expect([head.status, head.body]).toEqual([200, ''])
  expect((await readResponse(url, '/api/items', 'POST')).status).toBe(405)
  expect((await readResponse(url, '/api/items', 'GET', { host: 'localhost' })).status).toBe(403)
  expect((await readResponse(url, '/api/items?period=wrong')).status).toBe(400)
  renameSync(dbPath, `${dbPath}.held`)
  try {
    const unavailable = await readResponse(url, '/api/items')
    expect(unavailable.status).toBe(503)
    expect(unavailable.body === JSON.stringify({ error: 'INDEX_UNAVAILABLE' })).toBe(true)
  } finally { renameSync(`${dbPath}.held`, dbPath) }
}

it('contains invalid request-target parsing and remains read-only and available in the same process', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'dashboard-server-errors-')))
  let child
  try {
    const { sourcePath, dbPath } = await syntheticIndex(root)
    const hashes = () => [sourcePath, dbPath].map(path => sha256(readFileSync(path)))
    const before = hashes()
    child = spawn(process.execPath, [fileURLToPath(new URL('./fixtures/server-child.mjs', import.meta.url)), root, dbPath],
      { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], timeout: NODE_TIMEOUT_MS })
    const { url } = await ready(child)
    expect(new URL(url).hostname).toBe('127.0.0.1')
    // Synthetic validation category: replace the fixture's numeric port with a label.
    const target = `${url.replace(new URL(url).port, 'invalid-port')}/api/items`
    for (const method of ['GET', 'GET', 'HEAD']) {
      const invalid = await readResponse(url, target, method)
      expect(invalid.status).toBe(400)
      expect(invalid.body === (method === 'HEAD' ? '' : JSON.stringify({ error: 'INVALID_REQUEST' }))).toBe(true)
      expect(invalid.headers['cache-control']).toBe('no-store')
    }
    expect((await readResponse(url, '/api/items')).status).toBe(200)
    expect(child.exitCode).toBe(null)
    await checkPreservedResponses(url, dbPath)
    expect(hashes()).toEqual(before)
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const closed = once(child, 'close')
      child.kill('SIGKILL')
      await closed
    }
    rmSync(root, { recursive: true, force: true })
  }
}, NODE_TIMEOUT_MS + 5000)
