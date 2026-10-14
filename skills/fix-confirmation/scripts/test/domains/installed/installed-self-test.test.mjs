import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { installation } from './fixtures/installation.mjs'
import { retain } from './fixtures/retain.mjs'

//One20s node child plus5s setup headroom; observed complete walk6.4s at prior focused stage.
test('test-only installed self-test walks existing public commands from a fresh outside-cwd process', () => {
  const f = installation()
  try {
    const runner = join(f.installed, 'skills/fix-confirmation/scripts/test/domains/installed/fixtures/walk.mjs')
    const destination = join(f.outside, 'walk.json')
    const child = spawnSync(process.execPath, [runner, f.installed, f.outside, f.state, destination], {
      cwd: f.outside, timeout: NODE_TIMEOUT_MS, encoding: 'utf8', env: { ...process.env, NODE_PATH: '', QA_SKILLS_TELEMETRY: 'off' } })
    expect(child.status, child.stderr + child.stdout).toBe(0)
    const result = JSON.parse(child.stdout)
    expect(result).toMatchObject({ status: 'software-walk-complete', weekly: 'accepted', monthly: 'accepted',
      operationalProof: false, universalProductSelfTestFlag: false })
    const retained = JSON.parse(readFileSync(destination, 'utf8'))
    expect(retained.result.analytic.result.projection.quarters.Q3.median).toBe(62)
    expect(retained.result.fc.resumed.attemptCount).toBe(3)
    expect(retained.manifest.some(row => row.path === '.env' || row.path.startsWith('.git/'))).toBe(false)
    retain('public-installed-self-test-walk', f, { child: { exit: child.status, stdout: child.stdout, stderr: child.stderr }, retained })
  } finally { f.cleanup() }
}, 25000)
