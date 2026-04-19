import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = fileURLToPath(new URL('..', import.meta.url))
const HOOK = join(SKILL_ROOT, 'lib/costTrackerHook.mjs')

function runHook(args) {
  return spawnSync(process.execPath, [HOOK, ...args], { encoding: 'utf8' })
}

async function seedFinalReportWithUsage(dir) {
  const content = `# Final Report\n\nContent.\n\n## Usage\n\n- input_tokens: 100\n- output_tokens: 50\n- cache_read_tokens: 0\n- cache_creation_tokens: 0\n`
  await writeFile(join(dir, 'final_report.md'), content, 'utf8')
}

async function seedScenarioResult(dir, id) {
  const payload = { scenario_id: id, status: 'pass', input_tokens: 200, output_tokens: 80, cache_read_tokens: 0, cache_creation_tokens: 0 }
  await writeFile(join(dir, `scenario_result_${id}.json`), JSON.stringify(payload), 'utf8')
}

describe('costTrackerHook.aggregate with dynamic stage map', () => {
  it('reports non-zero tokens for final_report and each scenario', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-integ-'))
    await writeFile(join(dir, 'task.json'), JSON.stringify({
      run_id: 'TEST-1',
      scenarios: [{ id: 'scenario-01' }, { id: 'scenario-02' }],
    }), 'utf8')
    await seedFinalReportWithUsage(dir)
    await seedScenarioResult(dir, 'scenario-01')
    await seedScenarioResult(dir, 'scenario-02')

    runHook(['start', dir, 'final_report'])
    runHook(['end', dir, 'final_report'])
    const { status } = runHook(['aggregate', dir, '--run-id', 'TEST-1'])
    expect(status).toBe(0)

    const report = JSON.parse(await readFile(join(dir, 'cost_report.json'), 'utf8'))
    const finalStage = report.stages.find(s => s.stage === 'final_report')
    expect(finalStage).toBeDefined()
    expect(finalStage.tokens.input).toBe(100)
    expect(finalStage.tokens.output).toBe(50)

    const exec01 = report.stages.find(s => s.stage === 'execution::scenario-01')
    expect(exec01).toBeDefined()
    expect(exec01.tokens.input + exec01.tokens.output).toBeGreaterThan(0)

    await rm(dir, { recursive: true, force: true })
  })

  it('falls back to estimator when a mapped file exists without ## Usage block', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-integ-'))
    await writeFile(join(dir, 'task.json'), JSON.stringify({ run_id: 'TEST-2' }), 'utf8')
    await writeFile(join(dir, 'dependency_classification.md'), 'Some plain text without a Usage block. '.repeat(200), 'utf8')
    runHook(['start', dir, 'dependency_classification'])
    runHook(['end', dir, 'dependency_classification'])
    const { status } = runHook(['aggregate', dir, '--run-id', 'TEST-2'])
    expect(status).toBe(0)
    const report = JSON.parse(await readFile(join(dir, 'cost_report.json'), 'utf8'))
    const depStage = report.stages.find(s => s.stage === 'dependency_classification')
    expect(depStage).toBeDefined()
    expect(depStage.tokens_source).toBe('estimated')
    expect(depStage.tokens.output).toBeGreaterThan(0)
    await rm(dir, { recursive: true, force: true })
  })
})
