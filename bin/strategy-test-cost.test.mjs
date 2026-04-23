import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(__dirname, 'strategy-test-cost')
const tempRoots = []

function runCli(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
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
    expect(report.run_usage.source).toBe('usage.json')
    expect(report.totals.total_tokens).toBe(15)
    expect(report.stages[0]).toMatchObject({ stage: 'Execute Scenario 1', attempt: 1 })
    expect(readFileSync(join(runDir, 'cost_report.md'), 'utf8')).toContain('Token scope: run-level only')
  })

  it('bootstraps the run directory when start is called before init', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bootstrap')

    expect(runCli(['start', runDir, 'Attach Chrome']).status).toBe(0)
    expect(existsSync(join(runDir, 'stage_index.json'))).toBe(true)
    expect(runCli(['end', runDir, 'Attach Chrome']).status).toBe(0)
    expect(runCli(['aggregate', runDir, '--run-id', 'bootstrap']).status).toBe(0)
  })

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
  })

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
})
