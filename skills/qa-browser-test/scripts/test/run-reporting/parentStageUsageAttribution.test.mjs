import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeRunCostSnapshot } from '../../lib/run-reporting/costSnapshotIo.mjs'

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function writeEvents(runDir, stages) {
  const lines = stages.flatMap((stage, index) => {
    const minute = String(index).padStart(2, '0')
    return [
      JSON.stringify({
        kind: 'start', stage, attempt: 1, timestamp: `2026-09-10T12:${minute}:00.000Z`,
      }),
      JSON.stringify({
        kind: 'end', stage, attempt: 1, timestamp: `2026-09-10T12:${minute}:30.000Z`,
      }),
    ]
  })
  writeFileSync(join(runDir, 'events.jsonl'), `${lines.join('\n')}\n`, 'utf8')
}

function writeRunUsage(runDir, { runId, capturedKeys, totals }) {
  writeJson(join(runDir, 'run.json'), { run_id: runId })
  writeJson(join(runDir, 'run_usage.json'), {
    requested: true,
    captured_keys: capturedKeys,
    missing_keys: [],
    coverage_status: 'complete',
    breakdown_status: 'estimated_total_and_io',
    source: 'subagent_aggregate',
    totals: {
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      total_tokens: totals.input_tokens + totals.output_tokens,
      tokens_source: 'estimated',
      ...totals,
    },
  })
}

function stageRow(report, name) {
  return report.stages.find((stage) => stage.stage === name)
}

describe('parent stage usage attribution', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qbt-parent-attr-'))
    mkdirSync(join(runDir, 'scenarios'), { recursive: true })
    mkdirSync(join(runDir, 'objects'), { recursive: true })
  })
  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('attributes dep-classifier and final-report sidecars onto parent stage rows', async () => {
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEvents(runDir, ['init', 'user_plan_approval', 'dependency_classification', 'final_report'])
    writeJson(join(runDir, 'context/dep-classifier.usage.json'), {
      input_tokens: 300,
      output_tokens: 50,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      tokens_source: 'estimated_backfill',
    })
    writeJson(join(runDir, 'final-report.usage.json'), {
      input_tokens: 100,
      output_tokens: 30,
      tokens_source: 'usage.json',
    })
    writeRunUsage(runDir, {
      runId: 'BCIN-9446-parent-attr',
      capturedKeys: ['dep-classifier', 'final-report'],
      totals: { input_tokens: 400, output_tokens: 80 },
    })

    const report = await writeRunCostSnapshot(runDir)
    const dependencyClassification = stageRow(report, 'dependency_classification')
    const finalReport = stageRow(report, 'final_report')
    const init = stageRow(report, 'init')
    const userPlanApproval = stageRow(report, 'user_plan_approval')

    expect(dependencyClassification.tokens_source).not.toBe('not_reported')
    expect(dependencyClassification.tokens.input).toBe(300)
    expect(dependencyClassification.tokens.output).toBe(50)
    expect(finalReport.tokens_source).not.toBe('not_reported')
    expect(finalReport.tokens.input).toBe(100)
    expect(finalReport.tokens.output).toBe(30)
    expect(init.tokens_source).toBe('n/a')
    expect(userPlanApproval.tokens_source).toBe('n/a')
    expect(report.totals.input_tokens).toBe(400)
    expect(report.totals.output_tokens).toBe(80)
    expect(report.run_usage.tokens.input).toBe(400)
  })

  it('sums two test-plan-shard sidecars onto one test_plan parent row', async () => {
    mkdirSync(join(runDir, 'test_progress/shards'), { recursive: true })
    writeEvents(runDir, ['test_plan'])
    writeJson(join(runDir, 'test_progress/shards/test-plan-shard-library-01.usage.json'), {
      input_tokens: 10,
      output_tokens: 2,
      cache_read_tokens: 1,
      cache_creation_tokens: 3,
      tokens_source: 'agent_reported',
    })
    writeJson(join(runDir, 'test_progress/shards/test-plan-shard-library-02.usage.json'), {
      input_tokens: 90,
      output_tokens: 8,
      cache_read_tokens: 4,
      cache_creation_tokens: 5,
      tokens_source: 'agent_reported',
    })
    writeRunUsage(runDir, {
      runId: 'BCIN-9446-shard-sum',
      capturedKeys: ['test-plan-shard-library-01', 'test-plan-shard-library-02'],
      totals: { input_tokens: 100, output_tokens: 10 },
    })

    const report = await writeRunCostSnapshot(runDir)
    const testPlan = stageRow(report, 'test_plan')

    expect(testPlan.tokens_source).not.toBe('not_reported')
    expect(testPlan.tokens).toMatchObject({
      input: 100,
      output: 10,
      cache_read: 5,
      cache_creation: 8,
    })
    expect(report.totals.input_tokens).toBe(100)
  })

  it('sums two test-plan-review sidecars onto one review parent row', async () => {
    mkdirSync(join(runDir, 'reviews/test-plan'), { recursive: true })
    writeEvents(runDir, ['review'])
    writeJson(join(runDir, 'reviews/test-plan/test-plan-review-library-01.usage.json'), {
      input_tokens: 7,
      output_tokens: 1,
      tokens_source: 'agent_reported',
    })
    writeJson(join(runDir, 'reviews/test-plan/test-plan-review-library-02.usage.json'), {
      input_tokens: 3,
      output_tokens: 4,
      tokens_source: 'estimated_backfill',
    })
    writeRunUsage(runDir, {
      runId: 'BCIN-9446-review-sum',
      capturedKeys: ['test-plan-review-library-01', 'test-plan-review-library-02'],
      totals: { input_tokens: 10, output_tokens: 5 },
    })

    const report = await writeRunCostSnapshot(runDir)
    const review = stageRow(report, 'review')

    expect(review.tokens.input).toBe(10)
    expect(review.tokens.output).toBe(5)
    expect(review.tokens_source).toBe('mixed')
  })

  it('leaves a parent not_reported when its sidecar is missing', async () => {
    writeEvents(runDir, ['dependency_classification', 'final_report'])
    writeRunUsage(runDir, {
      runId: 'BCIN-9446-missing-sidecar',
      capturedKeys: [],
      totals: { input_tokens: 0, output_tokens: 0 },
    })

    const report = await writeRunCostSnapshot(runDir)

    expect(stageRow(report, 'dependency_classification').tokens_source).toBe('not_reported')
    expect(stageRow(report, 'final_report').tokens_source).toBe('not_reported')
    expect(stageRow(report, 'dependency_classification').tokens).toMatchObject({
      input: 0, output: 0, cache_read: 0, cache_creation: 0,
    })
  })

  it('rolls execution and object children onto parent stage rows without dropping child rows', async () => {
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    mkdirSync(join(runDir, 'scenarios/s-02'), { recursive: true })
    mkdirSync(join(runDir, 'objects/Dash'), { recursive: true })
    writeEvents(runDir, ['execution', 'object_creation'])
    writeJson(join(runDir, 'scenarios/s-01/usage.json'), {
      input_tokens: 10,
      output_tokens: 4,
      tokens_source: 'estimated_chars_div_4',
    })
    writeJson(join(runDir, 'scenarios/s-02/usage.json'), {
      input_tokens: 20,
      output_tokens: 6,
      tokens_source: 'estimated_chars_div_4',
    })
    writeJson(join(runDir, 'objects/Dash/usage.json'), {
      input_tokens: 5,
      output_tokens: 1,
      tokens_source: 'estimated_chars_div_4',
    })
    writeRunUsage(runDir, {
      runId: 'BCIN-9446-unit-parents',
      capturedKeys: ['scenario:s-01', 'scenario:s-02', 'object:Dash'],
      totals: { input_tokens: 35, output_tokens: 11 },
    })

    const report = await writeRunCostSnapshot(runDir)

    expect(stageRow(report, 'execution::s-01').tokens.input).toBe(10)
    expect(stageRow(report, 'execution::s-02').tokens.input).toBe(20)
    expect(stageRow(report, 'object::Dash').tokens.input).toBe(5)
    expect(stageRow(report, 'execution').tokens).toMatchObject({ input: 30, output: 10 })
    expect(stageRow(report, 'object_creation').tokens).toMatchObject({ input: 5, output: 1 })
    expect(report.totals.input_tokens).toBe(35)
    expect(report.run_usage.tokens.input).toBe(35)
  })

  it('does not invent a parent row for an unmapped orchestrator sidecar label', async () => {
    writeEvents(runDir, ['init'])
    writeJson(join(runDir, 'mystery-agent.usage.json'), {
      input_tokens: 9,
      output_tokens: 1,
      tokens_source: 'usage.json',
    })
    writeRunUsage(runDir, {
      runId: 'BCIN-9446-unmapped',
      capturedKeys: ['mystery-agent'],
      totals: { input_tokens: 9, output_tokens: 1 },
    })

    const report = await writeRunCostSnapshot(runDir)

    expect(report.stages.some((stage) => stage.stage === 'mystery-agent')).toBe(false)
    expect(stageRow(report, 'init').tokens_source).toBe('n/a')
    expect(report.totals.input_tokens).toBe(9)
  })
})
