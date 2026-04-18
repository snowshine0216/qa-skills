import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const HOOK = join(SKILL_ROOT, 'scripts', 'lib', 'costTrackerHook.mjs')

function runHook(args, { env = {} } = {}) {
  return spawnSync(process.execPath, [HOOK, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 15_000,
  })
}

describe('costTrackerHook subprocess', () => {
  it('start / end / aggregate round-trip writes cost_report.{json,md}', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-1',
        requested_source_families: ['jira'],
        deep_research_topics: [],
      }), 'utf8')
      // Provide one usage block so the report has non-zero tokens
      await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'),
        '## Usage\n\n- input_tokens: 100\n- output_tokens: 200\n', 'utf8').catch(async (e) => {
          if (e.code !== 'ENOENT') throw e
          const { mkdir } = await import('node:fs/promises')
          await mkdir(join(runDir, 'drafts'), { recursive: true })
          await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'),
            '## Usage\n\n- input_tokens: 100\n- output_tokens: 200\n', 'utf8')
        })

      expect(runHook(['start', runDir, 'phase4a', '1']).status).toBe(0)
      expect(runHook(['end',   runDir, 'phase4a', '1']).status).toBe(0)
      expect(runHook(['aggregate', runDir, '--run-id', 'BCIN-1']).status).toBe(0)

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(reportJson.run_id).toBe('BCIN-1')
      expect(reportJson.totals.input_tokens).toBe(100)
      expect(reportJson.totals.output_tokens).toBe(200)

      const reportMd = await readFile(join(runDir, 'cost_report.md'), 'utf8')
      expect(reportMd).toContain('# Cost Report — BCIN-1')
      expect(reportMd).toContain('phase4a')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('aggregate degrades gracefully when task.json is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      // No task.json, no events — aggregate should still exit 0 and write an
      // empty-ish report (fire-and-forget contract).
      const result = runHook(['aggregate', runDir, '--run-id', 'X'])
      expect(result.status).toBe(0)
      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(reportJson.stages).toEqual([])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('missing ## Usage block triggers estimator fallback (source=estimated)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-1',
        requested_source_families: [],
        deep_research_topics: [],
        phase4a_round: 1,
      }), 'utf8')
      const { mkdir } = await import('node:fs/promises')
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      // 40 chars, no ## Usage block → estimator outputs ~10 tokens
      await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'), 'x'.repeat(40), 'utf8')

      runHook(['start', runDir, 'phase4a', '1'])
      runHook(['end',   runDir, 'phase4a', '1'])
      runHook(['aggregate', runDir, '--run-id', 'BCIN-1'])

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      const row = reportJson.stages.find((s) => s.stage === 'phase4a')
      expect(row.tokens_source).toBe('estimated')
      expect(row.tokens.output).toBe(10)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
