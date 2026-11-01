import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { applicationPaths } from '../../../lib/dashboard/record-store.mjs'

// Initial, repeat, unknown-schema and changed-source CLI calls, plus shared setup headroom.
const REGISTRATION_TEST_TIMEOUT_MS = 4 * NODE_TIMEOUT_MS + 5000
const cliPath = fileURLToPath(new URL('../../../dashboard.mjs', import.meta.url))

it('operator register validates immutable input and publishes only the Sync catalog', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'script-register-')))
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: 'supplied', observedAt: '2026-10-30T01:00:00Z', items: [] })
  const source = { id: 'supplied', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) }
  writeFileSync(join(root, 'source.json'), bytes)
  writeFileSync(join(root, 'manifest.json'), JSON.stringify({ schema: 'qa-progress-dashboard-intake/v1', sources: [source] }))
  const run = () => spawnSync(process.execPath, [cliPath, 'register', '--root', root, '--manifest', join(root, 'manifest.json')], { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  try {
    const result = run()
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ status: 'registered', registered: 1, rejected: [] })
    expect(JSON.parse(readFileSync(join(root, 'output/qa-progress/dashboard/intake.json'))).sources).toEqual([source])
    expect(existsSync(applicationPaths(root).dbPath)).toBe(false)
    expect(existsSync(join(root, 'output/qa-progress/dashboard/review.sqlite'))).toBe(false)
    expect(run().status).toBe(0)
    writeFileSync(join(root, 'manifest.json'), JSON.stringify({ schema: 'unknown', sources: [source] }))
    expect(run().status).toBe(1)
    writeFileSync(join(root, 'manifest.json'), JSON.stringify({ schema: 'qa-progress-dashboard-intake/v1', sources: [source] }))
    writeFileSync(join(root, 'source.json'), '{}')
    expect(run().status).toBe(1)
    expect(readFileSync(join(root, 'source.json'), 'utf8')).toBe('{}')
  } finally { rmSync(root, { recursive: true, force: true }) }
}, REGISTRATION_TEST_TIMEOUT_MS)
