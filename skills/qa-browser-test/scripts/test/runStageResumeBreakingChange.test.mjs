import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE = join(REPO_ROOT, 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')

describe('runStage resume guard — breaking change', () => {
  it('non-init stage on a run with strategy_test_run_dir=null exits non-zero with clear error', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qabt-resume-guard-'))
    try {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        run_id: 'OLD', stages: { init: { status: 'completed' }, dependency_classification: { status: 'pending' } }, scenarios: [], status: 'in_progress',
      }))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'OLD', strategy_test_run_dir: null }))

      const result = spawnResilient(process.execPath, [RUNSTAGE, 'dependency_classification', runDir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(result.status).not.toBe(0)
      expect(result.stderr || result.stdout).toMatch(/strategy_test_run_dir/)
      expect(result.stderr || result.stdout).toMatch(/Start a fresh run/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
