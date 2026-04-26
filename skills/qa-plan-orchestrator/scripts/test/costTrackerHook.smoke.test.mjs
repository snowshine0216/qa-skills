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

  it('suggest prints SPAWN_MANIFEST: <path> to stdout for the improvement-suggester', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      // Seed a minimal cost_report.json and final plan so the manifest builder has inputs
      await writeFile(join(runDir, 'cost_report.json'), JSON.stringify({
        run_id: 'BCIN-1', stages: [], totals: {},
      }), 'utf8')
      await writeFile(join(runDir, 'qa_plan_final.md'), '# Final', 'utf8')

      const result = runHook(['suggest', runDir, '--run-id', 'BCIN-1'])
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      const manifestPath = result.stdout.match(/^SPAWN_MANIFEST: (\S+)/m)[1]
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
      expect(manifest.requests[0].openclaw.agentName).toBe('improvement-suggester')
      expect(manifest.requests[0].openclaw.args.output_file).toMatch(/improvement_suggestions\.md$/)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('suggest is idempotent: once improvement_suggestions.md exists, emits SUGGESTIONS_READY instead of SPAWN_MANIFEST', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      await writeFile(join(runDir, 'improvement_suggestions.md'), '## 1. done\n', 'utf8')
      const result = runHook(['suggest', runDir, '--run-id', 'BCIN-1'])
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/^SUGGESTIONS_READY: /m)
      expect(result.stdout).not.toMatch(/^SPAWN_MANIFEST: /m)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('file-issues writes github_issues_filed.json with no-suggestions skip when suggestions missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      const result = runHook(['file-issues', runDir, '--run-id', 'BCIN-1', '--dry-run'])
      expect(result.status).toBe(0)
      const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(filed.skipped).toBe('no-suggestions')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('file-issues honours FQPO_AUTO_SKIP_ISSUES=true and writes auto-mode skip', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      await writeFile(join(runDir, 'improvement_suggestions.md'), [
        '## 1. Fix stuff',
        '<!-- suggestion-meta',
        'category: performance',
        'severity: minor',
        'suggested_issue_title: Fix stuff',
        '-->',
        '**Finding:** f',
        '',
      ].join('\n'), 'utf8')

      const result = runHook(['file-issues', runDir, '--run-id', 'BCIN-1', '--dry-run'], {
        env: { FQPO_AUTO_SKIP_ISSUES: 'true' },
      })
      expect(result.status).toBe(0)
      const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(filed.skipped).toBe('auto-mode')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('open is idempotent and close records lifecycle duration across resumes', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-lifecycle-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-2',
        requested_source_families: [],
        deep_research_topics: [],
      }), 'utf8')

      expect(runHook(['open', runDir, 'phase4b', '2']).status).toBe(0)
      expect(runHook(['open', runDir, 'phase4b', '2']).status).toBe(0)
      expect(runHook(['close', runDir, 'phase4b', '2']).status).toBe(0)
      expect(runHook(['aggregate', runDir, '--run-id', 'BCIN-2']).status).toBe(0)

      const events = (await readFile(join(runDir, 'cost_events.jsonl'), 'utf8'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      expect(events.filter((event) => event.kind === 'start')).toHaveLength(1)
      expect(events.filter((event) => event.kind === 'end')).toHaveLength(1)

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(reportJson.stages).toHaveLength(1)
      expect(reportJson.stages[0]).toMatchObject({ stage: 'phase4b', attempt: 2 })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('fail closes an open lifecycle row with status=error', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-lifecycle-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-3' }), 'utf8')
      runHook(['open', runDir, 'phase6', '1'])
      runHook(['fail', runDir, 'phase6', '1', 'validator failed'])
      runHook(['aggregate', runDir, '--run-id', 'BCIN-3'])

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(reportJson.stages[0]).toMatchObject({
        stage: 'phase6',
        attempt: 1,
        status: 'error',
        error: 'validator failed',
      })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('aggregates lifecycle duration and tokens across r1/r2/r3 attempts', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-rounds-'))
    try {
      const { mkdir } = await import('node:fs/promises')
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-7624',
        requested_source_families: [],
        deep_research_topics: [],
        phase4b_round: 3,
      }), 'utf8')
      await writeFile(join(runDir, 'phase4b_output_r1.md'), '## Usage\n\n- input_tokens: 10\n- output_tokens: 20\n', 'utf8')
      await writeFile(join(runDir, 'drafts/qa_plan_phase4b_r2.md'), 'x'.repeat(80), 'utf8')
      await writeFile(join(runDir, 'phase4b_output_r3.md'), '## Usage\n\n- input_tokens: 30\n- output_tokens: 40\n', 'utf8')

      runHook(['open', runDir, 'phase4b', '1'])
      runHook(['close', runDir, 'phase4b', '1'])
      runHook(['open', runDir, 'phase4b', '2'])
      runHook(['close', runDir, 'phase4b', '2'])
      runHook(['open', runDir, 'phase4b', '3'])
      runHook(['close', runDir, 'phase4b', '3'])
      runHook(['aggregate', runDir, '--run-id', 'BCIN-7624'])

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      const phase4bRows = reportJson.stages.filter((stage) => stage.stage === 'phase4b')
      expect(phase4bRows.map((stage) => stage.attempt)).toEqual([1, 2, 3])
      expect(reportJson.totals.tokens_covered_stages).toBe(3)
      expect(reportJson.totals.input_tokens).toBe(40)
      expect(reportJson.totals.output_tokens).toBeGreaterThan(60)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
