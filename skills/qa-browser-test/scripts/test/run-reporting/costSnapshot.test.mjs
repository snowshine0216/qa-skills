import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeRunCostSnapshot } from '../../lib/run-reporting/costSnapshotIo.mjs'
import { usageReportFromSidecar, occupiedIntervalFromUnit } from '../../lib/run-reporting/costSnapshot.mjs'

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
})
