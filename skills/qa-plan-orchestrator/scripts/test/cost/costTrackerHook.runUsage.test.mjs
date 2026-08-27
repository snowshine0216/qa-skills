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

const TASK = JSON.stringify({ feature_id: 'BCIN-RU', requested_source_families: [], deep_research_topics: [] })

describe('costTrackerHook aggregate — run_usage wiring (BCIN-8324 #1 / BCVE-8234 #9)', () => {
  it('populates run_usage and run-level totals from run_usage.json when present', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-runusage-'))
    try {
      await writeFile(join(runDir, 'task.json'), TASK, 'utf8')
      await writeFile(join(runDir, 'run_usage.json'), JSON.stringify({
        input_tokens: 1000, output_tokens: 2000, cache_read_tokens: 100, cache_creation_tokens: 0, total_tokens: 3100,
      }), 'utf8')

      expect(runHook(['aggregate', runDir, '--run-id', 'BCIN-RU']).status).toBe(0)

      const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(report.run_usage).not.toBeNull()
      expect(report.run_usage.tokens.input).toBe(1000)
      expect(report.totals.input_tokens).toBe(1000)
      expect(report.totals.output_tokens).toBe(2000)
      expect(report.totals.cache_read_tokens).toBe(100)
      expect(report.totals.total_tokens).toBe(3100)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('leaves run_usage null when run_usage.json is absent (no regression)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-runusage-'))
    try {
      await writeFile(join(runDir, 'task.json'), TASK, 'utf8')
      expect(runHook(['aggregate', runDir, '--run-id', 'BCIN-RU']).status).toBe(0)
      const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(report.run_usage).toBeNull()
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
