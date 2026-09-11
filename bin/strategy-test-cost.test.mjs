import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(__dirname, 'strategy-test-cost')
const tempRoots = []

function runCli(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env },
  })
}

afterEach(() => {
  for (const dir of tempRoots.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('strategy-test-cost CLI', () => {
  it('creates reports for init -> start -> run_usage.json -> end -> aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'smoke')

    expect(runCli(['init', runDir, '--run-id', 'smoke']).status).toBe(0)
    expect(existsSync(join(runDir, 'stage_index.json'))).toBe(true)
    expect(existsSync(join(runDir, 'stage_index.json.bak'))).toBe(true)

    expect(runCli(['start', runDir, 'Execute Scenario 1']).status).toBe(0)

    writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({
      input_tokens: 12,
      output_tokens: 3,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
    }), 'utf8')

    expect(runCli(['end', runDir, 'Execute Scenario 1']).status).toBe(0)
    expect(runCli(['aggregate', runDir, '--run-id', 'smoke']).status).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.run_id).toBe('smoke')
    expect(report.run_usage).toEqual({
      source: 'usage.json',
      tokens: {
        input: 12,
        output: 3,
        cache_read: 0,
        cache_creation: 0,
      },
    })
    expect(report.totals.total_tokens).toBe(15)
    expect(report.stages[0]).toMatchObject({ stage: 'Execute Scenario 1', attempt: 1 })
    expect(readFileSync(join(runDir, 'cost_report.md'), 'utf8')).toContain('Token scope: run-level only')
  }, 85000)

  it('bootstraps the run directory when start is called before init', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bootstrap')

    expect(runCli(['start', runDir, 'Attach Chrome']).status).toBe(0)
    expect(existsSync(join(runDir, 'stage_index.json'))).toBe(true)
    expect(runCli(['end', runDir, 'Attach Chrome']).status).toBe(0)
    expect(runCli(['aggregate', runDir, '--run-id', 'bootstrap']).status).toBe(0)
  }, 65000)

  it('returns exit code 1 when start is called without a stage argument', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'no-stage')
    const result = runCli(['start', runDir])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Stage name must not be empty')
  })

  it('returns exit code 1 when a flag occupies the stage position', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'flag-stage')
    const result = runCli(['start', runDir, '--attempt', '2'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Stage name must not be empty')
  })

  it('returns exit code 1 for an unknown subcommand', () => {
    const result = runCli(['unknown-subcommand', '/tmp/nonexistent'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Usage:')
    expect(result.stderr).toContain('strategy-test-cost start <runDir> <stage> [--attempt N] [--run-id <id>]')
  })

  it('returns exit code 1 when --run-id is missing a value', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'missing-run-id')
    const result = runCli(['aggregate', runDir, '--run-id', '--attempt'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('--run-id requires a value')
  })

  it('preserves registered stages when init is run twice', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'reinit')

    expect(runCli(['init', runDir, '--run-id', 'reinit']).status).toBe(0)
    expect(runCli(['start', runDir, 'Keep Stage']).status).toBe(0)
    expect(runCli(['init', runDir, '--run-id', 'reinit']).status).toBe(0)

    const index = JSON.parse(readFileSync(join(runDir, 'stage_index.json'), 'utf8'))
    expect(index.stages).toMatchObject([{ stage: 'Keep Stage', attempt: 1 }])
  }, 65000)

  it('records trimmed stage names as a single aggregated stage', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'trimmed-stage')
    const stage = '  Trim Stage  '

    expect(runCli(['init', runDir, '--run-id', 'trimmed-stage']).status).toBe(0)
    expect(runCli(['start', runDir, stage]).status).toBe(0)
    expect(runCli(['end', runDir, stage]).status).toBe(0)
    expect(runCli(['aggregate', runDir, '--run-id', 'trimmed-stage']).status).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages).toHaveLength(1)
    expect(report.stages[0]).toMatchObject({ stage: 'Trim Stage', attempt: 1 })
  }, 85000)

  it('fails instead of recreating a malformed stage index', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'malformed-index')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'stage_index.json'), '{"run_id":', 'utf8')

    const result = runCli(['start', runDir, 'Execute Scenario 1'])

    expect(result.status).toBe(1)
    expect(readFileSync(join(runDir, 'stage_index.json'), 'utf8')).toBe('{"run_id":')
    expect(existsSync(join(runDir, 'stage_index.json.bak'))).toBe(false)
  })

  it('derives rows from events when stage_index.json is missing during aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'events-only')
    rmSync(runDir, { recursive: true, force: true })

    expect(runCli(['start', runDir, 'Event Only Stage']).status).toBe(0)
    expect(runCli(['end', runDir, 'Event Only Stage']).status).toBe(0)
    rmSync(join(runDir, 'stage_index.json'), { force: true })
    rmSync(join(runDir, 'stage_index.json.bak'), { force: true })

    const result = runCli(['aggregate', runDir, '--run-id', 'events-only'])
    expect(result.status).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages).toMatchObject([
      { stage: 'Event Only Stage', attempt: 1, duration_ms: expect.any(Number) },
    ])
  }, 65000)

  it('recovers aggregate from stage_index.json.bak', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'recover')

    expect(runCli(['init', runDir, '--run-id', 'recover']).status).toBe(0)
    expect(runCli(['start', runDir, 'Recover Stage']).status).toBe(0)
    writeFileSync(join(runDir, 'stage_index.json'), '{broken json', 'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'recover'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('recovered stage_index.json from .bak')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    const repairedIndex = JSON.parse(readFileSync(join(runDir, 'stage_index.json'), 'utf8'))
    expect(report.stages[0]).toMatchObject({ stage: 'Recover Stage', attempt: 1 })
    expect(repairedIndex.stages[0]).toMatchObject({ stage: 'Recover Stage', attempt: 1 })
  }, 65000)

  it('recovers aggregate when stage_index.json is missing and only .bak remains', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'recover-missing-primary')

    expect(runCli(['init', runDir, '--run-id', 'recover-missing-primary']).status).toBe(0)
    expect(runCli(['start', runDir, 'Recover Missing Primary']).status).toBe(0)
    rmSync(join(runDir, 'stage_index.json'))

    const result = runCli(['aggregate', runDir, '--run-id', 'recover-missing-primary'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('recovered stage_index.json from .bak')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    const repairedIndex = JSON.parse(readFileSync(join(runDir, 'stage_index.json'), 'utf8'))
    expect(report.stages[0]).toMatchObject({ stage: 'Recover Missing Primary', attempt: 1 })
    expect(repairedIndex.stages[0]).toMatchObject({ stage: 'Recover Missing Primary', attempt: 1 })
  }, 65000)

  it('skips corrupt cost_events.jsonl lines during aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'corrupt-events')

    expect(runCli(['start', runDir, 'Corrupt Events']).status).toBe(0)
    expect(runCli(['end', runDir, 'Corrupt Events']).status).toBe(0)
    writeFileSync(join(runDir, 'cost_events.jsonl'), [
      JSON.stringify({ kind: 'start', stage: 'Corrupt Events', attempt: 1, timestamp: '2026-04-23T04:00:00.000Z' }),
      'not-json',
      JSON.stringify({ kind: 'end', stage: 'Corrupt Events', attempt: 1, timestamp: '2026-04-23T04:00:05.000Z' }),
      '',
    ].join('\n'), 'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'corrupt-events'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('skipping corrupt events line 2')
  }, 65000)

  it('reports the original line number for corrupt events even with blank lines', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'corrupt-events-line-numbers')

    expect(runCli(['start', runDir, 'Corrupt Events']).status).toBe(0)
    expect(runCli(['end', runDir, 'Corrupt Events']).status).toBe(0)
    writeFileSync(join(runDir, 'cost_events.jsonl'), [
      '',
      JSON.stringify({ kind: 'start', stage: 'Corrupt Events', attempt: 1, timestamp: '2026-04-23T04:00:00.000Z' }),
      '',
      'not-json',
      JSON.stringify({ kind: 'end', stage: 'Corrupt Events', attempt: 1, timestamp: '2026-04-23T04:00:05.000Z' }),
      '',
    ].join('\n'), 'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'corrupt-events-line-numbers'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('skipping corrupt events line 4')
  }, 65000)

  it('warns when aggregate --run-id overrides the stored run_id', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'override')

    expect(runCli(['init', runDir, '--run-id', 'from-init']).status).toBe(0)
    const result = runCli(['aggregate', runDir, '--run-id', 'from-flag'])

    expect(result.status).toBe(0)
    expect(result.stderr).toContain('overrides stored run_id')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    const index = JSON.parse(readFileSync(join(runDir, 'stage_index.json'), 'utf8'))

    expect(report.run_id).toBe('from-flag')
    expect(index.run_id).toBe('from-init')
  }, 45000)

  it('keeps the first duplicate stage_index entry during aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'duplicates')

    expect(runCli(['init', runDir, '--run-id', 'duplicates']).status).toBe(0)
    writeFileSync(join(runDir, 'stage_index.json'), JSON.stringify({
      run_id: 'duplicates',
      stages: [
        { stage: 'Duplicate Stage', attempt: 1, stage_key: 'duplicate-stage', registered_at: '2026-04-23T04:00:00.000Z' },
        { stage: 'Duplicate Stage', attempt: 1, stage_key: 'duplicate-stage--badbad00', registered_at: '2026-04-23T04:01:00.000Z' },
      ],
    }, null, 2), 'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'duplicates'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('duplicate stage_index entry ignored')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages).toHaveLength(1)
  }, 45000)

  it('produces an empty-stages report when aggregate is called after init only', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'empty-run')

    expect(runCli(['init', runDir, '--run-id', 'empty-run']).status).toBe(0)

    const result = runCli(['aggregate', runDir, '--run-id', 'empty-run'])

    expect(result.status).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages).toHaveLength(0)
    expect(report.totals.total_tokens).toBe(0)
  }, 45000)

  it('returns exit code 1 for an invalid stage name', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bad-stage')
    const result = runCli(['start', runDir, 'Bad\nStage'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Stage name must not contain control characters')
  })

  it('returns exit code 1 for a non-positive attempt', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bad-attempt')
    const result = runCli(['start', runDir, 'Valid Stage', '--attempt', '0'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Attempt must be a positive integer')
  })

  it('returns exit code 1 when aggregate is pointed at a missing run directory', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'missing')
    const result = runCli(['aggregate', runDir, '--run-id', 'missing'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('run directory does not exist')
  })

  it('keeps run_usage null when run_usage.json is malformed even if run_usage.md is valid', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bad-usage')

    expect(runCli(['start', runDir, 'Usage Stage']).status).toBe(0)
    expect(runCli(['end', runDir, 'Usage Stage']).status).toBe(0)

    writeFileSync(join(runDir, 'run_usage.json'), '{"input_tokens":', 'utf8')
    writeFileSync(join(runDir, 'run_usage.md'),
      '## Usage\n\n- input_tokens: 90\n- output_tokens: 10\n',
      'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'bad-usage'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('malformed usage artifact: run_usage.json')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.run_usage).toBeNull()
    expect(report.totals.total_tokens).toBe(0)
  }, 65000)

  it('returns exit code 1 when cost_events.jsonl exists but cannot be read', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bad-events-file')

    expect(runCli(['init', runDir, '--run-id', 'bad-events-file']).status).toBe(0)
    mkdirSync(join(runDir, 'cost_events.jsonl'))

    const result = runCli(['aggregate', runDir, '--run-id', 'bad-events-file'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('unable to read cost_events.jsonl')
  }, 45000)

  it('records start and end events for attempt 2 and produces two stage rows after aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'multi-attempt')

    expect(runCli(['init', runDir, '--run-id', 'multi-attempt']).status).toBe(0)
    expect(runCli(['start', runDir, 'Execute Scenario 1', '--attempt', '1']).status).toBe(0)
    expect(runCli(['end',   runDir, 'Execute Scenario 1', '--attempt', '1']).status).toBe(0)
    expect(runCli(['start', runDir, 'Execute Scenario 1', '--attempt', '2']).status).toBe(0)
    expect(runCli(['end',   runDir, 'Execute Scenario 1', '--attempt', '2']).status).toBe(0)
    expect(runCli(['aggregate', runDir, '--run-id', 'multi-attempt']).status).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages).toHaveLength(2)
    expect(report.stages.find((s) => s.attempt === 1)).toBeDefined()
    expect(report.stages.find((s) => s.attempt === 2)).toBeDefined()
    expect(report.stages.every((s) => s.stage === 'Execute Scenario 1')).toBe(true)
  }, 125000)

  it('leaves duration unknown/null when a stage is ended before any start event exists', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'end-before-start')

    expect(runCli(['init', runDir, '--run-id', 'end-before-start']).status).toBe(0)
    expect(runCli(['end', runDir, 'Ends First']).status).toBe(0)
    expect(runCli(['aggregate', runDir, '--run-id', 'end-before-start']).status).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages[0]).toMatchObject({
      stage: 'Ends First',
      attempt: 1,
      started_at: null,
      duration_ms: null,
      timing_source: 'unavailable',
    })
  }, 65000)
})
