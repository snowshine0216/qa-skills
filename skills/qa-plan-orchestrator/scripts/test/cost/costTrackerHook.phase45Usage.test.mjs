import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const HOOK = join(SKILL_ROOT, 'scripts', 'lib', 'cost', 'costTrackerHook.mjs')

function runHook(args) {
  return spawnSync(process.execPath, [HOOK, ...args], { encoding: 'utf8', env: process.env, timeout: NODE_TIMEOUT_MS })
}

describe('costTrackerHook — phase4_5 xf-audit usage (no longer not_reported)', () => {
  it('reports phase4_5 as estimated with input (from prompt sidecar) and output', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-xf-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCVE-XF', requested_source_families: [], deep_research_topics: [],
      }), 'utf8')
      // The xf-audit deliverable (output proxy) and its dispatched prompt sidecar (input proxy).
      await writeFile(join(runDir, 'xf_audit.json'), JSON.stringify({ verdicts: [{ id: 'x', verdict: 'SKIPPED' }] }) + '\n'.repeat(20), 'utf8')
      await writeFile(join(runDir, 'xf_audit.json.prompt.txt'), 'reservoir pattern context '.repeat(400), 'utf8')

      expect(runHook(['start', runDir, 'phase4_5', '1']).status).toBe(0)
      expect(runHook(['end', runDir, 'phase4_5', '1']).status).toBe(0)
      expect(runHook(['aggregate', runDir, '--run-id', 'BCVE-XF']).status).toBe(0)

      const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      const row = report.stages.find((s) => s.stage === 'phase4_5')
      expect(row).toBeDefined()
      expect(row.tokens_source).not.toBe('not_reported')
      expect(row.tokens_source).toBe('estimated')
      expect(row.tokens.input).toBeGreaterThan(0)
      expect(row.tokens.output).toBeGreaterThan(0)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  }, 65000)
})
