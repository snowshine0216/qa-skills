import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
const cli = 'skills/qa-progress/scripts/dashboard.mjs'
// Intake + live server, with the spawn-budget gate's 5s setup headroom.
it('real CLI rebuild/serve is read-only, supports HEAD and restricts evidence to hash-verified intake', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-http-')))
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'test', items: [] })
  writeFileSync(join(root, 'source.json'), bytes)
  writeFileSync(join(root, 'reports.zip'), 'immutable package')
  writeFileSync(join(root, 'manifest.json'), JSON.stringify({ schema: 'qa-progress-dashboard-intake/v1', sources: [
    { id: 'test', path: 'source.json', sha256: sha256(bytes), type: 'item-snapshot', downloads: [{ path: 'reports.zip', sha256: sha256('immutable package') }] }] }))
  const base = ['--root', root, '--db', join(root, 'review.sqlite')]
  const rebuild = spawnSync(process.execPath, [cli, 'intake', ...base, '--manifest', join(root, 'manifest.json')], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(rebuild.status, rebuild.stderr).toBe(0)
  const child = spawn(process.execPath, [cli, 'serve', ...base, '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], timeout: NODE_TIMEOUT_MS })
  try {
    const url = await new Promise((resolve, reject) => {
      child.stdout.once('data', chunk => { try { resolve(JSON.parse(String(chunk)).url) } catch (error) { reject(error) } })
      child.once('exit', code => reject(new Error(`early exit ${code}`)))
    })
    expect((await fetch(`${url}/api/items`)).status).toBe(200)
    expect((await fetch(`${url}/`, { method: 'HEAD' })).status).toBe(200)
    expect((await fetch(`${url}/api/items`, { method: 'POST', body: '{}' })).status).toBe(405)
    expect((await fetch(`${url}/source?path=/etc/passwd`)).status).toBe(404)
    expect((await fetch(`${url}/assets/%2e%2e%2fsource.mjs`)).status).toBe(404)
    expect(await (await fetch(`${url}/api/evidence?id=test`)).text()).toBe(bytes)
    expect((await fetch(`${url}/api/evidence?id=test&sourcePath=other.json&sourceSha256=${sha256(bytes)}`)).status)
      .toBe(404)
    expect((await fetch(`${url}/api/evidence?id=test&sourcePath=source.json&sourceSha256=${'f'.repeat(64)}`)).status)
      .toBe(404)
    expect(await (await fetch(`${url}/api/download?id=test&artifact=0`)).text()).toBe('immutable package')
    writeFileSync(join(root, 'source.json'), '{}')
    expect((await fetch(`${url}/api/evidence?id=test`)).status).toBe(409)
    expect((await fetch(`${url}/api/items?period=wrong&date=2026-10-26`)).status).toBe(400)
  } finally { child.kill(); rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS * 2 + 5000)
