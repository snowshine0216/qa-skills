import { expect, it } from 'vitest'
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { sha256 } from '../../lib/dashboard/source.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const cli = 'skills/qa-progress/scripts/dashboard.mjs'

async function startCliServer(shared) {
  const child = spawn(process.execPath, [cli, 'serve', ...shared, '--port', '0'],
    { stdio: ['ignore', 'pipe', 'pipe'], timeout: NODE_TIMEOUT_MS })
  const url = await new Promise((resolve, reject) => {
    child.stdout.once('data', chunk => { try { resolve(JSON.parse(String(chunk)).url) } catch (error) { reject(error) } })
    child.once('exit', code => reject(new Error(`early exit ${code}`)))
  })
  return { child, url }
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const closed = once(child, 'close')
  child.kill()
  await closed
}

it('preserves the launcher and correction across a fresh backend process with temporary stores', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-record-cli-')))
  const reviewDb = join(root, 'review.sqlite'), appDb = join(root, 'metrics.sqlite')
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/source.json',
    observedAt: '2026-10-27T03:00:00Z', items: [{ id: 'jira:4001', key: 'SYN-4001', stream: 'rtt',
      kind: 'verification', outcome: 'ai-verify-failed', eventTime: '2026-10-27T01:00:00Z',
      sourceRef: 'evidence/SYN-4001.json', metadata: { issueId: '4001' } }] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(root, 'source.json'), bytes)
  writeFileSync(join(root, 'manifest.json'), JSON.stringify({ schema: 'qa-progress-dashboard-intake/v1', sources: [
    { id: 'verification-4001', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
  ] }))
  const shared = ['--root', root, '--db', reviewDb, '--app-db', appDb]
  let running
  try {
    const intake = spawnSync(process.execPath, [cli, 'intake', ...shared, '--manifest', join(root, 'manifest.json')],
      { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(intake.status, intake.stderr).toBe(0)
    running = await startCliServer(shared)
    const response = await fetch(`${running.url}/api/records/jira%3A4001`)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ id: 'jira:4001', effectiveValue: 'ai-verify-failed' })
    const saved = await fetch(`${running.url}/api/records/jira%3A4001/corrections`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
      body: JSON.stringify({ action: 'correct', expectedRevision: 1, mutationId: 'fresh-process-4001',
        value: 'ai-verify-pass', reason: 'Persist across a fresh backend process.' }),
    })
    expect(saved.status).toBe(200)
    await stopChild(running.child)
    running = await startCliServer(shared)
    const reopened = await fetch(`${running.url}/api/records/jira%3A4001`)
    expect(await reopened.json()).toMatchObject({ revision: 2, effectiveValue: 'ai-verify-pass',
      history: [expect.objectContaining({ mutationId: 'fresh-process-4001' })] })
  } finally {
    await stopChild(running?.child)
    rmSync(root, { recursive: true, force: true })
  }
// Intake plus two fresh serve processes, with five seconds for setup and assertions.
}, NODE_TIMEOUT_MS * 3 + 5000)

it('rejects canonical database aliases at the CLI before creating either store', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-record-cli-alias-')))
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: 'fixture',
    observedAt: '2026-10-27T03:00:00Z', items: [] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(root, 'source.json'), bytes)
  writeFileSync(join(root, 'manifest.json'), JSON.stringify({ schema: 'qa-progress-dashboard-intake/v1', sources: [
    { id: 'empty', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
  ] }))
  try {
    const same = join(root, 'same.sqlite')
    const result = spawnSync(process.execPath, [cli, 'intake', '--root', root, '--db', join(root, 'x', '..', 'same.sqlite'),
      '--app-db', same, '--manifest', join(root, 'manifest.json')], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('DATABASE_PATH_CONFLICT')
    expect(existsSync(same)).toBe(false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
