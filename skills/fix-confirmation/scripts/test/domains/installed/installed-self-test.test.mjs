import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { installation } from './fixtures/installation.mjs'
import { retain } from './fixtures/retain.mjs'

// The aggregate walk took 20.8104s under concurrent full-suite load; 45s leaves ~2.16x margin.
// A 50s test budget adds 5s for installation. Individual public commands retain their 20s bound.
const INSTALLED_WALK_TIMEOUT_MS = 45_000

test('test-only installed self-test walks the fix-confirmation public flow from outside cwd', () => {
  const f = installation()
  try {
    const runner = join(f.installed, 'skills/fix-confirmation/scripts/test/domains/installed/fixtures/walk.mjs')
    const child = spawnSync(process.execPath, [runner, f.installed, f.outside, f.state], {
      cwd: f.outside, timeout: INSTALLED_WALK_TIMEOUT_MS, encoding: 'utf8', env: { ...process.env, NODE_PATH: '', QA_SKILLS_TELEMETRY: 'off' } })
    expect(child.status, child.stderr + child.stdout).toBe(0)
    const result = JSON.parse(child.stdout)
    expect(result).toMatchObject({ status: 'fix-confirmation-walk-complete', attemptCount: 3, verdict: 'confirmed', review: 'pending' })
    expect(f.manifest.some(row => row.path === '.env' || row.path.startsWith('.git/'))).toBe(false)
    retain('public-installed-self-test-walk', f, { child: { exit: child.status, stdout: child.stdout, stderr: child.stderr }, result })
  } finally { f.cleanup() }
}, 50_000)
