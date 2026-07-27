import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeTextAtomic, runStrategyTestCostCli, buildRunUsageCapture } from '../costRecordingCli.mjs'

describe('costRecordingCli atomic writers', () => {
  it('preserves the previous file contents when rename fails', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'strategy-test-atomic-'))
    const reportPath = join(runDir, 'cost_report.md')

    try {
      await writeFile(reportPath, 'old report\n', 'utf8')

      await expect(writeTextAtomic(reportPath, 'new report\n', {
        move: async () => {
          throw new Error('rename failed')
        },
      })).rejects.toThrow('rename failed')

      await expect(readFile(reportPath, 'utf8')).resolves.toBe('old report\n')
      await expect(readFile(`${reportPath}.tmp`, 'utf8')).resolves.toBe('new report\n')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('preserves the previous file contents when the temp write fails', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'strategy-test-atomic-'))
    const reportPath = join(runDir, 'cost_report.md')

    try {
      await writeFile(reportPath, 'old report\n', 'utf8')

      await expect(writeTextAtomic(reportPath, 'new report\n', {
        write: async () => {
          throw new Error('write failed')
        },
      })).rejects.toThrow('write failed')

      await expect(readFile(reportPath, 'utf8')).resolves.toBe('old report\n')
      await expect(readFile(`${reportPath}.tmp`, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})

describe('aggregate --run-usage', () => {
  let runDir
  const stdout = { chunks: [], write(x) { this.chunks.push(x) } }
  const stderr = { chunks: [], write(x) { this.chunks.push(x) } }

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-aggregate-'))
    stdout.chunks.length = 0
    stderr.chunks.length = 0
    await runStrategyTestCostCli(['init', runDir], { stdout, stderr })
    await runStrategyTestCostCli(['start', runDir, 'strategy-test session'], { stdout, stderr, now: () => '2026-04-23T10:00:00Z' })
    await runStrategyTestCostCli(['end', runDir, 'strategy-test session'], { stdout, stderr, now: () => '2026-04-23T10:05:00Z' })
  })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('emits run_usage_capture and totals from a canonical run_usage.json', async () => {
    const usagePath = join(runDir, 'run_usage.json')
    await writeFile(usagePath, JSON.stringify({
      requested: true,
      captured_keys: ['main'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'total_only',
      totals: {
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 127693, tool_uses: 61, duration_ms: 804313, total_tokens_scope: 'exact_all_keys',
      },
    }), 'utf8')

    const exit = await runStrategyTestCostCli(
      ['aggregate', runDir, '--run-usage', usagePath],
      { stdout, stderr, now: () => '2026-04-23T10:10:00Z' },
    )
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.run_usage_capture).toMatchObject({
      requested: true,
      captured: true,
      source: 'run_usage.json',
      captured_keys: ['main'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'total_only',
      tool_uses: 61,
      duration_ms: 804313,
    })
    expect(report.totals.total_tokens).toBe(127693)
    expect(report.totals.total_tokens_scope).toBe('exact_all_keys')
    const md = await readFile(join(runDir, 'cost_report.md'), 'utf8')
    expect(md).toContain('Exact total_tokens captured for 1/1 usage keys')
  })

  it('emits zero-capture shape when run_usage records only missing keys', async () => {
    const usagePath = join(runDir, 'run_usage.json')
    await writeFile(usagePath, JSON.stringify({
      requested: true,
      captured_keys: [], missing_keys: ['main'],
      coverage_status: 'not_reported', breakdown_status: 'not_reported',
      totals: {
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported',
      },
    }), 'utf8')
    const exit = await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', usagePath], { stdout, stderr })
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.run_usage_capture).toMatchObject({
      captured: false, source: 'run_usage.json', coverage_status: 'not_reported',
    })
    expect(report.totals.total_tokens_scope).toBe('not_reported')
  })

  it('exits non-zero with RUN_USAGE_INVALID when the file is missing or malformed', async () => {
    const exit = await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', join(runDir, 'missing.json')], { stdout, stderr })
    expect(exit).not.toBe(0)
    expect(stderr.chunks.join('')).toContain('RUN_USAGE_INVALID')
  })

  it('is idempotent when re-invoked (overwrites cost_report.*)', async () => {
    const usagePath = join(runDir, 'run_usage.json')
    await writeFile(usagePath, JSON.stringify({
      requested: true, captured_keys: ['main'], missing_keys: [],
      coverage_status: 'complete', breakdown_status: 'total_only',
      totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 10, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'exact_all_keys' },
    }), 'utf8')
    await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', usagePath], { stdout, stderr })
    const exit = await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', usagePath], { stdout, stderr })
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.totals.total_tokens).toBe(10)
  })
})

describe('buildRunUsageCapture — D4-b source pass-through', () => {
  it('uses canonical.source verbatim for subagent_aggregate', () => {
    const canonical = {
      requested: true,
      captured_keys: ['stage_a'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'total_only',
      totals: { tool_uses: 3, duration_ms: 500 },
      source: 'subagent_aggregate',
    }
    const capture = buildRunUsageCapture(canonical)
    expect(capture.source).toBe('subagent_aggregate')
    expect(capture.captured).toBe(true)
    expect(capture.tool_uses).toBe(3)
  })

  it('uses canonical.source for legacy_top_level', () => {
    const canonical = {
      requested: true,
      captured_keys: [],
      missing_keys: [],
      coverage_status: 'partial',
      breakdown_status: 'total_only',
      totals: { tool_uses: 0, duration_ms: 0 },
      source: 'legacy_top_level',
    }
    const capture = buildRunUsageCapture(canonical)
    expect(capture.source).toBe('legacy_top_level')
  })

  it('falls back to run_usage.json when source is missing on canonical', () => {
    const canonical = {
      requested: true,
      captured_keys: [],
      missing_keys: [],
      coverage_status: 'not_reported',
      breakdown_status: 'not_reported',
      totals: { tool_uses: 0, duration_ms: 0 },
    }
    const capture = buildRunUsageCapture(canonical)
    expect(capture.source).toBe('run_usage.json')
  })
})

describe('aggregate — per-stage token attribution (Phase 4a)', () => {
  let runDir
  const stdout = { write() {} }
  const stderr = { chunks: [], write(x) { this.chunks.push(x) } }

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-perstage-'))
    stderr.chunks.length = 0
    await runStrategyTestCostCli(['init', runDir], { stdout, stderr })
  })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  const stageRow = (report, stage) => report.stages.find((s) => s.stage === stage)

  it('populates dependency_classification from its dep-classifier.usage.json sidecar', async () => {
    await runStrategyTestCostCli(['start', runDir, 'dependency_classification'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 'dependency_classification'], { stdout, stderr, now: () => 't2' })
    await writeFile(join(runDir, 'dep-classifier.usage.json'), JSON.stringify({
      input_tokens: 1000, output_tokens: 500, cache_read_tokens: 0, cache_creation_tokens: 0,
    }), 'utf8')

    const exit = await runStrategyTestCostCli(['aggregate', runDir], { stdout, stderr })
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    const row = stageRow(report, 'dependency_classification')
    expect(row.tokens_source).not.toBe('not_reported')
    expect(row.tokens.input).toBe(1000)
    expect(row.tokens.output).toBe(500)
  })

  it('populates final_report from its own ## Usage markdown block', async () => {
    await runStrategyTestCostCli(['start', runDir, 'final_report'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 'final_report'], { stdout, stderr, now: () => 't2' })
    await writeFile(join(runDir, 'final_report.md'), '# Report\n\n## Usage\n\n- input_tokens: 200\n- output_tokens: 100\n', 'utf8')

    const exit = await runStrategyTestCostCli(['aggregate', runDir], { stdout, stderr })
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    const row = stageRow(report, 'final_report')
    expect(row.tokens_source).not.toBe('not_reported')
    expect(row.tokens.input).toBe(200)
    expect(row.tokens.output).toBe(100)
  })

  it('a stage with no usage file still reports not_reported rather than throwing', async () => {
    await runStrategyTestCostCli(['start', runDir, 'profile_collection'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 'profile_collection'], { stdout, stderr, now: () => 't2' })

    const exit = await runStrategyTestCostCli(['aggregate', runDir], { stdout, stderr })
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    const row = stageRow(report, 'profile_collection')
    expect(row.tokens_source).toBe('not_reported')
  })

  it('per-stage attribution does not disturb the separate run-level --run-usage totals merge', async () => {
    await runStrategyTestCostCli(['start', runDir, 'dependency_classification'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 'dependency_classification'], { stdout, stderr, now: () => 't2' })
    await writeFile(join(runDir, 'dep-classifier.usage.json'), JSON.stringify({
      input_tokens: 1000, output_tokens: 500, cache_read_tokens: 0, cache_creation_tokens: 0,
    }), 'utf8')
    const usagePath = join(runDir, 'run_usage.json')
    await writeFile(usagePath, JSON.stringify({
      requested: true, captured_keys: ['main'], missing_keys: [],
      coverage_status: 'complete', breakdown_status: 'total_only',
      totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 127693, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'exact_all_keys' },
    }), 'utf8')

    const exit = await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', usagePath], { stdout, stderr })
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    expect(stageRow(report, 'dependency_classification').tokens_source).not.toBe('not_reported')
    expect(report.totals.total_tokens).toBe(127693)
  })
})

describe('idempotent start / end', () => {
  let runDir
  const stdout = { write() {} }
  const stderr = { chunks: [], write(x) { this.chunks.push(x) } }

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-idem-'))
    stderr.chunks.length = 0
    await runStrategyTestCostCli(['init', runDir], { stdout, stderr })
  })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  const readEventLines = async () => {
    const raw = await readFile(join(runDir, 'cost_events.jsonl'), 'utf8')
    return raw.split('\n').filter(Boolean).map((l) => JSON.parse(l))
  }

  it('second start for an already-open stage is a no-op', async () => {
    await runStrategyTestCostCli(['start', runDir, 'consolidate findings'], { stdout, stderr, now: () => 't1' })
    const exit = await runStrategyTestCostCli(['start', runDir, 'consolidate findings'], { stdout, stderr, now: () => 't2' })
    expect(exit).toBe(0)
    const events = await readEventLines()
    const starts = events.filter((e) => e.kind === 'start' && e.stage === 'consolidate findings')
    expect(starts).toHaveLength(1)
  })

  it('end after end is a no-op for the same stage', async () => {
    await runStrategyTestCostCli(['start', runDir, 's'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 's'], { stdout, stderr, now: () => 't2' })
    const exit = await runStrategyTestCostCli(['end', runDir, 's'], { stdout, stderr, now: () => 't3' })
    expect(exit).toBe(0)
    const events = await readEventLines()
    const ends = events.filter((e) => e.kind === 'end' && e.stage === 's')
    expect(ends).toHaveLength(1)
  })

  it('start of a new stage after closing the previous stage still appends', async () => {
    await runStrategyTestCostCli(['start', runDir, 'a'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 'a'], { stdout, stderr, now: () => 't2' })
    await runStrategyTestCostCli(['start', runDir, 'b'], { stdout, stderr, now: () => 't3' })
    const events = await readEventLines()
    const starts = events.filter((e) => e.kind === 'start')
    expect(starts.map((e) => e.stage)).toEqual(['a', 'b'])
  })
})
