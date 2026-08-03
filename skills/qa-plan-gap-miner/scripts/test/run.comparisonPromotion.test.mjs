import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const outputs = []
const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(TEST_DIR, '../../../..')
afterEach(() => outputs.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })))

describe('--from-plan-comparison', () => {
  it('writes staged proposals, rejection review, lineage, and projection evidence', () => {
    const output = mkdtempSync(join(tmpdir(), 'gap-promotion-'))
    outputs.push(output)
    const fixture = join(TEST_DIR, 'fixtures/comparison/approved-generalizable.json')
    const result = spawnSync('bash', [
      'skills/qa-plan-gap-miner/scripts/run.sh',
      '--from-plan-comparison', fixture,
      '--output', output,
    ], { cwd: REPO_ROOT, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })

    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('XF_PROPOSALS: 1')
    expect(existsSync(join(output, 'xf-proposals.json'))).toBe(true)
    expect(existsSync(join(output, 'projected-reservoir.json'))).toBe(true)
    expect(existsSync(join(output, 'generalizability-review.md'))).toBe(true)
    expect(existsSync(join(output, 'lineage.json'))).toBe(true)
    const manifest = JSON.parse(readFileSync(join(output, 'xf-proposals.json'), 'utf8'))
    expect(manifest.proposals).toHaveLength(1)
    expect(manifest.rejected).toHaveLength(1)
  }, 65000)
})
