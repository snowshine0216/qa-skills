import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, writeFile, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const HOOK = join(SKILL_ROOT, 'scripts', 'lib', 'cost', 'costTrackerHook.mjs')

// Minimal test: drive the hook directly from Node (the same way run-eval.mjs
// will call it) and verify the run-dir ends up with a cost_report.
describe('run-eval cost integration (drive via CLI subprocess)', () => {
  it('cost hook CLI round-trip produces a cost_report.json with correct token totals', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'eval-cost-'))
    try {
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-7289', requested_source_families: [], deep_research_topics: [],
        phase4a_round: 1,
      }), 'utf8')
      await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'),
        '## Usage\n\n- input_tokens: 1\n- output_tokens: 2\n', 'utf8')

      // Seed events as run-eval would after calling cmdStartEnd around each phase
      expect(spawnSync(process.execPath, [HOOK, 'start', runDir, 'phase4a', '1'], { timeout: NODE_TIMEOUT_MS }).status).toBe(0)
      expect(spawnSync(process.execPath, [HOOK, 'end',   runDir, 'phase4a', '1'], { timeout: NODE_TIMEOUT_MS }).status).toBe(0)
      expect(spawnSync(process.execPath, [HOOK, 'aggregate', runDir, '--run-id', 'BCIN-7289'], { timeout: NODE_TIMEOUT_MS }).status).toBe(0)

      const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(report.totals.output_tokens).toBe(2)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  }, 65000)
})
