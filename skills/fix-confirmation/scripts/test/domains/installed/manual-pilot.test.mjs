import { test, expect } from 'vitest'
import { cpSync, mkdtempSync, realpathSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

import { installation } from './fixtures/installation.mjs'
import { bundle } from './fixtures/fc-input.mjs'

// One node-dispatch child at the shared20s bound plus5s setup headroom.
test('physical installed dispatcher outside cwd automatically saves exact-target manual outcome pending review', () => {
  const f = installation()
  try {
    const input = join(f.outside, 'input.json'); writeFileSync(input, JSON.stringify(bundle()))
    const child = spawnSync('bash', [join(f.installed, 'bin/qa-skills'), 'run', 'fix-confirmation',
      '--input', input, '--fixture-root', join(f.root, 'state')], { cwd: f.outside, encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_QUIET: '1', QA_SKILLS_TELEMETRY: 'off' } })
    expect(child.status, child.stderr + child.stdout).toBe(0)
    const result = JSON.parse(child.stdout.trim().split('\n').at(-1))
    expect(result).toMatchObject({ verdict: 'confirmed', lifecycle: 'completed', review: { state: 'pending' },
      save: { verified: true }, target: bundle().input.target })
    expect(result.workId).toBeTypeOf('string')
  } finally { rmSync(f.root, { recursive: true, force: true }) }
}, 25000)
