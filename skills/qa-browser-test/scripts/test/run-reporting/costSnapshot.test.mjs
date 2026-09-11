import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeRunCostSnapshot } from '../../lib/run-reporting/costSnapshotIo.mjs'
import {
  buildRunCostSnapshot,
  occupiedIntervalFromUnit,
  renderRunCostSnapshotMarkdown,
  usageReportFromSidecar,
} from '../../lib/run-reporting/costSnapshot.mjs'

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

describe('usageReportFromSidecar', () => {
  it('names scenario sidecars execution::<unitId> and copies sidecar duration', () => {
    const report = usageReportFromSidecar({
      kind: 'scenario',
      unitId: 's-01',
      usage: {
        duration_ms: 1304165,
        timing_source: 'orchestrator_envelope',
        input_tokens: 10,
        output_tokens: 4,
        tokens_source: 'estimated_chars_div_4',
      },
    })
    expect(report).toMatchObject({
      stage: 'execution::s-01',
      attempt: 1,
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
      source: 'estimated_chars_div_4',
      tokens: { input: 10, output: 4 },
    })
  })

  it('names object sidecars object::<name>', () => {
    const report = usageReportFromSidecar({
      kind: 'object',
      unitId: 'Dash',
      usage: { input_tokens: 1, output_tokens: 1, tokens_source: 'estimated_chars_div_4' },
    })
    expect(report.stage).toBe('object::Dash')
    expect(report.duration_ms).toBeUndefined()
  })

  it('names standalone sidecars standalone::<unitId> and copies sidecar duration', () => {
    const report = usageReportFromSidecar({
      kind: 'standalone',
      unitId: 'data.csv',
      usage: {
        duration_ms: 200,
        input_tokens: 3,
        output_tokens: 1,
        tokens_source: 'estimated_chars_div_4',
      },
    })
    expect(report).toMatchObject({
      stage: 'standalone::data.csv',
      duration_ms: 200,
      source: 'estimated_chars_div_4',
      tokens: { input: 3, output: 1 },
    })
    expect(report.stage).not.toBe('execution::data.csv')
  })
})

describe('occupiedIntervalFromUnit', () => {
  it('prefers usage timestamps then meta, and does not invent mtime', () => {
    const interval = occupiedIntervalFromUnit({
      usage: { duration_ms: 50 },
      meta: {
        started_at: '2026-09-10T12:00:00.000Z',
        completed_at: '2026-09-10T12:00:00.050Z',
        timing_source: 'orchestrator_envelope',
      },
    })
    expect(interval).toMatchObject({
      started_at: '2026-09-10T12:00:00.000Z',
      ended_at: '2026-09-10T12:00:00.050Z',
      duration_ms: 50,
      timing_source: 'orchestrator_envelope',
    })
  })

  it('leaves missing timing unknown rather than substituting mtime', () => {
    expect(occupiedIntervalFromUnit({ usage: {}, meta: {} })).toMatchObject({
      started_at: null,
      ended_at: null,
      duration_ms: null,
    })
  })
})

describe('writeRunCostSnapshot', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qbt-cost-snap-'))
  })
  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('projects execution::s-01 duration from the sidecar and occupied-interval union', async () => {
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeJson(join(runDir, 'run.json'), { run_id: 'BCIN-9446' })
    writeFileSync(join(runDir, 'events.jsonl'), [
      JSON.stringify({
        kind: 'start', stage: 'execution', attempt: 1, timestamp: '2026-09-10T12:00:00.000Z',
      }),
      JSON.stringify({
        kind: 'end', stage: 'execution', attempt: 1, timestamp: '2026-09-10T16:00:00.000Z',
      }),
      '',
    ].join('\n'))
    writeJson(join(runDir, 'scenarios/s-01/usage.json'), {
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
      input_tokens: 10,
      output_tokens: 4,
      tokens_source: 'estimated_chars_div_4',
      started_at: '2026-09-10T12:00:00.000Z',
      completed_at: '2026-09-10T12:21:44.165Z',
    })
    writeJson(join(runDir, 'run_usage.json'), {
      requested: true,
      captured_keys: ['scenario:s-01'],
      missing_keys: [],
      not_applicable_keys: ['object:Skipped'],
      coverage_status: 'complete',
      breakdown_status: 'estimated_total_and_io',
      source: 'subagent_aggregate',
      totals: {
        input_tokens: 10,
        output_tokens: 4,
        cache_read_tokens: 0,
        cache_creation_tokens: 0,
        total_tokens: 14,
        tokens_source: 'estimated',
      },
    })

    const first = await writeRunCostSnapshot(runDir)
    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    const markdown = readFileSync(join(runDir, 'cost_report.md'), 'utf8')
    const unitRow = report.stages.find((stage) => stage.stage === 'execution::s-01')

    expect(first).toMatchObject(report)
    expect(unitRow).toMatchObject({
      stage: 'execution::s-01',
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
      tokens_source: 'estimated_chars_div_4',
    })
    expect(unitRow.duration_ms).not.toBe(0)
    expect(report.totals.duration_ms).toBe(14400000)
    expect(report.not_applicable_keys).toEqual(['object:Skipped'])
    expect(report.occupied_intervals.recorded_span_sum_ms).toBe(1304165)
    expect(report.occupied_intervals.measurement).toBe('occupied_interval_union')
    expect(report.occupied_intervals.interpretation).toBe('orchestrator_envelope')
    expect(markdown).not.toMatch(/\bexact\b/)
    expect(markdown).not.toMatch(/browser-active/i)
    expect(JSON.stringify(report)).not.toMatch(/browser-active/i)

    const jsonBefore = readFileSync(join(runDir, 'cost_report.json'), 'utf8')
    const mdBefore = readFileSync(join(runDir, 'cost_report.md'), 'utf8')
    await writeRunCostSnapshot(runDir)
    expect(readFileSync(join(runDir, 'cost_report.json'), 'utf8')).toBe(jsonBefore)
    expect(readFileSync(join(runDir, 'cost_report.md'), 'utf8')).toBe(mdBefore)
  })

  it('projects standalone::data.csv duration from test-data sidecar, not execution::', async () => {
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeJson(join(runDir, 'run.json'), { run_id: 'BCIN-9446-standalone' })
    writeFileSync(join(runDir, 'events.jsonl'), '')
    writeJson(join(runDir, 'test-data/data.csv.usage.json'), {
      duration_ms: 200,
      input_tokens: 3,
      output_tokens: 1,
      tokens_source: 'estimated_chars_div_4',
    })
    writeJson(join(runDir, 'run_usage.json'), {
      requested: true,
      captured_keys: ['standalone:data.csv'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'estimated_total_and_io',
      source: 'subagent_aggregate',
      totals: {
        input_tokens: 3,
        output_tokens: 1,
        cache_read_tokens: 0,
        cache_creation_tokens: 0,
        total_tokens: 4,
        tokens_source: 'estimated',
      },
    })

    await writeRunCostSnapshot(runDir)
    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    const markdown = readFileSync(join(runDir, 'cost_report.md'), 'utf8')
    const unitRow = report.stages.find((stage) => stage.stage === 'standalone::data.csv')

    expect(unitRow).toMatchObject({
      stage: 'standalone::data.csv',
      duration_ms: 200,
      tokens_source: 'estimated_chars_div_4',
    })
    expect(unitRow.duration_ms).not.toBe(0)
    expect(report.stages.some((stage) => stage.stage === 'execution::data.csv')).toBe(false)
    expect(markdown).toContain('standalone::data.csv')
    expect(markdown).not.toContain('execution::data.csv')
    expect(markdown).not.toMatch(/\bexact\b/)
    expect(markdown).not.toMatch(/browser-active/i)
    expect(JSON.stringify(report)).not.toMatch(/\bexact\b/)
    expect(JSON.stringify(report)).not.toMatch(/browser-active/i)

    const jsonBefore = readFileSync(join(runDir, 'cost_report.json'), 'utf8')
    const mdBefore = readFileSync(join(runDir, 'cost_report.md'), 'utf8')
    await writeRunCostSnapshot(runDir)
    expect(readFileSync(join(runDir, 'cost_report.json'), 'utf8')).toBe(jsonBefore)
    expect(readFileSync(join(runDir, 'cost_report.md'), 'utf8')).toBe(mdBefore)
  })
})

describe('occupied gap reason', () => {
  const intervals = [
    {
      started_at: '2026-09-10T12:00:00.000Z',
      ended_at: '2026-09-10T13:50:22.266Z',
      duration_ms: 6622266,
    },
    {
      started_at: '2026-09-11T00:33:59.899Z',
      ended_at: '2026-09-11T00:50:00.000Z',
      duration_ms: 960101,
    },
  ]

  it('cites parent_idle_after_spawn on the 9446 gap and stays an orchestrator envelope', () => {
    const report = buildRunCostSnapshot({
      runId: 'BCIN-9446',
      events: [{
        kind: 'scheduler_wait',
        reason: 'parent_idle_after_spawn',
        eligible_unit_ids: [
          'scenario-17--Library-Report--consumption',
          'scenario-18--Library-Report--consumption',
          'scenario-19--Library-Report--consumption',
        ],
        launched_unit_ids: [
          'scenario-17--Library-Report--consumption',
          'scenario-18--Library-Report--consumption',
          'scenario-19--Library-Report--consumption',
        ],
        at: '2026-09-11T00:33:59.899Z',
      }],
      intervals,
    })
    const markdown = renderRunCostSnapshotMarkdown(report)
    expect(report.occupied_intervals.largest_gap_reason).toBe('parent_idle_after_spawn')
    expect(report.occupied_intervals.interpretation).toBe('orchestrator_envelope')
    expect(markdown).toContain('## Occupied intervals (orchestrator envelope)')
    expect(markdown).toContain(
      'Largest unexplained gap: 10h 43m 37s (2026-09-10T13:50:22.266Z to 2026-09-11T00:33:59.899Z) — parent_idle_after_spawn',
    )
    expect(markdown).not.toMatch(/blocked on authoring/i)
    expect(markdown).not.toMatch(/browser-active/i)
  })
})

