import { describe, test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
// The measured `node` child bound. Missed by the skills/+bin/ bounding pass
// because this file is under neither root — which is the whole reason
// lib/tests/unbounded-exec.test.mjs walks every `.test.mjs` instead.
import { NODE_TIMEOUT_MS } from '../../test-support/childTimeouts.mjs'

const RUN = resolve(fileURLToPath(import.meta.url), '../../src/run.mjs')

const config = {
  baseUrl: 'https://host/MicroStrategyLibrary',
  stages: [{ name: 'sustain', concurrency: 3, durationSec: 5 }],
  pilot: { levels: [1, 2], holdSec: 5, maxErrorRate: 0.05 },
  breaker: { windowSec: 10, minSamples: 20, maxErrorRate: 0.1, maxP99Ms: 10000 },
  template: { interactions: [], errors: [], networkErrors: [], metadata: { userAgent: 'x', userId: 'U' } },
}

describe('run.mjs entry (dry-run)', () => {
  test('parses config and prints stages without sending any request', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lt-run-'))
    try {
      const cfgPath = join(dir, 'config.json')
      writeFileSync(cfgPath, JSON.stringify(config))
      const r = spawnSync(process.execPath, [RUN, '--mode', 'pilot', '--dry-run', '--config', cfgPath], {
        env: { ...process.env, LT_USER: 'Administrator', LT_PASS: 'secret' },
        encoding: 'utf8',
        timeout: NODE_TIMEOUT_MS,
      })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/dry-run/)
      expect(r.stdout).toMatch(/pilot-c1/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('exits non-zero when required env credentials are missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lt-run-'))
    try {
      const cfgPath = join(dir, 'config.json')
      writeFileSync(cfgPath, JSON.stringify(config))
      const env = { ...process.env }
      delete env.LT_USER
      delete env.LT_PASS
      const r = spawnSync(process.execPath, [RUN, '--dry-run', '--config', cfgPath], {
        env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      expect(r.status).toBe(1)
      expect(r.stderr).toMatch(/LT_USER/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
